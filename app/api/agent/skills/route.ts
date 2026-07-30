/**
 * Agent 编排平台 — Skill 广场
 * GET /api/agent/skills — 获取 Skill 列表
 * POST /api/agent/skills — 发布新 Skill
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return `skill-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const category = searchParams.get('category');
  const status = searchParams.get('status') || 'active';

  let sql = `SELECT * FROM agent_skills WHERE status = ?`;
  const params: any[] = [status];

  if (category && category !== 'all') {
    sql += ` AND category = ?`;
    params.push(category);
  }

  sql += ` ORDER BY call_count DESC, rating DESC`;

  const result = db.exec(sql, params);
  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { name, description, category, icon, workflow_config, tools, required_models, pricing_type, price_per_call, author, tags } = body;

  if (!name) {
    return NextResponse.json({ success: false, error: 'Skill 名称不能为空' }, { status: 400 });
  }

  const id = generateId();
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO agent_skills (id, name, description, category, icon, workflow_config, tools_json, required_models, pricing_type, price_per_call, author, tags_json, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, name, description || '', category || 'general', icon || '🤖', JSON.stringify(workflow_config || {}), JSON.stringify(tools || []), JSON.stringify(required_models || []), pricing_type || 'free', price_per_call || 0, author || 'platform', JSON.stringify(tags || []), 'active', now, now]
  );

  await saveDb();
  return NextResponse.json({ success: true, data: { id, message: 'Skill 已发布' } });
}
