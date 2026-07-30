/**
 * Multi-Region Scheduling API
 * GET  /api/v1/regions — 获取所有区域列表 (含GPU容量、可用量、延迟、成本因子)
 * POST /api/v1/regions — 创建/更新区域 (admin only)
 *
 * 对标: Lambda Labs (单区域US), CoreWeave (多区域US/EU), Nebius (EU+US双区域)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'reg'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/** 从请求头获取用户角色（简化版，实际应从 session/token 获取） */
function getUserRole(req: NextRequest): string {
  return req.headers.get('x-user-role') || 'user';
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get('status');
  const countryFilter = searchParams.get('country');

  // 查询区域列表
  let query = `SELECT * FROM regions WHERE 1=1`;
  const params: any[] = [];

  if (statusFilter) {
    query += ` AND status = ?`;
    params.push(statusFilter);
  }
  if (countryFilter) {
    query += ` AND country = ?`;
    params.push(countryFilter);
  }

  query += ` ORDER BY country, city`;

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const regions = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    return obj;
  });

  // 计算每个区域的GPU统计
  const gpuStatsResult = db.exec(`
    SELECT
      n.region_id,
      COUNT(DISTINCT n.id) as node_count,
      COUNT(g.id) as total_gpus,
      SUM(CASE WHEN g.status = 'online' THEN 1 ELSE 0 END) as online_gpus,
      SUM(CASE WHEN g.status = 'offline' THEN 1 ELSE 0 END) as offline_gpus,
      SUM(CASE WHEN g.status = 'reserved' THEN 1 ELSE 0 END) as reserved_gpus
    FROM nodes n
    LEFT JOIN gpu_devices g ON g.node_id = n.id
    WHERE n.region_id IS NOT NULL
    GROUP BY n.region_id
  `);
  const statsCols = gpuStatsResult[0]?.columns || [];
  const gpuStats: Record<string, any> = {};
  for (const row of gpuStatsResult[0]?.values || []) {
    const obj: any = {};
    statsCols.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    gpuStats[obj.region_id] = obj;
  }

  // 汇总统计
  const summary = {
    total_regions: regions.length,
    active_regions: regions.filter((r: any) => r.status === 'active').length,
    total_gpu_capacity: regions.reduce((sum: number, r: any) => sum + (r.gpu_capacity || 0), 0),
    total_gpu_available: regions.reduce((sum: number, r: any) => sum + (r.gpu_available || 0), 0),
  };

  return NextResponse.json({
    success: true,
    data: {
      regions: regions.map((r: any) => ({
        ...r,
        gpu_stats: gpuStats[r.id] || {
          node_count: 0,
          total_gpus: 0,
          online_gpus: 0,
          offline_gpus: 0,
          reserved_gpus: 0,
        },
      })),
      summary,
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  // Admin only check
  const role = getUserRole(req);
  if (role !== 'admin') {
    return NextResponse.json(
      { success: false, error: 'Forbidden: admin role required' },
      { status: 403 }
    );
  }

  try {
    const body = await req.json();
    const { id, name, code, country, city, lat, lng, status, gpu_capacity, gpu_available, network_latency_ms, electricity_cost_factor } = body;

    if (!name || !code || !country || !city) {
      return NextResponse.json(
        { success: false, error: 'name, code, country, city are required' },
        { status: 400 }
      );
    }

    const now = Math.floor(Date.now() / 1000);
    const regionId = id || genId('reg');

    // UPSERT: 如果 id 存在则更新，否则插入
    if (id) {
      db.run(
        `UPDATE regions SET
          name = ?, code = ?, country = ?, city = ?, lat = ?, lng = ?,
          status = ?, gpu_capacity = ?, gpu_available = ?,
          network_latency_ms = ?, electricity_cost_factor = ?
         WHERE id = ?`,
        [
          name, code, country, city,
          lat || null, lng || null,
          status || 'active',
          gpu_capacity || 0, gpu_available || 0,
          network_latency_ms || 0,
          electricity_cost_factor || 1.0,
          id,
        ]
      );
    } else {
      db.run(
        `INSERT INTO regions (id, name, code, country, city, lat, lng, status, gpu_capacity, gpu_available, network_latency_ms, electricity_cost_factor, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          regionId, name, code, country, city,
          lat || null, lng || null,
          status || 'active',
          gpu_capacity || 0, gpu_available || 0,
          network_latency_ms || 0,
          electricity_cost_factor || 1.0,
          now,
        ]
      );
    }

    return NextResponse.json({
      success: true,
      data: {
        id: regionId,
        name,
        code,
        country,
        city,
        status: status || 'active',
        gpu_capacity: gpu_capacity || 0,
        gpu_available: gpu_available || 0,
        network_latency_ms: network_latency_ms || 0,
        electricity_cost_factor: electricity_cost_factor || 1.0,
        created_at: now,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
