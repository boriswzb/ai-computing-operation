/**
 * GPU算力运营系统 — 单VDC管理API
 * PUT /api/gpu/vdc/[id] — 更新VDC
 * DELETE /api/gpu/vdc/[id] — 删除VDC
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();

  const allowedFields = ['name', 'description', 'org_id', 'status', 'gpu_quota'];
  const updates: string[] = [];
  const values: any[] = [];

  for (const [key, value] of Object.entries(body)) {
    if (allowedFields.includes(key)) {
      updates.push(`${key} = ?`);
      values.push(value);
    }
  }

  if (updates.length === 0) {
    return NextResponse.json({ success: false, error: '无有效更新字段' }, { status: 400 });
  }

  updates.push('updated_at = unixepoch()');
  values.push(id);

  db.run(`UPDATE vdcs SET ${updates.join(', ')} WHERE id = ?`, values);
  await saveDb();
  return NextResponse.json({ success: true, message: 'VDC已更新' });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // 检查VDC是否有节点
  const nodeCheck = db.exec(`SELECT COUNT(*) FROM nodes WHERE vdc_id = ?`, [id]);
  if (nodeCheck[0]?.values[0]?.[0] > 0) {
    return NextResponse.json({ success: false, error: 'VDC下还有节点，无法删除' }, { status: 400 });
  }

  // 检查是否有子VDC
  const childCheck = db.exec(`SELECT COUNT(*) FROM vdcs WHERE parent_vdc_id = ?`, [id]);
  if (childCheck[0]?.values[0]?.[0] > 0) {
    return NextResponse.json({ success: false, error: 'VDC还有子VDC，无法删除' }, { status: 400 });
  }

  db.run(`DELETE FROM vdc_quotas WHERE vdc_id = ?`, [id]);
  db.run(`DELETE FROM vdcs WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: 'VDC已删除' });
}
