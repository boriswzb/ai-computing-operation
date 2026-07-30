/**
 * Tokens 运营商 — 单个供应商操作
 * PUT — 更新供应商
 * DELETE — 删除供应商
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

  const updatable = ['display_name', 'base_url', 'status', 'cost_input_per_1k', 'cost_output_per_1k', 'markup_percent', 'rate_limit_rpm', 'priority'];
  for (const key of updatable) {
    if (body[key] !== undefined) {
      fields.push(`${key} = ?`);
      values.push(body[key]);
    }
  }

  if (body.api_key) {
    fields.push('api_key_encrypted = ?');
    values.push(Buffer.from(body.api_key).toString('base64'));
  }
  if (body.models) {
    fields.push('models_json = ?');
    values.push(JSON.stringify(body.models));
  }

  if (!fields.length) {
    return NextResponse.json({ success: false, error: '无更新字段' }, { status: 400 });
  }

  fields.push('updated_at = ?');
  values.push(now);
  values.push(id);

  db.run(`UPDATE model_providers SET ${fields.join(', ')} WHERE id = ?`, values);
  await saveDb();
  return NextResponse.json({ success: true, message: '供应商已更新' });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  db.run(`DELETE FROM model_providers WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: '供应商已删除' });
}
