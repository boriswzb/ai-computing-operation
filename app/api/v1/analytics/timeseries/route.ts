/**
 * Observability — Time Series Data API
 * GET /api/v1/analytics/timeseries
 *
 * Returns time-series data points for various metrics, aggregated at different granularities.
 * Metrics: requests, tokens, latency, cost, errors
 * Granularities: minute, hour, day
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const metric = searchParams.get('metric') || 'requests';
  const granularity = searchParams.get('granularity') || 'hour';
  const period = searchParams.get('period') || 'day';

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  switch (period) {
    case 'hour': startTime = now - 3600; break;
    case 'day': startTime = now - 86400; break;
    case 'week': startTime = now - 7 * 86400; break;
    case 'month': startTime = now - 30 * 86400; break;
  }

  // Determine bucket size in seconds based on granularity
  let bucketSeconds = 3600; // default hour
  switch (granularity) {
    case 'minute': bucketSeconds = 60; break;
    case 'hour': bucketSeconds = 3600; break;
    case 'day': bucketSeconds = 86400; break;
  }

  // Clamp granularity for short periods to avoid too many empty buckets
  if (period === 'hour' && bucketSeconds > 300) {
    bucketSeconds = 300; // 5-minute buckets for 1-hour view
  }

  let dataPoints: { timestamp: number; value: number }[] = [];

  switch (metric) {
    case 'requests':
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'COUNT(*)');
      break;
    case 'tokens':
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'SUM(input_tokens + output_tokens)');
      break;
    case 'latency':
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'AVG(latency_ms)', 'AND status_code = 200');
      break;
    case 'cost':
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'SUM(total_cost)');
      break;
    case 'errors':
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'COUNT(*)', 'AND status_code >= 400');
      break;
    default:
      dataPoints = getTimeSeries(db, startTime, bucketSeconds, 'COUNT(*)');
  }

  // Summary statistics
  const summary = getSummary(db, startTime, metric);

  return NextResponse.json({
    success: true,
    data: {
      metric,
      granularity,
      period,
      bucket_seconds: bucketSeconds,
      data_points: dataPoints,
      summary,
    },
  });
}

function getTimeSeries(
  db: any,
  startTime: number,
  bucketSeconds: number,
  aggregate: string,
  extraWhere: string = ''
): { timestamp: number; value: number }[] {
  // Use integer division to create buckets
  const result = db.exec(
    `SELECT
      (CAST(created_at AS INTEGER) / ${bucketSeconds}) * ${bucketSeconds} as bucket,
      ${aggregate} as value
     FROM api_requests
     WHERE created_at > ? ${extraWhere}
     GROUP BY bucket
     ORDER BY bucket ASC`,
    [startTime]
  );

  const rows = result[0]?.values || [];
  return rows.map((row: any[]) => ({
    timestamp: row[0],
    value: Math.round(row[1] * 100) / 100,
  }));
}

function getSummary(db: any, startTime: number, metric: string) {
  let query = '';
  switch (metric) {
    case 'requests':
      query = `SELECT COUNT(*), SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) FROM api_requests WHERE created_at > ?`;
      break;
    case 'tokens':
      query = `SELECT COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0) FROM api_requests WHERE created_at > ?`;
      break;
    case 'latency':
      query = `SELECT COALESCE(AVG(latency_ms), 0), COALESCE(MIN(latency_ms), 0), COALESCE(MAX(latency_ms), 0) FROM api_requests WHERE created_at > ? AND status_code = 200`;
      break;
    case 'cost':
      query = `SELECT COALESCE(SUM(total_cost), 0), COALESCE(AVG(total_cost), 0) FROM api_requests WHERE created_at > ?`;
      break;
    case 'errors':
      query = `SELECT COUNT(*), SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) FROM api_requests WHERE created_at > ?`;
      break;
  }

  const result = db.exec(query, [startTime]);
  const row = result[0]?.values?.[0] || [];

  switch (metric) {
    case 'requests':
      return { total: row[0] || 0, errors: row[1] || 0 };
    case 'tokens':
      return { input_tokens: row[0] || 0, output_tokens: row[1] || 0, total: (row[0] || 0) + (row[1] || 0) };
    case 'latency':
      return { avg_ms: Math.round(row[0] || 0), min_ms: row[1] || 0, max_ms: row[2] || 0 };
    case 'cost':
      return { total: Math.round((row[0] || 0) * 100) / 100, avg_per_request: Math.round((row[1] || 0) * 100) / 100 };
    case 'errors':
      return { total: row[0] || 0, errors: row[1] || 0, error_rate: row[0] > 0 ? ((row[1] / row[0]) * 100).toFixed(2) + '%' : '0%' };
    default:
      return {};
  }
}
