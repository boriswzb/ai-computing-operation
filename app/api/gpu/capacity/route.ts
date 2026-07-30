/**
 * 容量规划 API
 * GET /api/gpu/capacity — 获取容量数据和预测
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 按型号统计GPU库存
  const inventory = db.exec(`
    SELECT model,
           COUNT(*) as total,
           SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as available,
           SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reserved,
           SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenance,
           SUM(CASE WHEN status = 'fault' THEN 1 ELSE 0 END) as fault,
           SUM(memory_gb) as total_memory
    FROM gpu_devices
    GROUP BY model
  `);

  // 按VDC统计分配
  const byVdc = db.exec(`
    SELECT v.name as vdc_name, v.gpu_quota, v.gpu_allocated,
           (v.gpu_quota - v.gpu_allocated) as available
    FROM vdcs v
    WHERE v.status = 'active'
    ORDER BY v.gpu_allocated DESC
  `);

  // 近30天GPU使用趋势
  const usageTrend = db.exec(`
    SELECT date(start_time, 'unixepoch') as day,
           SUM(COALESCE(end_time, unixepoch()) - start_time) / 3600.0 as total_gpu_hours,
           COUNT(*) as job_count
    FROM usage_records
    WHERE start_time > unixepoch() - 30 * 86400
    GROUP BY day
    ORDER BY day DESC
    LIMIT 30
  `);

  // 预留中的GPU
  const reservations = db.exec(`
    SELECT gpu_model, SUM(count) as count, type, status
    FROM gpu_reservations
    WHERE status IN ('pending', 'approved', 'active')
    GROUP BY gpu_model, type, status
  `);

  return NextResponse.json({
    success: true,
    data: {
      inventory: inventory[0]?.values || [],
      byVdc: byVdc[0]?.values || [],
      usageTrend: usageTrend[0]?.values || [],
      reservations: reservations[0]?.values || [],
    },
  });
}
