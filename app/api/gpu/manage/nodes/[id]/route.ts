/**
 * GPU算力运营系统 — 单节点管理API
 * PUT /api/gpu/manage/nodes/[id] — 更新节点
 * DELETE /api/gpu/manage/nodes/[id] — 删除节点
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();

  const allowedFields = ['name', 'cpu_model', 'cpu_count', 'ram_gb', 'ib_ip', 'management_ip', 'rack_location', 'status'];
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

  db.run(
    `UPDATE nodes SET ${updates.join(', ')} WHERE id = ?`,
    values
  );

  await saveDb();
  return NextResponse.json({ success: true, message: '节点已更新' });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // 检查节点是否有GPU
  const gpuCheck = db.exec(`SELECT COUNT(*) FROM gpu_devices WHERE node_id = ?`, [id]);
  if (gpuCheck[0]?.values[0]?.[0] > 0) {
    return NextResponse.json({ success: false, error: '节点下还有GPU设备，无法删除' }, { status: 400 });
  }

  db.run(`DELETE FROM nodes WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: '节点已删除' });
}
