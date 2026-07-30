/**
 * GPU算力运营系统 — SLA管理API
 * GET /api/gpu/sla — 获取SLA策略和违规记录
 */
import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // SLA策略
  const policies = db.exec(`
    SELECT p.*, o.name as org_name
    FROM sla_policies p
    LEFT JOIN organizations o ON p.org_id = o.id
    ORDER BY p.created_at DESC
  `);

  // SLA违规记录
  const violations = db.exec(`
    SELECT v.*, p.name as policy_name, p.metric_name, p.threshold, p.unit, o.name as org_name
    FROM sla_violations v
    JOIN sla_policies p ON v.sla_policy_id = p.id
    LEFT JOIN organizations o ON v.org_id = o.id
    ORDER BY v.violation_time DESC
    LIMIT 50
  `);

  return NextResponse.json({
    success: true,
    data: {
      policies: policies[0]?.values || [],
      violations: violations[0]?.values || [],
    },
  });
}
