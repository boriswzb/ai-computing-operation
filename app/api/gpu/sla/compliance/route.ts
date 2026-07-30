/**
 * SLA 合规 API
 * GET /api/gpu/sla/compliance — 获取租户SLA达标情况
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 获取所有SLA策略
  const policies = db.exec(`SELECT * FROM sla_policies`);

  // 获取每个租户的SLA达标情况
  const compliance = db.exec(`
    SELECT 
      o.id as org_id, o.name as org_name,
      sp.id as policy_id, sp.name as policy_name, sp.metric_name, sp.threshold, sp.unit,
      sv.actual_value, sv.violation_time, sv.resolved,
      CASE WHEN sv.id IS NULL THEN 'compliant'
           WHEN sv.resolved = 1 THEN 'recovered'
           ELSE 'violated' END as status
    FROM organizations o
    CROSS JOIN sla_policies sp
    LEFT JOIN sla_violations sv ON sv.org_id = o.id AND sv.sla_policy_id = sp.id
      AND sv.violation_time > unixepoch() - 30 * 86400
    WHERE o.status = 'active'
    ORDER BY o.name, sp.name
  `);

  // 统计
  const stats = db.exec(`
    SELECT 
      o.name as org_name,
      COUNT(sv.id) as total_violations,
      SUM(CASE WHEN sv.resolved = 0 THEN 1 ELSE 0 END) as active_violations,
      SUM(sv.penalty_applied) as total_penalty
    FROM organizations o
    LEFT JOIN sla_violations sv ON sv.org_id = o.id AND sv.violation_time > unixepoch() - 30 * 86400
    WHERE o.status = 'active'
    GROUP BY o.id
    ORDER BY total_violations DESC
  `);

  return NextResponse.json({
    success: true,
    data: {
      policies: policies[0]?.values || [],
      compliance: compliance[0]?.values || [],
      stats: stats[0]?.values || [],
    },
  });
}
