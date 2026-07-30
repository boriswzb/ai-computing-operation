/**
 * Agent 编排平台 — 单个 Skill 操作
 * PUT — 更新 Skill
 * DELETE — 删除 Skill
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();
  const now = Math.floor(Date.now() / 1000);

  const fields: string[] = [];
  const values: any[] = [];

  const updatable = ['name', 'description', 'category', 'icon', 'pricing_type', 'price_per_call', 'status', 'version', 'rating'];
  for (const key of updatable) {
    if (body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(body[key]);
    }
  }

  if (body.workflow_config) { fields.push('workflow_config = ?'); values.push(JSON.stringify(body.workflow_config)); }
  if (body.tools) { fields.push('tools_json = ?'); values.push(JSON.stringify(body.tools)); }
  if (body.required_models) { fields.push('required_models = ?'); values.push(JSON.stringify(body.required_models)); }
  if (body.tags) { fields.push('tags_json = ?'); values.push(JSON.stringify(body.tags)); }

  if (!fields.length) return NextResponse.json({ success: false, error: '无更新字段' }, { status: 400 });

  fields.push('updated_at = ?');
  values.push(now);
  values.push(id);

  db.run(`UPDATE agent_skills SET ${fields.join(', ')} WHERE id = ?`, values);
  await saveDb();
  return NextResponse.json({ success: true, message: 'Skill 已更新' });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  db.run(`UPDATE agent_skills SET status = 'deprecated', updated_at = ? WHERE id = ?`, [Math.floor(Date.now() / 1000), id]);
  await saveDb();
  return NextResponse.json({ success: true, message: 'Skill 已废弃' });
}
