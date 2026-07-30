/**
 * SLA 量化指标仪表板
 * GET /api/v1/admin/sla
 *
 * 从 api_requests 表聚合计算近7天/30天数据
 * 返回: 可用性%, P50/P95/P99延迟, 错误率, 吞吐TPS + 合规状态 + 趋势
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

// SLA 目标定义
const SLA_TARGETS = {
  availability: { target: 99.9, unit: '%', warning: 99.5 },
  latency_p50: { target: 200, unit: 'ms', warning: 300 },
  latency_p95: { target: 1000, unit: 'ms', warning: 1500 },
  latency_p99: { target: 3000, unit: 'ms', warning: 5000 },
  error_rate: { target: 1.0, unit: '%', warning: 2.0 },
  throughput: { target: 100, unit: 'TPS', warning: 80 },
};

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const period = searchParams.get('period') || '7d';

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  let prevStartTime = now;

  switch (period) {
    case '24h':
      startTime = now - 86400;
      prevStartTime = now - 2 * 86400;
      break;
    case '7d':
      startTime = now - 7 * 86400;
      prevStartTime = now - 14 * 86400;
      break;
    case '30d':
      startTime = now - 30 * 86400;
      prevStartTime = now - 60 * 86400;
      break;
    default:
      startTime = now - 7 * 86400;
      prevStartTime = now - 14 * 86400;
  }

  // ========== 当前周期聚合 ==========
  const currentStats = getPeriodStats(db, startTime, now);
  // ========== 上一周期聚合 (用于趋势对比) ==========
  const prevStats = getPeriodStats(db, prevStartTime, startTime);

  // ========== 可用性 ==========
  const totalRequests = currentStats.totalRequests;
  const errorRequests = currentStats.errorRequests;
  const availability = totalRequests > 0
    ? parseFloat((((totalRequests - errorRequests) / totalRequests) * 100).toFixed(3))
    : 100.0;

  // ========== 延迟百分位数 ==========
  const latencies: number[] = currentStats.latencies as number[];
  const p50 = calcPercentile(latencies, 50);
  const p95 = calcPercentile(latencies, 95);
  const p99 = calcPercentile(latencies, 99);
  const avgLatency = latencies.length > 0
    ? Math.round(latencies.reduce((a: number, b: number) => a + b, 0) / latencies.length)
    : 0;

  // ========== 错误率 ==========
  const errorRate = totalRequests > 0
    ? parseFloat(((errorRequests / totalRequests) * 100).toFixed(2))
    : 0;

  // ========== 吞吐 TPS ==========
  const periodSeconds = now - startTime;
  const tps = periodSeconds > 0
    ? parseFloat((totalRequests / periodSeconds).toFixed(2))
    : 0;

  // ========== 趋势对比 ==========
  const prevTotalRequests = prevStats.totalRequests;
  const prevErrorRequests = prevStats.errorRequests;
  const prevAvailability = prevTotalRequests > 0
    ? (((prevTotalRequests - prevErrorRequests) / prevTotalRequests) * 100)
    : 100.0;
  const prevErrorRate = prevTotalRequests > 0
    ? ((prevErrorRequests / prevTotalRequests) * 100)
    : 0;
  const prevLatencies = prevStats.latencies;
  const prevP50 = calcPercentile(prevLatencies, 50);
  const prevP95 = calcPercentile(prevLatencies, 95);
  const prevP99 = calcPercentile(prevLatencies, 99);
  const prevPeriodSeconds = startTime - prevStartTime;
  const prevTps = prevPeriodSeconds > 0 ? (prevTotalRequests / prevPeriodSeconds) : 0;

  // ========== 合规状态判定 ==========
  const availabilityStatus = availability >= SLA_TARGETS.availability.target
    ? 'compliant'
    : availability >= SLA_TARGETS.availability.warning
      ? 'warning'
      : 'violation';

  const p50Status = p50 <= SLA_TARGETS.latency_p50.target
    ? 'compliant'
    : p50 <= SLA_TARGETS.latency_p50.warning
      ? 'warning'
      : 'violation';

  const p95Status = p95 <= SLA_TARGETS.latency_p95.target
    ? 'compliant'
    : p95 <= SLA_TARGETS.latency_p95.warning
      ? 'warning'
      : 'violation';

  const p99Status = p99 <= SLA_TARGETS.latency_p99.target
    ? 'compliant'
    : p99 <= SLA_TARGETS.latency_p99.warning
      ? 'warning'
      : 'violation';

  const errorRateStatus = errorRate <= SLA_TARGETS.error_rate.target
    ? 'compliant'
    : errorRate <= SLA_TARGETS.error_rate.warning
      ? 'warning'
      : 'violation';

  const tpsStatus = tps >= SLA_TARGETS.throughput.target
    ? 'compliant'
    : tps >= SLA_TARGETS.throughput.warning
      ? 'warning'
      : 'violation';

  // ========== 按天趋势数据 ==========
  const dailyTrend = getDailyTrend(db, startTime, now);

  // ========== 按端点分组统计 ==========
  const byEndpoint = getStatsByEndpoint(db, startTime, now);

  // ========== 保存SLA指标到数据库 ==========
  const metricsToSave = [
    { name: 'availability', type: 'availability', value: availability, unit: '%', status: availabilityStatus },
    { name: 'latency_p50', type: 'latency', value: p50, unit: 'ms', status: p50Status },
    { name: 'latency_p95', type: 'latency', value: p95, unit: 'ms', status: p95Status },
    { name: 'latency_p99', type: 'latency', value: p99, unit: 'ms', status: p99Status },
    { name: 'error_rate', type: 'error_rate', value: errorRate, unit: '%', status: errorRateStatus },
    { name: 'throughput_tps', type: 'throughput', value: tps, unit: 'TPS', status: tpsStatus },
  ];

  saveMetrics(db, metricsToSave, period);

  return NextResponse.json({
    success: true,
    data: {
      period,
      evaluated_at: now,
      summary: {
        total_requests: totalRequests,
        error_requests: errorRequests,
        total_tokens: currentStats.totalTokens,
        total_cost: currentStats.totalCost,
      },
      metrics: {
        availability: {
          value: availability,
          unit: '%',
          target: SLA_TARGETS.availability.target,
          status: availabilityStatus,
          trend: calcTrend(availability, prevAvailability, 'higher_better'),
        },
        latency: {
          p50: { value: p50, unit: 'ms', target: SLA_TARGETS.latency_p50.target, status: p50Status, trend: calcTrend(p50, prevP50, 'lower_better') },
          p95: { value: p95, unit: 'ms', target: SLA_TARGETS.latency_p95.target, status: p95Status, trend: calcTrend(p95, prevP95, 'lower_better') },
          p99: { value: p99, unit: 'ms', target: SLA_TARGETS.latency_p99.target, status: p99Status, trend: calcTrend(p99, prevP99, 'lower_better') },
          avg: { value: avgLatency, unit: 'ms' },
        },
        error_rate: {
          value: errorRate,
          unit: '%',
          target: SLA_TARGETS.error_rate.target,
          status: errorRateStatus,
          trend: calcTrend(errorRate, prevErrorRate, 'lower_better'),
        },
        throughput: {
          value: tps,
          unit: 'TPS',
          target: SLA_TARGETS.throughput.target,
          status: tpsStatus,
          trend: calcTrend(tps, prevTps, 'higher_better'),
        },
      },
      compliance: {
        overall: determineOverallStatus([availabilityStatus, p50Status, p95Status, p99Status, errorRateStatus, tpsStatus]),
        details: [
          { metric: '可用性', status: availabilityStatus },
          { metric: 'P50延迟', status: p50Status },
          { metric: 'P95延迟', status: p95Status },
          { metric: 'P99延迟', status: p99Status },
          { metric: '错误率', status: errorRateStatus },
          { metric: '吞吐量', status: tpsStatus },
        ],
      },
      daily_trend: dailyTrend,
      by_endpoint: byEndpoint,
    },
  });
}

// ========== 辅助函数 ==========

function getPeriodStats(db: any, startTime: number, endTime: number) {
  const totalResult = db.exec(
    `SELECT COUNT(*) FROM api_requests WHERE created_at > ? AND created_at <= ?`,
    [startTime, endTime]
  );
  const totalRequests = totalResult[0]?.values?.[0]?.[0] || 0;

  const errorResult = db.exec(
    `SELECT COUNT(*) FROM api_requests WHERE created_at > ? AND created_at <= ? AND status_code >= 400`,
    [startTime, endTime]
  );
  const errorRequests = errorResult[0]?.values?.[0]?.[0] || 0;

  const tokensResult = db.exec(
    `SELECT COALESCE(SUM(input_tokens), 0), COALESCE(SUM(output_tokens), 0), COALESCE(SUM(total_cost), 0)
     FROM api_requests WHERE created_at > ? AND created_at <= ?`,
    [startTime, endTime]
  );
  const totalTokens = (tokensResult[0]?.values?.[0]?.[0] || 0) + (tokensResult[0]?.values?.[0]?.[1] || 0);
  const totalCost = tokensResult[0]?.values?.[0]?.[2] || 0;

  // 获取延迟数据用于百分位数计算
  const latencyResult = db.exec(
    `SELECT latency_ms FROM api_requests
     WHERE created_at > ? AND created_at <= ? AND latency_ms IS NOT NULL AND status_code = 200
     ORDER BY latency_ms`,
    [startTime, endTime]
  );
  const latencies = (latencyResult[0]?.values || []).map((r: any) => r[0]).sort((a: number, b: number) => a - b);

  return { totalRequests, errorRequests, totalTokens, totalCost, latencies };
}

function getDailyTrend(db: any, startTime: number, endTime: number) {
  const days: { date: string; requests: number; errors: number; avg_latency: number; availability: number }[] = [];
  const daySeconds = 86400;

  for (let t = startTime; t < endTime; t += daySeconds) {
    const dayEnd = Math.min(t + daySeconds, endTime);
    const dayLabel = new Date(t * 1000).toISOString().slice(0, 10);

    const dayResult = db.exec(
      `SELECT COUNT(*),
              SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END),
              COALESCE(AVG(latency_ms), 0)
       FROM api_requests WHERE created_at > ? AND created_at <= ?`,
      [t, dayEnd]
    );
    const row = dayResult[0]?.values?.[0] || [0, 0, 0];
    const req = row[0] || 0;
    const err = row[1] || 0;
    const lat = Math.round(row[2] || 0);
    const avail = req > 0 ? parseFloat((((req - err) / req) * 100).toFixed(2)) : 100;

    days.push({ date: dayLabel, requests: req, errors: err, avg_latency: lat, availability: avail });
  }

  return days;
}

function getStatsByEndpoint(db: any, startTime: number, endTime: number) {
  const result = db.exec(
    `SELECT endpoint,
            COUNT(*) as requests,
            SUM(CASE WHEN status_code >= 400 THEN 1 ELSE 0 END) as errors,
            COALESCE(AVG(latency_ms), 0) as avg_latency,
            COALESCE(SUM(total_cost), 0) as cost
     FROM api_requests
     WHERE created_at > ? AND created_at <= ?
     GROUP BY endpoint
     ORDER BY requests DESC
     LIMIT 20`,
    [startTime, endTime]
  );

  return (result[0]?.values || []).map((r: any) => ({
    endpoint: r[0],
    requests: r[1],
    errors: r[2],
    avg_latency: Math.round(r[3]),
    error_rate: r[1] > 0 ? parseFloat(((r[2] / r[1]) * 100).toFixed(2)) : 0,
    cost: r[4],
  }));
}

function calcPercentile(sortedValues: number[], p: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(Math.floor((p / 100) * sortedValues.length), sortedValues.length - 1);
  return Math.round(sortedValues[idx]);
}

function calcTrend(current: number, previous: number, direction: 'higher_better' | 'lower_better') {
  if (previous === 0) return { direction: 'stable', change_percent: 0 };
  const change = ((current - previous) / previous) * 100;
  const changePercent = parseFloat(Math.abs(change).toFixed(2));

  let dir: string;
  if (Math.abs(change) < 1) {
    dir = 'stable';
  } else if (direction === 'higher_better') {
    dir = change > 0 ? 'up' : 'down';
  } else {
    dir = change < 0 ? 'up' : 'down';
  }

  return { direction: dir, change_percent: changePercent };
}

function determineOverallStatus(statuses: string[]): string {
  if (statuses.includes('violation')) return 'violation';
  if (statuses.includes('warning')) return 'warning';
  return 'compliant';
}

function saveMetrics(db: any, metrics: { name: string; type: string; value: number; unit: string; status: string }[], period: string) {
  const now = Math.floor(Date.now() / 1000);
  for (const m of metrics) {
    const id = `sla_${m.name}_${now}`;
    db.run(
      `INSERT INTO sla_metrics (id, metric_name, metric_type, target_value, actual_value, unit, evaluation_period, status, measured_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, m.name, m.type, 0, m.value, m.unit, period, m.status, now]
    );
  }
}
