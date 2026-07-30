/**
 * Tokens 运营商 — OpenAI 兼容的 Chat Completions 代理
 * POST /api/v1/chat/completions
 *
 * 增强: 支持结构化输出 (response_format)
 * 对标: OpenAI JSON Mode, Fireworks AI Structured Output, Baseten
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return `req-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 模型是否支持结构化输出 (可根据实际供应商能力扩展)
function supportsStructuredOutput(modelName: string): boolean {
  const supportedPatterns = [
    'gpt-4', 'gpt-3.5-turbo', 'gpt-4o',
    'claude-3', 'claude-3.5',
    'deepseek-chat', 'deepseek-coder',
    'qwen', 'qwen2',
    'llama-3', 'llama-3.1', 'llama-3.2',
    'mistral', 'mixtral',
    'gemini',
  ];
  return supportedPatterns.some(p => modelName.toLowerCase().includes(p));
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const authHeader = req.headers.get('authorization') || '';
  const apiKey = authHeader.replace('Bearer ', '').trim();

  // 验证 API Key 并获取租户信息
  if (!apiKey) {
    return NextResponse.json({ error: { message: 'Missing API key', type: 'auth_error' } }, { status: 401 });
  }

  // 从 api_keys 表验证 (简化版: 用 org_id 直接匹配)
  const keyResult = db.exec(`SELECT org_id, user_id FROM api_keys WHERE key_value = ? AND status = 'active'`, [apiKey]);
  let tenantId = 'default';
  let userId = 'api-user';

  if (keyResult[0]?.values?.length) {
    tenantId = keyResult[0].values[0][0];
    userId = keyResult[0].values[0][1];
  } else {
    // 开发模式: 允许无 key 调用
    tenantId = 'dev';
    userId = 'dev-user';
  }

  const model = body.model || 'deepseek-chat';
  const messages = body.messages || [];
  const maxTokens = body.max_tokens || 1000;

  // 结构化输出检测
  const hasResponseFormat = !!body.response_format;
  const isStructured = hasResponseFormat && (
    body.response_format.type === 'json_object' ||
    (body.response_format.type === 'json_schema' && body.response_format.json_schema)
  );

  // 查找匹配的供应商
  const providers = db.exec(`
    SELECT id, name, base_url, api_key_encrypted, models_json, cost_input_per_1k, cost_output_per_1k, markup_percent, status, priority
    FROM model_providers WHERE status = 'active' ORDER BY priority DESC
  `);

  let selectedProvider = null;
  for (const p of (providers[0]?.values || [])) {
    const models = JSON.parse(p[4] || '[]');
    if (models.includes(model) || models.length === 0) {
      selectedProvider = {
        id: p[0], name: p[1], baseUrl: p[2],
        apiKey: Buffer.from(p[3], 'base64').toString(),
        costInput: p[5], costOutput: p[6], markup: p[7]
      };
      break;
    }
  }

  if (!selectedProvider) {
    return NextResponse.json({ error: { message: `Model ${model} not available`, type: 'model_not_found' } }, { status: 404 });
  }

  const startTime = Date.now();

  try {
    // 构建代理请求体 — 保留 response_format 字段
    const proxyBody: any = {
      model,
      messages,
      max_tokens: maxTokens,
      temperature: body.temperature ?? 0.7,
      stream: false,
    };

    // 保留结构化输出字段
    if (hasResponseFormat) {
      proxyBody.response_format = body.response_format;
    }

    // 保留其他可选字段
    if (body.top_p !== undefined) proxyBody.top_p = body.top_p;
    if (body.stop !== undefined) proxyBody.stop = body.stop;
    if (body.presence_penalty !== undefined) proxyBody.presence_penalty = body.presence_penalty;
    if (body.frequency_penalty !== undefined) proxyBody.frequency_penalty = body.frequency_penalty;
    if (body.seed !== undefined) proxyBody.seed = body.seed;
    if (body.tools !== undefined) proxyBody.tools = body.tools;
    if (body.tool_choice !== undefined) proxyBody.tool_choice = body.tool_choice;

    // 调用实际供应商 API
    const response = await fetch(`${selectedProvider.baseUrl.replace(/\/$/, '')}/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${selectedProvider.apiKey}`,
      },
      body: JSON.stringify(proxyBody),
    });

    const latencyMs = Date.now() - startTime;
    const result = await response.json();

    if (!response.ok) {
      // 记录失败请求
      db.run(
        `INSERT INTO api_requests (id, tenant_id, user_id, endpoint, model_requested, model_used, provider_id, status_code, error_message, latency_ms, is_structured, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [generateId(), tenantId, userId, '/v1/chat/completions', model, model, selectedProvider.id, response.status, result.error?.message || 'Unknown error', latencyMs, isStructured ? 1 : 0, Math.floor(Date.now() / 1000)]
      );
      await saveDb();
      return NextResponse.json(result, { status: response.status });
    }

    // 计算 token 用量和费用
    const usage = result.usage || {};
    const inputTokens = usage.prompt_tokens || 0;
    const outputTokens = usage.completion_tokens || 0;
    const inputCost = (inputTokens / 1000) * selectedProvider.costInput * (1 + selectedProvider.markup / 100);
    const outputCost = (outputTokens / 1000) * selectedProvider.costOutput * (1 + selectedProvider.markup / 100);
    const totalCost = inputCost + outputCost;

    // 记录请求 (含结构化输出标记)
    db.run(
      `INSERT INTO api_requests (id, tenant_id, user_id, endpoint, model_requested, model_used, provider_id, input_tokens, output_tokens, input_cost, output_cost, total_cost, latency_ms, status_code, is_structured, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [generateId(), tenantId, userId, '/v1/chat/completions', model, model, selectedProvider.id, inputTokens, outputTokens, inputCost, outputCost, totalCost, latencyMs, 200, isStructured ? 1 : 0, Math.floor(Date.now() / 1000)]
    );
    await saveDb();

    // 添加费用信息到响应
    result.usage = {
      ...usage,
      cost: totalCost,
      cost_currency: 'CNY',
    };

    // 如果模型不支持结构化输出，添加 _meta 字段说明
    if (isStructured && !supportsStructuredOutput(model)) {
      result._meta = {
        structured_output: {
          requested: true,
          supported: false,
          warning: `Model '${model}' may not support structured output. Consider using a model with JSON mode support (e.g., gpt-4, claude-3, deepseek-chat).`,
          fallback: 'Post-processing validation is recommended.',
        },
      };
    }

    // 如果请求了结构化输出且模型支持，添加确认信息
    if (isStructured && supportsStructuredOutput(model)) {
      result._meta = {
        structured_output: {
          requested: true,
          supported: true,
          format: body.response_format.type,
        },
      };
    }

    return NextResponse.json(result);

  } catch (error: any) {
    const latencyMs = Date.now() - startTime;
    db.run(
      `INSERT INTO api_requests (id, tenant_id, user_id, endpoint, model_requested, provider_id, status_code, error_message, latency_ms, is_structured, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [generateId(), tenantId, userId, '/v1/chat/completions', model, selectedProvider.id, 500, error.message || 'Internal error', latencyMs, isStructured ? 1 : 0, Math.floor(Date.now() / 1000)]
    );
    await saveDb();
    return NextResponse.json({ error: { message: 'Internal server error', type: 'server_error' } }, { status: 500 });
  }
}
