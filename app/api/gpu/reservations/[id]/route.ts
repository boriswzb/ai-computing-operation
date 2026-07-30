/**
 * GPU裸算力出租 — 单个预约操作
 * PUT — 审批/激活/释放
 * DELETE — 取消预约
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();
  const { action, approved_by } = body;

  const now = Math.floor(Date.now() / 1000);

  if (action === 'approve') {
    // 获取预约信息
    const resResult = db.exec(`SELECT * FROM gpu_reservations WHERE id = ?`, [id]);
    if (!resResult[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '预约不存在' }, { status: 404 });
    }
    const res = resResult[0].values[0];
    const resCols = resResult[0].columns;
    const count = res[resCols.indexOf('count')];
    const gpuModel = res[resCols.indexOf('gpu_model')];
    const durationHours = res[resCols.indexOf('duration_hours')];

    // 查找可用GPU
    const availableGpus = db.exec(
      `SELECT id, node_id FROM gpu_devices WHERE model = ? AND status = 'online' LIMIT ?`,
      [gpuModel, count]
    );

    if ((availableGpus[0]?.values?.length || 0) < count) {
      return NextResponse.json({ success: false, error: `可用GPU不足，需要${count}张${gpuModel}，当前仅${availableGpus[0]?.values?.length || 0}张` }, { status: 400 });
    }

    // 分配GPU
    const gpuIds = [];
    for (const gpu of availableGpus[0].values) {
      const deviceId = gpu[0];
      const nodeId = gpu[1];
      gpuIds.push(deviceId);

      // 标记GPU为预留
      db.run(`UPDATE gpu_devices SET status = 'reserved', updated_at = ? WHERE id = ?`, [now, deviceId]);

      // 创建分配记录
      db.run(
        `INSERT INTO gpu_allocations (id, reservation_id, device_id, node_id, allocated_at) VALUES (?, ?, ?, ?, ?)`,
        [`alloc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, id, deviceId, nodeId, now]
      );
    }

    // 更新预约状态
    db.run(
      `UPDATE gpu_reservations SET status = 'active', approved_by = ?, approved_at = ?, started_at = ?, expires_at = ?, updated_at = ? WHERE id = ?`,
      [approved_by || 'system', now, now, now + durationHours * 3600, now, id]
    );

    await saveDb();
    return NextResponse.json({ success: true, data: { id, status: 'active', gpuIds, message: '已分配GPU并激活' } });

  } else if (action === 'revoke') {
    // 释放GPU
    const allocResult = db.exec(`SELECT device_id FROM gpu_allocations WHERE reservation_id = ? AND released_at IS NULL`, [id]);
    if (allocResult[0]?.values) {
      for (const alloc of allocResult[0].values) {
        db.run(`UPDATE gpu_devices SET status = 'online', updated_at = ? WHERE id = ?`, [now, alloc[0]]);
        db.run(`UPDATE gpu_allocations SET released_at = ? WHERE reservation_id = ? AND device_id = ?`, [now, id, alloc[0]]);
      }
    }

    db.run(`UPDATE gpu_reservations SET status = 'revoked', updated_at = ? WHERE id = ?`, [now, id]);
    await saveDb();
    return NextResponse.json({ success: true, data: { id, status: 'revoked', message: '已释放GPU' } });
  }

  return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const now = Math.floor(Date.now() / 1000);

  db.run(`UPDATE gpu_reservations SET status = 'revoked', updated_at = ? WHERE id = ?`, [now, id]);
  db.run(`UPDATE gpu_devices SET status = 'online', updated_at = ? WHERE id IN (SELECT device_id FROM gpu_allocations WHERE reservation_id = ?)`, [now, id]);
  db.run(`UPDATE gpu_allocations SET released_at = ? WHERE reservation_id = ?`, [now, id]);

  await saveDb();
  return NextResponse.json({ success: true, message: '预约已取消' });
}
