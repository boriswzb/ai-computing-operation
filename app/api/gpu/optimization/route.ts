/**
 * 成本优化 API
 * GET /api/gpu/optimization — 获取成本优化建议
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 低利用率GPU（在线但利用率<10%）
  const lowUtilGpus = db.exec(`
    SELECT g.id, g.name, g.model, g.memory_gb, n.name as node_name,
           AVG(m.utilization) as avg_util, MAX(m.temperature) as max_temp,
           COUNT(m.id) as metric_count
    FROM gpu_devices g
    LEFT JOIN nodes n ON g.node_id = n.id
    LEFT JOIN metrics m ON g.id = m.gpu_id AND m.timestamp > unixepoch() - 86400
    WHERE g.status = 'online'
    GROUP BY g.id
    HAVING avg_util < 10 OR avg_util IS NULL
    ORDER BY avg_util ASC
  `);

  // 高利用率GPU（利用率>90%，可能需要扩容）
  const highUtilGpus = db.exec(`
    SELECT g.id, g.name, g.model, g.memory_gb, n.name as node_name,
           AVG(m.utilization) as avg_util, MAX(m.temperature) as max_temp
    FROM gpu_devices g
    LEFT JOIN nodes n ON g.node_id = n.id
    LEFT JOIN metrics m ON g.id = m.gpu_id AND m.timestamp > unixepoch() - 86400
    WHERE g.status = 'online'
    GROUP BY g.id
    HAVING avg_util > 90
    ORDER BY avg_util DESC
  `);

  // 按型号统计利用率
  const utilByModel = db.exec(`
    SELECT g.model,
           COUNT(*) as total,
           AVG(m.utilization) as avg_util,
           SUM(CASE WHEN m.utilization < 10 THEN 1 ELSE 0 END) as idle_count,
           SUM(CASE WHEN m.utilization > 90 THEN 1 ELSE 0 END) as saturated_count
    FROM gpu_devices g
    LEFT JOIN metrics m ON g.id = m.gpu_id AND m.timestamp > unixepoch() - 86400
    WHERE g.status = 'online'
    GROUP BY g.model
  `);

  // 租户成本排名
  const tenantCosts = db.exec(`
    SELECT o.name as org_name,
           SUM(b.total_cost) as total_cost,
           SUM(b.total_gpu_hours) as total_gpu_hours,
           SUM(b.total_tokens) as total_tokens
    FROM bills b
    JOIN organizations o ON b.org_id = o.id
    WHERE b.period_start > unixepoch() - 30 * 86400
    GROUP BY b.org_id
    ORDER BY total_cost DESC
    LIMIT 10
  `);

  // 计算潜在节省
  const lowUtilCount = lowUtilGpus[0]?.values?.length || 0;
  const avgPowerPerCard = 350; // W
  const electricityCostPerKwh = 0.8; // ¥/kWh
  const potentialSavingPerDay = lowUtilCount * (avgPowerPerCard / 1000) * 24 * electricityCostPerKwh;

  return NextResponse.json({
    success: true,
    data: {
      lowUtilGpus: lowUtilGpus[0]?.values || [],
      highUtilGpus: highUtilGpus[0]?.values || [],
      utilByModel: utilByModel[0]?.values || [],
      tenantCosts: tenantCosts[0]?.values || [],
      potentialSavingPerDay: potentialSavingPerDay.toFixed(0),
      summary: {
        lowUtilCount,
        highUtilCount: highUtilGpus[0]?.values?.length || 0,
        totalPowerWaste: (lowUtilCount * avgPowerPerCard).toFixed(0),
      }
    },
  });
}
