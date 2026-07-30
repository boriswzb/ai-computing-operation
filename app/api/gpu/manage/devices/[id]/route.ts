/**
 * GPU算力运营系统 — 单设备管理API
 * PUT /api/gpu/manage/devices/[id] — 更新设备信息
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();

  const allowedFields = ['name', 'status', 'rack_location', 'node_id'];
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
    `UPDATE gpu_devices SET ${updates.join(', ')} WHERE id = ?`,
    values
  );

  await saveDb();
  return NextResponse.json({ success: true, message: '设备已更新' });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // 检查设备是否有运行中的作业
  const jobCheck = db.exec(
    `SELECT COUNT(*) FROM jobs, json_each(jobs.gpu_ids) WHERE value = ? AND status = 'running'`,
    [id]
  );

  if (jobCheck[0]?.values[0]?.[0] > 0) {
    return NextResponse.json({ success: false, error: '设备有运行中的作业，无法删除' }, { status: 400 });
  }

  db.run(`DELETE FROM gpu_devices WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: '设备已删除' });
}
