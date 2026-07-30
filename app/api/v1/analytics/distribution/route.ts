/**
 * Observability — Distribution Statistics API
 * GET /root/quant/app/api/v1/analytics/distribution/route.ts
 *
 * Returns distribution data for:
 * - Latency distribution (histogram)
 * - Token consumption distribution
 * - Error type distribution
 * - Model usage distribution
 * - Provider latency comparison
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

  const latencyDist = getLatencyDistribution(db, startTime);
  const tokenDist = getTokenDistribution(db, startTime);
  const errorDist = getErrorDistribution(db, startTime);
  const modelDist = getModelDistribution(db, startTime);
  const providerComparison = getProviderLatencyComparison(db, startTime);

  return NextResponse.json({
    success: true,
    data: {
      period,
      latency_distribution: latencyDist,
      token_distribution: tokenDist,
      error_distribution: errorDist,
      model_distribution: modelDist,
      provider_comparison: providerComparison,
    },
  });
}

function getLatencyDistribution(db: any, startTime: number) {
  // Get all successful latencies and create histogram
  const result = db.exec(
    `SELECT latency_ms FROM api_requests WHERE created_at > ? AND status_code = 200 AND latency_ms IS NOT NULL ORDER BY latency_ms`,
    [startTime]
  );

  const latencies = (result[0]?.values || []).map((r: any) => r[0]);

  if (latencies.length === 0) {
    return { buckets: [], percentiles: { p50: 0, p90: 0, p99: 0 }, count: 0 };
  }

  // Define latency buckets (in ms): 0-100, 100-200, 200-500, 500-1000, 1000-2000, 2000-5000, 5000+
  const bucketDefs = [
    { label: '0-100ms', min: 0, max: 100 },
    { label: '100-200ms', min: 100, max: 200 },
    { label: '200-500ms', min: 200, max: 500 },
    { label: '500-1000ms', min: 500, max: 1000 },
    { label: '1000-2000ms', min: 1000, max: 2000 },
    { label: '2000-5000ms', min: 2000, max: 5000 },
    { label: '5000ms+', min: 5000, max: Infinity },
  ];

  const buckets = bucketDefs.map((b) => ({
    label: b.label,
    count: latencies.filter((l: number) => l >= b.min && l < b.max).length,
  }));

  const sorted = [...latencies].sort((a, b) => a - b);
  const pct = (p: number) => {
    const idx = Math.min(Math.floor((p / 100) * sorted.length), sorted.length - 1);
    return Math.round(sorted[idx]);
  };

  return {
    buckets,
    percentiles: {
      p50: pct(50),
      p90: pct(90),
      p99: pct(99),
      min: sorted[0],
      max: sorted[sorted.length - 1],
      avg: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
    },
    count: latencies.length,
  };
}

function getTokenDistribution(db: any, startTime: number) {
  // Token consumption distribution per request
  const result = db.exec(
    `SELECT (input_tokens + output_tokens) as total_tokens FROM api_requests WHERE created_at > ? AND status_code = 200 ORDER BY total_tokens`,
    [startTime]
  );

  const tokens = (result[0]?.values || []).map((r: any) => r[0]);

  if (tokens.length === 0) {
    return { buckets: [], percentiles: { p50: 0, p90: 0, p99: 0 }, count: 0 };
  }

  const bucketDefs = [
    { label: '0-100', min: 0, max: 100 },
    { label: '100-500', min: 100, max: 500 },
    { label: '500-1K', min: 500, max: 1000 },
    { label: '1K-5K', min: 1000, max: 5000 },
    { label: '5K-10K', min: 5000, max: 10000 },
    { label: '10K-50K', min: 10000, max: 50000 },
    { label: '50K+', min: 50000, max: Infinity },
  ];

  const buckets = bucketDefs.map((b) => ({
    label: b.label,
    count: tokens.filter((t: number) => t >= b.min && t < b.max).length,
  }));

  const sorted = [...tokens].sort((a, b) => a - b);
  const pct = (p: number) => {
    const idx = Math.min(Math.floor((p / 100) * sorted.length), sorted.length - 1);
    return Math.round(sorted[idx]);
  };

  return {
    buckets,
    percentiles: {
      p50: pct(50),
      p90: pct(90),
      p99: pct(99),
      min: sorted[0],
      max: sorted[sorted.length - 1],
      avg: Math.round(sorted.reduce((a, b) => a + b, 0) / sorted.length),
    },
    count: tokens.length,
    total_tokens: sorted.reduce((a, b) => a + b, 0),
  };
}

function getErrorDistribution(db: any, startTime: number) {
  // Group by status code for errors
  const result = db.exec(
    `SELECT status_code, COUNT(*) as count, error_message
     FROM api_requests
     WHERE created_at > ? AND status_code >= 400
     GROUP BY status_code
     ORDER BY count DESC`,
    [startTime]
  );

  const errors = result[0]?.values || [];
  const totalErrors = errors.reduce((sum: number, r: any[]) => sum + r[1], 0);

  // Also get total requests for rate calculation
  const totalResult = db.exec(
    `SELECT COUNT(*) FROM api_requests WHERE created_at > ?`,
    [startTime]
  );
  const totalRequests = totalResult[0]?.values?.[0]?.[0] || 0;

  return {
    error_count: totalErrors,
    total_requests: totalRequests,
    error_rate: totalRequests > 0 ? ((totalErrors / totalRequests) * 100).toFixed(2) + '%' : '0%',
    by_status_code: errors.map((r: any[]) => ({
      status_code: r[0],
      count: r[1],
      percentage: totalErrors > 0 ? ((r[1] / totalErrors) * 100).toFixed(1) + '%' : '0%',
      sample_error: r[2] || null,
    })),
    // Group by error category
    by_category: categorizeErrors(db, startTime),
  };
}

function categorizeErrors(db: any, startTime: number) {
  // Categorize by common error patterns
  const result = db.exec(
    `SELECT
      CASE
        WHEN status_code = 429 THEN 'rate_limit'
        WHEN status_code = 401 OR status_code = 403 THEN 'auth_error'
        WHEN status_code = 400 THEN 'bad_request'
        WHEN status_code = 404 THEN 'not_found'
        WHEN status_code >= 500 AND status_code < 600 THEN 'server_error'
        WHEN error_message LIKE '%timeout%' OR error_message LIKE '%timed out%' THEN 'timeout'
        WHEN error_message LIKE '%connection%' OR error_message LIKE '%ECONNREFUSED%' THEN 'connection_error'
        ELSE 'other'
      END as category,
      COUNT(*) as count
     FROM api_requests
     WHERE created_at > ? AND (status_code >= 400 OR error_message IS NOT NULL)
     GROUP BY category
     ORDER BY count DESC`,
    [startTime]
  );

  return (result[0]?.values || []).map((r: any[]) => ({
    category: r[0],
    count: r[1],
  }));
}

function getModelDistribution(db: any, startTime: number) {
  const result = db.exec(
    `SELECT
      model_requested,
      COUNT(*) as requests,
      SUM(input_tokens + output_tokens) as total_tokens,
      SUM(total_cost) as total_cost,
      AVG(latency_ms) as avg_latency,
      SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as errors
     FROM api_requests
     WHERE created_at > ?
     GROUP BY model_requested
     ORDER BY requests DESC`,
    [startTime]
  );

  const rows = result[0]?.values || [];
  const totalRequests = rows.reduce((sum: number, r: any[]) => sum + r[1], 0);

  return {
    total_requests: totalRequests,
    models: rows.map((r: any[]) => ({
      model: r[0],
      requests: r[1],
      share: totalRequests > 0 ? ((r[1] / totalRequests) * 100).toFixed(1) + '%' : '0%',
      total_tokens: r[2],
      total_cost: Math.round((r[3] || 0) * 100) / 100,
      avg_latency_ms: Math.round(r[4] || 0),
      errors: r[5],
      error_rate: r[1] > 0 ? ((r[5] / r[1]) * 100).toFixed(2) + '%' : '0%',
    })),
  };
}

function getProviderLatencyComparison(db: any, startTime: number) {
  const result = db.exec(
    `SELECT
      COALESCE(p.display_name, r.provider_id, 'unknown') as provider,
      COUNT(*) as requests,
      AVG(r.latency_ms) as avg_latency,
      MIN(r.latency_ms) as min_latency,
      MAX(r.latency_ms) as max_latency,
      SUM(r.total_cost) as total_cost,
      SUM(CASE WHEN r.status_code >= 400 THEN 1 ELSE 0 END) as errors
     FROM api_requests r
     LEFT JOIN model_providers p ON r.provider_id = p.id
     WHERE r.created_at > ? AND r.status_code = 200
     GROUP BY r.provider_id
     ORDER BY avg_latency ASC`,
    [startTime]
  );

  const rows = result[0]?.values || [];

  // Calculate percentiles per provider
  const providerData = rows.map((r: any[]) => ({
    provider: r[0],
    requests: r[1],
    avg_latency_ms: Math.round(r[2] || 0),
    min_latency_ms: r[3] || 0,
    max_latency_ms: r[4] || 0,
    total_cost: Math.round((r[5] || 0) * 100) / 100,
    errors: r[6],
  }));

  // Get per-provider p90
  for (const p of providerData) {
    const p90Result = db.exec(
      `SELECT latency_ms FROM api_requests WHERE created_at > ? AND provider_id = (SELECT id FROM model_providers WHERE display_name = ? LIMIT 1) AND status_code = 200 AND latency_ms IS NOT NULL ORDER BY latency_ms`,
      [startTime, p.provider]
    );
    const lats = (p90Result[0]?.values || []).map((r: any) => r[0]).sort((a: number, b: number) => a - b);
    if (lats.length > 0) {
      const idx = Math.min(Math.floor(0.9 * lats.length), lats.length - 1);
      p.p90_latency_ms = Math.round(lats[idx]);
    } else {
      p.p90_latency_ms = 0;
    }
  }

  return providerData;
}
