/**
 * GPU裸算力出租 — 分配记录API
 * GET /api/gpu/allocations — 获取当前分配状态
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('orgId');

  // 资源池可用量
  const poolStats = db.exec(`
    SELECT model,
      COUNT(*) as total,
      SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as available,
      SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as allocated,
      SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenance,
      SUM(CASE WHEN status = 'fault' THEN 1 ELSE 0 END) as fault
    FROM gpu_devices GROUP BY model
  `);

  // 活跃分配
  let allocSql = `
    SELECT a.*, r.gpu_model, r.type, r.org_id, r.user_id, r.expires_at, r.hourly_rate,
           g.name as gpu_name, g.node_id, u.username, o.name as org_name
    FROM gpu_allocations a
    JOIN gpu_reservations r ON a.reservation_id = r.id
    JOIN gpu_devices g ON a.device_id = g.id
    LEFT JOIN users u ON r.user_id = u.id
    LEFT JOIN organizations o ON r.org_id = o.id
    WHERE a.released_at IS NULL
  `;
  const params: any[] = [];
  if (orgId) { allocSql += ` AND r.org_id = ?`; params.push(orgId); }
  allocSql += ` ORDER BY a.allocated_at DESC`;

  const allocations = db.exec(allocSql, params);

  return NextResponse.json({
    success: true,
    data: {
      poolStats: poolStats[0]?.values || [],
      activeAllocations: allocations[0]?.values || [],
      columns: allocations[0]?.columns || [],
    },
  });
}
