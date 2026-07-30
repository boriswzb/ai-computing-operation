/**
 * Observability — Request Traces API
 * GET /api/v1/analytics/traces
 *
 * Returns trace data with span trees, latency distributions, and percentile stats.
 * Falls back to aggregated api_requests data if no trace records exist (fresh install).
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period') || 'day';
  const traceId = searchParams.get('trace_id');
  const model = searchParams.get('model');
  const provider = searchParams.get('provider');

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  switch (period) {
    case 'hour': startTime = now - 3600; break;
    case 'day': startTime = now - 86400; break;
    case 'week': startTime = now - 7 * 86400; break;
    case 'month': startTime = now - 30 * 86400; break;
  }

  // Check if we have any trace data
  const traceCountResult = db.exec(`SELECT COUNT(*) FROM request_traces WHERE start_time_ms > ?`, [startTime * 1000]);
  const hasTraceData = (traceCountResult[0]?.values?.[0]?.[0] || 0) > 0;

  if (hasTraceData) {
    return getTraceData(db, startTime, traceId, model, provider);
  }

  // Fallback: aggregate from api_requests
  return getAggregatedTraces(db, startTime, model, provider);
}

async function getTraceData(db: any, startTime: number, traceId: string | null, model: string | null, provider: string | null) {
  const startMs = startTime * 1000;

  // Build WHERE clause for filters
  let whereClause = 'WHERE t.start_time_ms > ?';
  const params: any[] = [startMs];

  if (traceId) {
    whereClause += ' AND t.trace_id = ?';
    params.push(traceId);
  }
  if (model) {
    whereClause += ' AND r.model_requested = ?';
    params.push(model);
  }
  if (provider) {
    whereClause += ' AND r.provider_id = ?';
    params.push(provider);
  }

  // Get traces list
  const tracesResult = db.exec(
    `SELECT t.trace_id, t.request_id, t.span_name, t.span_type,
            t.start_time_ms, t.end_time_ms, t.duration_ms,
            t.parent_span_id, t.attributes, t.status,
            r.model_requested, r.provider_id, r.latency_ms, r.status_code
     FROM request_traces t
     LEFT JOIN api_requests r ON t.request_id = r.id
     ${whereClause}
     ORDER BY t.start_time_ms DESC
     LIMIT 500`,
    params
  );

  // Build span tree per trace
  const traces = tracesResult[0]?.values || [];
  const columns = tracesResult[0]?.columns || [];

  // Group spans by trace_id
  const traceMap = new Map<string, any[]>();
  for (const row of traces) {
    const tid = row[0]; // trace_id
    if (!traceMap.has(tid)) traceMap.set(tid, []);
    traceMap.get(tid)!.push({
      trace_id: row[0],
      request_id: row[1],
      span_name: row[2],
      span_type: row[3],
      start_time_ms: row[4],
      end_time_ms: row[5],
      duration_ms: row[6],
      parent_span_id: row[7],
      attributes: row[8],
      status: row[9],
      model: row[10],
      provider_id: row[11],
      request_latency_ms: row[12],
      status_code: row[13],
    });
  }

  // Build tree structure for each trace
  const traceTrees = Array.from(traceMap.entries()).map(([tid, spans]) => {
    const spanMap = new Map<string, any>();
    const rootSpans: any[] = [];

    for (const span of spans) {
      span.children = [];
      spanMap.set(span.span_name + '_' + span.start_time_ms, span);
    }

    for (const span of spans) {
      const parentKey = span.parent_span_id;
      if (parentKey && spanMap.has(parentKey)) {
        spanMap.get(parentKey)!.children.push(span);
      } else {
        rootSpans.push(span);
      }
    }

    return {
      trace_id: tid,
      span_count: spans.length,
      total_duration_ms: Math.max(...spans.map((s: any) => s.duration_ms)),
      spans: rootSpans,
    };
  });

  // Latency distribution from latency_buckets
  const lbResult = db.exec(
    `SELECT ttft_ms, tpot_ms, total_latency_ms, queue_time_ms, prefill_time_ms, decode_time_ms, network_time_ms
     FROM latency_buckets
     WHERE trace_id IN (SELECT DISTINCT trace_id FROM request_traces WHERE start_time_ms > ?)
     LIMIT 10000`,
    [startMs]
  );

  const lbRows = lbResult[0]?.values || [];
  const ttftValues = lbRows.map((r: any) => r[0]).filter((v: any) => v != null).sort((a: number, b: number) => a - b);
  const tpotValues = lbRows.map((r: any) => r[1]).filter((v: any) => v != null).sort((a: number, b: number) => a - b);
  const totalValues = lbRows.map((r: any) => r[2]).filter((v: any) => v != null).sort((a: number, b: number) => a - b);

  return NextResponse.json({
    success: true,
    data: {
      source: 'traces',
      trace_count: traceMap.size,
      total_spans: traces.length,
      traces: traceTrees.slice(0, 50),
      latency_distribution: {
        ttft: buildHistogram(ttftValues, 10),
        tpot: buildHistogram(tpotValues, 10),
        total: buildHistogram(totalValues, 10),
      },
      percentiles: {
        ttft: calcPercentiles(ttftValues),
        tpot: calcPercentiles(tpotValues),
        total: calcPercentiles(totalValues),
      },
    },
  });
}

async function getAggregatedTraces(db: any, startTime: number, model: string | null, provider: string | null) {
  let whereClause = 'WHERE created_at > ?';
  const params: any[] = [startTime];

  if (model) {
    whereClause += ' AND model_requested = ?';
    params.push(model);
  }
  if (provider) {
    whereClause += ' AND provider_id = ?';
    params.push(provider);
  }

  // Aggregate stats from api_requests
  const statsResult = db.exec(
    `SELECT
      COUNT(*) as total_requests,
      COUNT(DISTINCT model_requested) as unique_models,
      COUNT(DISTINCT provider_id) as unique_providers,
      COALESCE(AVG(latency_ms), 0) as avg_latency,
      COALESCE(SUM(input_tokens), 0) as total_input_tokens,
      COALESCE(SUM(output_tokens), 0) as total_output_tokens,
      COALESCE(SUM(total_cost), 0) as total_cost,
      SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as error_count
     FROM api_requests ${whereClause}`,
    params
  );

  const row = statsResult[0]?.values?.[0] || [];
  const totalRequests = row[0] || 0;
  const errorCount = row[7] || 0;

  // Latency percentiles
  const latencyResult = db.exec(
    `SELECT latency_ms FROM api_requests ${whereClause} AND latency_ms IS NOT NULL AND status_code = 200 ORDER BY latency_ms`,
    params
  );
  const latencies = (latencyResult[0]?.values || []).map((r: any) => r[0]).sort((a: number, b: number) => a - b);

  // By model
  const byModel = db.exec(
    `SELECT model_requested, COUNT(*) as requests, AVG(latency_ms) as avg_latency, SUM(total_cost) as cost
     FROM api_requests ${whereClause}
     GROUP BY model_requested ORDER BY requests DESC`,
    params
  );

  // By provider
  const byProvider = db.exec(
    `SELECT p.display_name, COUNT(*) as requests, AVG(r.latency_ms) as avg_latency, SUM(r.total_cost) as cost
     FROM api_requests r LEFT JOIN model_providers p ON r.provider_id = p.id
     ${whereClause}
     GROUP BY r.provider_id ORDER BY requests DESC`,
    params
  );

  // Latency histogram
  const latencyHist = buildHistogram(latencies, 10);

  // Simulated span tree from aggregated data
  const spanTree = generateSimulatedSpanTree(latencies, byModel[0]?.values || []);

  return NextResponse.json({
    success: true,
    data: {
      source: 'aggregated',
      message: 'No detailed trace data available. Showing aggregated statistics from api_requests.',
      summary: {
        total_requests: totalRequests,
        unique_models: row[1],
        unique_providers: row[2],
        avg_latency_ms: Math.round(row[3]),
        total_input_tokens: row[4],
        total_output_tokens: row[5],
        total_cost: row[6],
        error_count: errorCount,
        error_rate: totalRequests > 0 ? ((errorCount / totalRequests) * 100).toFixed(2) + '%' : '0%',
      },
      percentiles: calcPercentiles(latencies),
      latency_histogram: latencyHist,
      by_model: byModel[0]?.values || [],
      by_provider: byProvider[0]?.values || [],
      simulated_span_tree: spanTree,
    },
  });
}

function buildHistogram(sortedValues: number[], buckets: number): { bucket: string; count: number }[] {
  if (sortedValues.length === 0) return [];
  const min = sortedValues[0];
  const max = sortedValues[sortedValues.length - 1];
  const range = max - min || 1;
  const bucketSize = range / buckets;
  const result: { bucket: string; count: number }[] = [];

  for (let i = 0; i < buckets; i++) {
    const low = min + i * bucketSize;
    const high = min + (i + 1) * bucketSize;
    const count = sortedValues.filter((v) => v >= low && (i === buckets - 1 ? v <= high : v < high)).length;
    result.push({ bucket: `${Math.round(low)}-${Math.round(high)}ms`, count });
  }
  return result;
}

function calcPercentiles(sortedValues: number[]): { p50: number; p90: number; p99: number; min: number; max: number; avg: number } {
  if (sortedValues.length === 0) return { p50: 0, p90: 0, p99: 0, min: 0, max: 0, avg: 0 };
  const pct = (p: number) => {
    const idx = Math.min(Math.floor((p / 100) * sortedValues.length), sortedValues.length - 1);
    return Math.round(sortedValues[idx]);
  };
  return {
    p50: pct(50),
    p90: pct(90),
    p99: pct(99),
    min: sortedValues[0],
    max: sortedValues[sortedValues.length - 1],
    avg: Math.round(sortedValues.reduce((a, b) => a + b, 0) / sortedValues.length),
  };
}

function generateSimulatedSpanTree(latencies: number[], byModel: any[]) {
  const avgLatency = latencies.length > 0 ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : 0;
  return {
    span_name: 'request',
    span_type: 'gateway',
    duration_ms: avgLatency,
    children: [
      {
        span_name: 'route',
        span_type: 'router',
        duration_ms: Math.round(avgLatency * 0.05),
        children: [
          {
            span_name: 'model_inference',
            span_type: 'model',
            duration_ms: Math.round(avgLatency * 0.95),
            children: [
              { span_name: 'prefill', span_type: 'prefill', duration_ms: Math.round(avgLatency * 0.1), children: [] },
              { span_name: 'decode', span_type: 'decode', duration_ms: Math.round(avgLatency * 0.85), children: [] },
            ],
          },
        ],
      },
    ],
    model_breakdown: byModel.slice(0, 5),
  };
}
