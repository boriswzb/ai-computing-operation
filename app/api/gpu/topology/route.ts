/**
 * GPU算力运营系统 — 集群拓扑API
 * GET /api/gpu/topology — 获取集群拓扑数据（Region/AZ/VDC层级）
 */
import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 按Region/AZ统计
  const regionStats = db.exec(`
    SELECT 
      COALESCE(n.region, '未分配') as region,
      COALESCE(n.az, '未分配') as az,
      COUNT(DISTINCT n.id) as node_count,
      SUM(n.gpu_count) as total_gpus,
      SUM(CASE WHEN n.status = 'online' THEN n.gpu_count ELSE 0 END) as online_gpus
    FROM nodes n
    GROUP BY region, az
    ORDER BY region, az
  `);

  // 节点详情（含region/az/vdc）
  const rackNodes = db.exec(`
    SELECT n.*, v.name as vdc_name, v.org_id,
           SUM(CASE WHEN g.status = 'online' THEN 1 ELSE 0 END) as online_gpus,
           GROUP_CONCAT(DISTINCT g.model) as gpu_models
    FROM nodes n
    LEFT JOIN gpu_devices g ON g.node_id = n.id
    LEFT JOIN vdcs v ON n.vdc_id = v.id
    GROUP BY n.id
    ORDER BY n.region, n.az, n.rack_location
  `);

  // VDC列表
  const vdcs = db.exec(`
    SELECT v.*, o.name as org_name,
           COUNT(DISTINCT n.id) as node_count,
           COALESCE(SUM(n.gpu_count), 0) as allocated_gpus
    FROM vdcs v
    LEFT JOIN organizations o ON v.org_id = o.id
    LEFT JOIN nodes n ON n.vdc_id = v.id
    GROUP BY v.id
    ORDER BY v.region, v.az
  `);

  // 网络域统计
  const networkDomains = db.exec(`
    SELECT network_type, COUNT(*) as pool_count
    FROM resource_pools
    WHERE status = 'active'
    GROUP BY network_type
  `);

  // 资源池分布
  const poolDistribution = db.exec(`
    SELECT p.*
    FROM resource_pools p
    ORDER BY p.status, p.name
  `);

  // GPU利用率热图数据（按Region/AZ）
  const utilizationHeatmap = db.exec(`
    SELECT 
      COALESCE(n.region, '未分配') as region,
      COALESCE(n.az, '未分配') as az,
      AVG(m.utilization) as avg_utilization,
      AVG(m.temperature) as avg_temperature,
      MAX(m.utilization) as max_utilization,
      MIN(m.utilization) as min_utilization
    FROM metrics m
    JOIN gpu_devices g ON m.gpu_id = g.id
    JOIN nodes n ON g.node_id = n.id
    WHERE m.timestamp > unixepoch() - 300
    GROUP BY region, az
  `);

  // 最新指标汇总
  const latestMetrics = db.exec(`
    SELECT 
      COUNT(DISTINCT m.gpu_id) as reporting_gpus,
      AVG(m.utilization) as avg_utilization,
      AVG(m.temperature) as avg_temperature,
      AVG(m.power_watt) as avg_power,
      SUM(m.utilization * m.power_watt) / 1000 as total_power_kw
    FROM metrics m
    WHERE m.timestamp > unixepoch() - 300
  `);

  return NextResponse.json({
    success: true,
    data: {
      regionStats: regionStats[0]?.values || [],
      rackNodes: rackNodes[0]?.values || [],
      vdcs: vdcs[0]?.values || [],
      networkDomains: networkDomains[0]?.values || [],
      poolDistribution: poolDistribution[0]?.values || [],
      utilizationHeatmap: utilizationHeatmap[0]?.values || [],
      latestMetrics: latestMetrics[0]?.values[0] || [],
    },
  });
}
