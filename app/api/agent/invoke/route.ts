/**
 * Agent 编排平台 — 执行 Agent Skill
 * POST /api/agent/invoke — 调用一个 Skill
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return `exec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { skill_id, input, org_id, user_id } = body;

  if (!skill_id) {
    return NextResponse.json({ success: false, error: '缺少 skill_id' }, { status: 400 });
  }

  // 获取 Skill 信息
  const skillResult = db.exec(`SELECT * FROM agent_skills WHERE id = ? AND status = 'active'`, [skill_id]);
  if (!skillResult[0]?.values?.length) {
    return NextResponse.json({ success: false, error: 'Skill 不存在或已废弃' }, { status: 404 });
  }

  const skill = skillResult[0].values[0];
  const skillCols = skillResult[0].columns;
  const workflowConfig = JSON.parse(skill[skillCols.indexOf('workflow_config')] || '{}');
  const pricingType = skill[skillCols.indexOf('pricing_type')];
  const pricePerCall = skill[skillCols.indexOf('price_per_call')];
  const requiredModels = JSON.parse(skill[skillCols.indexOf('required_models')] || '[]');

  const now = Math.floor(Date.now() / 1000);
  const execId = generateId();
  const startTime = Date.now();

  // 创建执行记录
  db.run(
    `INSERT INTO agent_executions (id, skill_id, org_id, user_id, input_text, status, created_at)
     VALUES (?, ?, ?, ?, ?, 'running', ?)`,
    [execId, skill_id, org_id || 'default', user_id || 'anonymous', input || '', now]
  );
  await saveDb();

  try {
    // 获取 LLM 配置 (从 workflow_config 或默认)
    const model = requiredModels[0] || 'deepseek-chat';
    const promptTemplate = workflowConfig.prompt_template || '{input}';
    const finalPrompt = promptTemplate.replace('{input}', input || '');

    // 调用 LLM (简化版 - 实际应通过 tokens 网关)
    // 这里模拟一个执行结果
    const output = `[Agent 执行结果]\nSkill: ${skill[skillCols.indexOf('name')]}\n输入: ${input}\n处理: ${finalPrompt.substring(0, 100)}...\n状态: 执行完成`;
    const tokensUsed = Math.floor(finalPrompt.length / 4 + 100);
    const cost = pricingType === 'per_call' ? pricePerCall : tokensUsed * 0.001;

    const durationMs = Date.now() - startTime;

    // 更新执行记录
    db.run(
      `UPDATE agent_executions SET output_text = ?, tokens_used = ?, cost = ?, status = 'completed', duration_ms = ? WHERE id = ?`,
      [output, tokensUsed, cost, durationMs, execId]
    );

    // 更新 Skill 调用计数
    db.run(`UPDATE agent_skills SET call_count = call_count + 1 WHERE id = ?`, [skill_id]);

    await saveDb();

    return NextResponse.json({
      success: true,
      data: {
        execution_id: execId,
        output,
        tokens_used: tokensUsed,
        cost,
        duration_ms: durationMs,
        status: 'completed',
      },
    });

  } catch (error: any) {
    db.run(
      `UPDATE agent_executions SET status = 'failed', error_message = ?, duration_ms = ? WHERE id = ?`,
      [error.message || 'Unknown error', Date.now() - startTime, execId]
    );
    await saveDb();
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
