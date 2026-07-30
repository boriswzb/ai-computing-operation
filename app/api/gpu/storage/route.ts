/**
 * 持久化存储 API
 * GET /api/gpu/storage — 获取存储卷列表
 * POST /api/gpu/storage — 创建存储卷
 * POST /api/gpu/storage/snapshot — 创建快照
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');

  let sql = `SELECT * FROM storage_volumes WHERE status != 'deleted'`;
  const params: any[] = [];
  if (userId) { sql += ` AND user_id = ?`; params.push(userId); }
  sql += ` ORDER BY created_at DESC`;

  const result = db.exec(sql, params);
  return NextResponse.json({
    success: true,
    data: (result[0]?.values || []).map((row: any) => ({
      id: row[0], name: row[1], user_id: row[2], org_id: row[3],
      size_gb: row[4], used_gb: row[5], volume_type: row[6],
      status: row[7], attached_to: row[8], region: row[9],
    })),
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { action, userId, orgId, volumeId, name, sizeGb, volumeType } = body;

  const now = Math.floor(Date.now() / 1000);

  if (action === 'snapshot') {
    if (!volumeId || !name) {
      return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
    }
    const vol = db.exec(`SELECT size_gb FROM storage_volumes WHERE id = ?`, [volumeId]);
    if (!vol[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '存储卷不存在' }, { status: 404 });
    }
    const snapId = generateId('snap');
    db.run(
      `INSERT INTO volume_snapshots (id, volume_id, name, size_gb, status, created_at)
       VALUES (?, ?, ?, ?, 'completed', ?)`,
      [snapId, volumeId, name, vol[0].values[0][0], now]
    );
    await saveDb();
    return NextResponse.json({ success: true, data: { snapshot_id: snapId, message: '快照已创建' } });
  }

  // 创建存储卷
  if (!userId || !name || !sizeGb) {
    return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
  }

  const volId = generateId('vol');
  db.run(
    `INSERT INTO storage_volumes (id, name, user_id, org_id, size_gb, volume_type, status, region, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [volId, name, userId, orgId, sizeGb, volumeType || 'ssd', body.region || 'cn-north-1', now, now]
  );
  await saveDb();
  return NextResponse.json({ success: true, data: { volume_id: volId, message: '存储卷已创建' } });
}
