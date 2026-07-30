/**
 * OpenAI 兼容 API 代理
 * POST /api/v1/chat/completions — 兼容 OpenAI 格式的聊天补全
 * GET /api/v1/models — 获取可用模型列表（OpenAI 格式）
 * 
 * 聚合多供应商，自动路由，按量计费
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

// 验证 API Key
async function validateApiKey(req: NextRequest): Promise<{ valid: boolean; orgId?: string; userId?: string; rateLimit?: number }> {
  const authHeader = req.headers.get('authorization') || '';
  const apiKey = authHeader.replace('Bearer ', '').trim();

  if (!apiKey) return { valid: false };

  const db = await getGpuDb();
  const result = db.exec(
    `SELECT org_id, user_id, rate_limit_rpm FROM api_keys WHERE key_value = ? AND status = 'active'`,
    [apiKey]
  );

  if (result[0]?.values?.length) {
    return {
      valid: true,
      orgId: result[0].values[0][0] as string,
      userId: result[0].values[0][1] as string,
      rateLimit: result[0].values[0][2] as number,
    };
  }

  return { valid: false };
}

// 简单的内存限流（生产环境用 Redis）
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string, limit: number): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(key);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(key, { count: 1, resetAt: now + 60000 });
    return true;
  }

  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}

// 选择最佳供应商
async function selectProvider(modelId: string): Promise<any | null> {
  const db = await getGpuDb();
  const result = db.exec(`
    SELECT id, name, base_url, api_key_encrypted, models_json, cost_input_per_1k, cost_output_per_1k, markup_percent, priority
    FROM model_providers
    WHERE status = 'active' AND models_json LIKE ?
    ORDER BY priority DESC, id ASC
    LIMIT 1
  `, [`%${modelId}%`]);

  if (result[0]?.values?.length) {
    const row = result[0].values[0];
    return {
      id: row[0], name: row[1], baseUrl: row[2], apiKey: row[3],
      models: JSON.parse(row[4] || '[]'),
      costInput: row[5], costOutput: row[6], markup: row[7],
    };
  }
  return null;
}

// 记录 API 请求
async function logRequest(data: any) {
  try {
    const db = await getGpuDb();
    const id = `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    db.run(
      `INSERT INTO api_requests (id, tenant_id, user_id, endpoint, model_requested, model_used, provider_id, input_tokens, output_tokens, input_cost, output_cost, total_cost, latency_ms, status_code, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())`,
      [id, data.orgId, data.userId, '/v1/chat/completions', data.model, data.modelUsed, data.providerId, data.inputTokens || 0, data.outputTokens || 0, data.inputCost || 0, data.outputCost || 0, data.totalCost || 0, data.latencyMs || 0, data.statusCode || 200]
    );
    await saveDb();
  } catch (dbError) {
    console.warn('Request log failed:', dbError);
  }
}

// Token 估算（粗略：1 token ≈ 4 字符英文 / 2 字符中文）
function estimateTokens(text: string): number {
  return Math.ceil(text.length / 3);
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);

  // OpenAI 格式模型列表
  if (!searchParams.has('validate')) {
    const auth = await validateApiKey(req);
    if (!auth.valid) {
      return NextResponse.json({ error: { message: 'Invalid API key', type: 'authentication_error' } }, { status: 401 });
    }
  }

  const db = await getGpuDb();
  const models = db.exec(`
    SELECT id, name, provider, model_type, context_length, parameter_count, status
    FROM models WHERE status = 'active'
    ORDER BY model_type, name
  `);

  const modelList = (models[0]?.values || []).map((m: any) => ({
    id: m[0],
    object: 'model',
    created: Math.floor(Date.now() / 1000) - 86400 * 30,
    owned_by: m[2] || 'system',
    context_length: m[4] || 8192,
    parameter_count: m[5] || 'unknown',
    type: m[3] || 'llm',
  }));

  return NextResponse.json({
    object: 'list',
    data: modelList,
  });
}

export async function POST(req: NextRequest) {
  const startTime = Date.now();

  // 验证 API Key
  const auth = await validateApiKey(req);
  if (!auth.valid) {
    return NextResponse.json({ error: { message: 'Invalid API key', type: 'authentication_error' } }, { status: 401 });
  }

  // 限流
  const rateLimit = auth.rateLimit || 60;
  if (!checkRateLimit(auth.userId || 'anonymous', rateLimit)) {
    return NextResponse.json({ error: { message: 'Rate limit exceeded', type: 'rate_limit_error' } }, { status: 429 });
  }

  try {
    const body = await req.json();
    const { model, messages, stream, temperature, max_tokens } = body;

    if (!model || !messages) {
      return NextResponse.json({ error: { message: 'Missing model or messages', type: 'invalid_request_error' } }, { status: 400 });
    }

    // 查找模型对应的端点
    // 查找模型对应的端点（支持按 id 或 name 匹配）
    const db = await getGpuDb();
    const endpointResult = db.exec(`
      SELECT e.id, e.endpoint_url, e.status, e.avg_latency_ms, e.tokens_per_second, m.provider, m.memory_requirement_gb, m.context_length
      FROM inference_endpoints e
      JOIN models m ON e.model_id = m.id
      WHERE (m.id = ? OR m.name LIKE ?) AND e.status = 'active'
      LIMIT 1
    `, [model, `%${model}%`]);

    let responseData: any;
    let statusCode = 200;
    let inputTokens = 0;
    let outputTokens = 0;
    let inputCost = 0;
    let outputCost = 0;

    if (endpointResult[0]?.values?.length) {
      // 有活跃端点，调用推理服务
      const endpoint = endpointResult[0].values[0];
      const endpointUrl = endpoint[1] as string;

      // 估算输入 tokens
      const inputText = messages.map((m: any) => m.content).join(' ');
      inputTokens = estimateTokens(inputText);

      try {
        const inferResponse = await fetch(endpointUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${auth.orgId}` },
          body: JSON.stringify({ messages, temperature, max_tokens }),
          signal: AbortSignal.timeout(3000),
        });

        if (inferResponse.ok) {
          const inferData = await inferResponse.json();
          const outputText = inferData.choices?.[0]?.message?.content || inferData.response || 'No response';
          outputTokens = estimateTokens(outputText);
          responseData = {
            choices: [{ message: { role: 'assistant', content: outputText }, finish_reason: 'stop' }],
            usage: { prompt_tokens: inputTokens, completion_tokens: outputTokens, total_tokens: inputTokens + outputTokens },
          };
        } else {
          throw new Error(`Inference endpoint returned ${inferResponse.status}`);
        }
      } catch (inferError) {
        // 端点不可用，使用模拟响应
        responseData = generateMockResponse(model, messages);
        outputTokens = estimateTokens(responseData.choices[0].message.content);
      }
    } else {
      // 无活跃端点，使用模拟响应（演示模式）
      responseData = generateMockResponse(model, messages);
      outputTokens = estimateTokens(responseData.choices[0].message.content);
    }

    // 计算成本
    const provider = await selectProvider(model);
    if (provider) {
      inputCost = (inputTokens / 1000) * provider.costInput * (1 + provider.markup / 100);
      outputCost = (outputTokens / 1000) * provider.costOutput * (1 + provider.markup / 100);
    }

    const latencyMs = Date.now() - startTime;

    // 记录请求
    await logRequest({
      orgId: auth.orgId,
      userId: auth.userId,
      model,
      modelUsed: model,
      providerId: provider?.id || 'mock',
      inputTokens,
      outputTokens,
      inputCost,
      outputCost,
      totalCost: inputCost + outputCost,
      latencyMs,
      statusCode,
    });

    // 更新 Token 使用记录（忽略外键约束失败）
    const tokenId = `tu-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      db.run(
        `INSERT INTO token_usage (id, user_id, org_id, model_id, prompt_tokens, completion_tokens, total_tokens, latency_ms, cost, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch())`,
        [tokenId, auth.userId, auth.orgId, model, inputTokens, outputTokens, inputTokens + outputTokens, latencyMs, inputCost + outputCost]
      );
    } catch (dbError) {
      // 外键约束失败时仍继续（用户/组织可能不存在）
      console.warn('Token usage log failed:', dbError);
    }
    await saveDb();

    // 构建 OpenAI 格式响应
    const openaiResponse = {
      id: `chatcmpl-${Math.random().toString(36).slice(2, 10)}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: responseData.choices,
      usage: {
        prompt_tokens: inputTokens,
        completion_tokens: outputTokens,
        total_tokens: inputTokens + outputTokens,
      },
    };

    return NextResponse.json(openaiResponse);

  } catch (error: any) {
    return NextResponse.json(
      { error: { message: error.message || 'Internal server error', type: 'server_error' } },
      { status: 500 }
    );
  }
}

function generateMockResponse(model: string, messages: any[]) {
  const lastMessage = messages[messages.length - 1]?.content || '';
  const responses = [
    `这是 ${model} 的模拟响应。您发送了 "${lastMessage.slice(0, 30)}..."。在实际部署中，这里会返回真实模型的推理结果。`,
    `收到您的消息。当前使用模型: ${model}。这是一个演示响应，实际环境中将返回真实推理结果。`,
    `您好！我是 ${model}。您的问题是关于 "${lastMessage.slice(0, 20)}..."。在真实部署中，我会提供详细的回答。`,
  ];
  const content = responses[Math.floor(Math.random() * responses.length)];
  return {
    choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
    usage: { prompt_tokens: estimateTokens(lastMessage), completion_tokens: estimateTokens(content), total_tokens: estimateTokens(lastMessage) + estimateTokens(content) },
  };
}
