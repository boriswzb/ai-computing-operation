/**
 * GPU 健康度 API
 * GET /api/gpu/health — 获取GPU健康评分和故障预测
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 获取所有GPU的健康数据（含ECC/XID错误、温度趋势、利用率稳定性）
  const result = db.exec(`
    SELECT 
      g.id, g.name, g.model, g.status, g.memory_gb, g.power_watt,
      n.name as node_name,
      n.rack_location,
      latest.utilization, latest.temperature, latest.power_watt as actual_power,
      latest.ecc_errors, latest.xid_errors,
      avg_util.avg_utilization,
      max_temp.max_temperature,
      total_ecc.total_ecc_errors,
      total_xid.total_xid_errors
    FROM gpu_devices g
    LEFT JOIN nodes n ON g.node_id = n.id
    LEFT JOIN (
      SELECT gpu_id, utilization, temperature, power_watt, ecc_errors, xid_errors
      FROM metrics
      WHERE (gpu_id, timestamp) IN (
        SELECT gpu_id, MAX(timestamp) FROM metrics GROUP BY gpu_id
      )
    ) latest ON g.id = latest.gpu_id
    LEFT JOIN (
      SELECT gpu_id, AVG(utilization) as avg_utilization
      FROM metrics WHERE timestamp > unixepoch() - 86400
      GROUP BY gpu_id
    ) avg_util ON g.id = avg_util.gpu_id
    LEFT JOIN (
      SELECT gpu_id, MAX(temperature) as max_temperature
      FROM metrics WHERE timestamp > unixepoch() - 86400
      GROUP BY gpu_id
    ) max_temp ON g.id = max_temp.gpu_id
    LEFT JOIN (
      SELECT gpu_id, SUM(ecc_errors) as total_ecc_errors
      FROM metrics WHERE timestamp > unixepoch() - 86400
      GROUP BY gpu_id
    ) total_ecc ON g.id = total_ecc.gpu_id
    LEFT JOIN (
      SELECT gpu_id, SUM(xid_errors) as total_xid_errors
      FROM metrics WHERE timestamp > unixepoch() - 86400
      GROUP BY gpu_id
    ) total_xid ON g.id = total_xid.gpu_id
    ORDER BY g.model, g.name
  `);

  const rows = result[0]?.values || [];

  // 计算健康评分
  const healthData = rows.map((r: any) => {
    const [
      id, name, model, status, memory_gb, rated_power,
      node_name, rack_location,
      utilization, temperature, actual_power,
      ecc_errors, xid_errors,
      avg_utilization, max_temperature,
      total_ecc_errors, total_xid_errors
    ] = r;

    // 健康评分算法 (0-100)
    let score = 100;
    
    // ECC错误扣分
    if (total_ecc_errors > 0) score -= Math.min(30, total_ecc_errors * 5);
    // XID错误扣分
    if (total_xid_errors > 0) score -= Math.min(40, total_xid_errors * 10);
    // 高温扣分
    if (max_temperature > 85) score -= 20;
    else if (max_temperature > 75) score -= 10;
    // 状态扣分
    if (status === 'fault') score -= 50;
    else if (status === 'maintenance') score -= 10;
    
    score = Math.max(0, score);

    // 健康等级
    let grade = 'healthy';
    if (score < 60) grade = 'critical';
    else if (score < 80) grade = 'warning';

    // 风险预测
    const risks: string[] = [];
    if (total_ecc_errors > 5) risks.push('ECC错误频繁，建议检修');
    if (total_xid_errors > 0) risks.push('XID错误，驱动或硬件可能异常');
    if (max_temperature > 85) risks.push('温度过高，检查散热');
    if (status === 'fault') risks.push('当前处于故障状态');
    if (avg_utilization < 5 && status === 'online') risks.push('利用率极低，资源浪费');

    return {
      id, name, model, status, memory_gb, rated_power,
      node_name, rack_location,
      utilization, temperature, actual_power,
      ecc_errors: ecc_errors || 0, xid_errors: xid_errors || 0,
      avg_utilization: avg_utilization || 0,
      max_temperature: max_temperature || 0,
      total_ecc_errors: total_ecc_errors || 0,
      total_xid_errors: total_xid_errors || 0,
      score, grade, risks
    };
  });

  return NextResponse.json({
    success: true,
    data: healthData,
  });
}
