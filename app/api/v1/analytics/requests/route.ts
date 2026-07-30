/**
 * Token Gateway — 请求分析数据
 * GET /api/v1/analytics/requests
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period') || 'day';

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  switch (period) {
    case 'hour': startTime = now - 3600; break;
    case 'day': startTime = now - 86400; break;
    case 'week': startTime = now - 7 * 86400; break;
    case 'month': startTime = now - 30 * 86400; break;
  }

  // 总请求数
  const totalResult = db.exec(`SELECT COUNT(*) FROM api_requests WHERE created_at > ?`, [startTime]);
  const totalRequests = totalResult[0]?.values?.[0]?.[0] || 0;

  // Token 消耗
  const tokensResult = db.exec(
    `SELECT COALESCE(SUM(input_tokens), 0) as input, COALESCE(SUM(output_tokens), 0) as output FROM api_requests WHERE created_at > ?`,
    [startTime]
  );
  const inputTokens = tokensResult[0]?.values?.[0]?.[0] || 0;
  const outputTokens = tokensResult[0]?.values?.[0]?.[1] || 0;

  // 费用
  const costResult = db.exec(
    `SELECT COALESCE(SUM(total_cost), 0) FROM api_requests WHERE created_at > ? AND status_code = 200`,
    [startTime]
  );
  const totalCost = costResult[0]?.values?.[0]?.[0] || 0;

  // 平均延迟
  const latencyResult = db.exec(
    `SELECT COALESCE(AVG(latency_ms), 0) FROM api_requests WHERE created_at > ? AND status_code = 200`,
    [startTime]
  );
  const avgLatency = latencyResult[0]?.values?.[0]?.[0] || 0;

  // 按供应商分组
  const byProvider = db.exec(
    `SELECT p.display_name, COUNT(*) as requests, SUM(r.total_cost) as cost
     FROM api_requests r JOIN model_providers p ON r.provider_id = p.id
     WHERE r.created_at > ? GROUP BY r.provider_id ORDER BY requests DESC`,
    [startTime]
  );

  // 最近请求
  const recent = db.exec(
    `SELECT r.*, p.display_name as provider_name FROM api_requests r
     LEFT JOIN model_providers p ON r.provider_id = p.id
     WHERE r.created_at > ? ORDER BY r.created_at DESC LIMIT 50`,
    [startTime]
  );

  return NextResponse.json({
    success: true,
    data: {
      totalRequests,
      inputTokens,
      outputTokens,
      totalCost,
      avgLatency: Math.round(avgLatency),
      byProvider: byProvider[0]?.values || [],
      recentRequests: recent[0]?.values || [],
      recentColumns: recent[0]?.columns || [],
      period,
    },
  });
}
