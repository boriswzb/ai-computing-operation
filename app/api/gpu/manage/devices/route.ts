/**
 * GPU算力运营系统 — 设备管理API
 * GET /api/gpu/manage/devices — 获取设备列表（支持筛选/搜索/分页）
 * POST /api/gpu/manage/devices — 批量操作（状态变更/维护模式）
 * PUT /api/gpu/manage/devices/[id] — 更新单个设备
 * DELETE /api/gpu/manage/devices/[id] — 删除设备
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const page = parseInt(searchParams.get('page') || '1');
  const pageSize = parseInt(searchParams.get('pageSize') || '20');
  const status = searchParams.get('status');
  const model = searchParams.get('model');
  const manufacturer = searchParams.get('manufacturer');
  const search = searchParams.get('search');
  const nodeId = searchParams.get('nodeId');

  let whereClause = 'WHERE 1=1';
  const params: any[] = [];

  if (status && status !== 'all') {
    whereClause += ` AND g.status = ?`;
    params.push(status);
  }
  if (model && model !== 'all') {
    whereClause += ` AND g.model = ?`;
    params.push(model);
  }
  if (manufacturer && manufacturer !== 'all') {
    whereClause += ` AND g.manufacturer = ?`;
    params.push(manufacturer);
  }
  if (search) {
    whereClause += ` AND (g.name LIKE ? OR g.id LIKE ? OR n.name LIKE ?)`;
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  if (nodeId) {
    whereClause += ` AND g.node_id = ?`;
    params.push(nodeId);
  }

  // 总数
  const countResult = db.exec(
    `SELECT COUNT(*) FROM gpu_devices g LEFT JOIN nodes n ON g.node_id = n.id ${whereClause}`,
    params
  );
  const total = countResult[0]?.values[0]?.[0] || 0;

  // 分页数据
  const offset = (page - 1) * pageSize;
  const devices = db.exec(
    `SELECT g.*, n.name as node_name, n.rack_location as node_rack
     FROM gpu_devices g
     LEFT JOIN nodes n ON g.node_id = n.id
     ${whereClause}
     ORDER BY g.node_id, g.name
     LIMIT ? OFFSET ?`,
    [...params, pageSize, offset]
  );

  // 筛选选项
  const models = db.exec(`SELECT DISTINCT model FROM gpu_devices ORDER BY model`);
  const manufacturers = db.exec(`SELECT DISTINCT manufacturer FROM gpu_devices ORDER BY manufacturer`);

  return NextResponse.json({
    success: true,
    data: {
      devices: devices[0]?.values || [],
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
      filters: {
        models: models[0]?.values?.flat() || [],
        manufacturers: manufacturers[0]?.values?.flat() || [],
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { action, deviceIds, status } = body;

  if (!deviceIds || !Array.isArray(deviceIds)) {
    return NextResponse.json({ success: false, error: '缺少设备ID' }, { status: 400 });
  }

  const placeholders = deviceIds.map(() => '?').join(',');

  switch (action) {
    case 'set_online':
      db.run(`UPDATE gpu_devices SET status = 'online', updated_at = unixepoch() WHERE id IN (${placeholders})`, deviceIds);
      break;
    case 'set_offline':
      db.run(`UPDATE gpu_devices SET status = 'offline', updated_at = unixepoch() WHERE id IN (${placeholders})`, deviceIds);
      break;
    case 'set_maintenance':
      db.run(`UPDATE gpu_devices SET status = 'maintenance', updated_at = unixepoch() WHERE id IN (${placeholders})`, deviceIds);
      break;
    case 'set_reserved':
      db.run(`UPDATE gpu_devices SET status = 'reserved', updated_at = unixepoch() WHERE id IN (${placeholders})`, deviceIds);
      break;
    case 'set_status':
      if (!status) return NextResponse.json({ success: false, error: '缺少状态参数' }, { status: 400 });
      db.run(`UPDATE gpu_devices SET status = ?, updated_at = unixepoch() WHERE id IN (${placeholders})`, [status, ...deviceIds]);
      break;
    default:
      return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
  }

  await saveDb();
  return NextResponse.json({ success: true, message: `已更新 ${deviceIds.length} 个设备` });
}
