/**
 * MaaS Token用量分析API
 * GET /api/gpu/maas/usage - 获取Token使用统计
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period') || 'day';
  const userId = searchParams.get('userId');
  const orgId = searchParams.get('orgId');

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  let groupFormat = '%Y-%m-%d %H:00';

  switch (period) {
    case 'hour': startTime = now - 3600; groupFormat = '%Y-%m-%d %H:%M'; break;
    case 'day': startTime = now - 7 * 86400; groupFormat = '%Y-%m-%d'; break;
    case 'month': startTime = now - 90 * 86400; groupFormat = '%Y-%m-%d'; break;
    case 'year': startTime = now - 365 * 86400; groupFormat = '%Y-%m'; break;
  }

  // 时间趋势
  let timeSql = `
    SELECT strftime('${groupFormat}', created_at, 'unixepoch') as time,
           COUNT(*) as requests,
           SUM(prompt_tokens) as prompt_tokens,
           SUM(completion_tokens) as completion_tokens,
           SUM(total_tokens) as total_tokens,
           SUM(total_cost) as cost,
           AVG(latency_ms) as avg_latency
    FROM token_usage_records
    WHERE created_at > ?
  `;
  const timeParams: any[] = [startTime];
  if (userId) { timeSql += ` AND user_id = ?`; timeParams.push(userId); }
  if (orgId) { timeSql += ` AND org_id = ?`; timeParams.push(orgId); }
  timeSql += ` GROUP BY time ORDER BY time`;

  const timeTrend = db.exec(timeSql, timeParams);

  // 按模型统计
  let modelSql = `
    SELECT m.name, COUNT(*) as requests,
           SUM(t.total_tokens) as total_tokens,
           SUM(t.total_cost) as cost
    FROM token_usage_records t
    JOIN models m ON t.model_id = m.id
    WHERE t.created_at > ?
  `;
  const modelParams: any[] = [startTime];
  if (userId) { modelSql += ` AND t.user_id = ?`; modelParams.push(userId); }
  if (orgId) { modelSql += ` AND t.org_id = ?`; modelParams.push(orgId); }
  modelSql += ` GROUP BY t.model_id ORDER BY cost DESC`;

  const byModel = db.exec(modelSql, modelParams);

  // 汇总
  let sumSql = `
    SELECT COUNT(*) as total_requests,
           SUM(prompt_tokens) as total_prompt_tokens,
           SUM(completion_tokens) as total_completion_tokens,
           SUM(total_tokens) as total_tokens,
           SUM(total_cost) as total_cost,
           AVG(latency_ms) as avg_latency
    FROM token_usage_records
    WHERE created_at > ?
  `;
  const sumParams: any[] = [startTime];
  if (userId) { sumSql += ` AND user_id = ?`; sumParams.push(userId); }
  if (orgId) { sumSql += ` AND org_id = ?`; sumParams.push(orgId); }

  const summary = db.exec(sumSql, sumParams);

  return NextResponse.json({
    success: true,
    data: {
      timeTrend: timeTrend[0]?.values || [],
      byModel: byModel[0]?.values || [],
      summary: summary[0]?.values[0] || [0, 0, 0, 0, 0, 0],
    },
  });
}
