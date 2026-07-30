/**
 * KV Cache 前缀缓存统计 API (对标 Fireworks AI, SGLang RadixAttention)
 * GET  /api/v1/cache?endpoint_id=xxx&period=day  — 查询缓存统计
 * DELETE /api/v1/cache?endpoint_id=xxx           — 清空缓存
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';
import { saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const endpointId = searchParams.get('endpoint_id');
  const period = searchParams.get('period') || 'day';

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  // 计算时间窗口
  const now = Math.floor(Date.now() / 1000);
  let startTime = now;
  switch (period) {
    case 'hour': startTime = now - 3600; break;
    case 'day': startTime = now - 86400; break;
    case 'week': startTime = now - 7 * 86400; break;
    case 'month': startTime = now - 30 * 86400; break;
    default: startTime = now - 86400;
  }

  // 1. 尝试从 kv_cache_stats 表聚合
  const statsResult = db.exec(
    `SELECT
       COALESCE(SUM(total_requests), 0) as total_requests,
       COALESCE(SUM(cache_hits), 0) as cache_hits,
       COALESCE(SUM(cache_misses), 0) as cache_misses,
       COALESCE(SUM(saved_compute_ms), 0) as saved_compute_ms,
       COALESCE(SUM(saved_cost), 0) as saved_cost
     FROM kv_cache_stats
     WHERE endpoint_id = ? AND created_at > ?`,
    [endpointId, startTime]
  );

  let totalRequests = statsResult[0]?.values?.[0]?.[0] || 0;
  let cacheHits = statsResult[0]?.values?.[0]?.[1] || 0;
  let cacheMisses = statsResult[0]?.values?.[0]?.[2] || 0;
  let savedComputeMs = statsResult[0]?.values?.[0]?.[3] || 0;
  let savedCost = statsResult[0]?.values?.[0]?.[4] || 0;

  // 2. 如果没有缓存统计数据，则基于 api_requests 和 token_usage 表估算
  if (totalRequests === 0 && cacheHits === 0) {
    const estimatedResult = db.exec(
      `SELECT
         COUNT(*) as total,
         COALESCE(SUM(CASE WHEN cache_read_tokens > 0 THEN 1 ELSE 0 END), 0) as hits,
         COALESCE(SUM(CASE WHEN cache_read_tokens = 0 THEN 1 ELSE 0 END), 0) as misses,
         COALESCE(SUM(cache_read_tokens), 0) as cached_tokens_read
       FROM token_usage
       WHERE endpoint_id = ? AND timestamp > ?`,
      [endpointId, startTime]
    );

    totalRequests = estimatedResult[0]?.values?.[0]?.[0] || 0;
    cacheHits = estimatedResult[0]?.values?.[0]?.[1] || 0;
    cacheMisses = estimatedResult[0]?.values?.[0]?.[2] || 0;
    const cachedTokensRead = estimatedResult[0]?.values?.[0]?.[3] || 0;

    // 估算节省: 每个缓存token节省约0.02ms计算时间，成本约$0.000002/token
    savedComputeMs = cachedTokensRead * 0.02;
    savedCost = cachedTokensRead * 0.000002;
  }

  // 3. 缓存条目数
  const entriesResult = db.exec(
    `SELECT COUNT(*) FROM kv_cache_entries WHERE endpoint_id = ?`,
    [endpointId]
  );
  const cacheEntries = entriesResult[0]?.values?.[0]?.[0] || 0;

  // 4. 总缓存大小
  const sizeResult = db.exec(
    `SELECT COALESCE(SUM(size_mb), 0) FROM kv_cache_entries WHERE endpoint_id = ?`,
    [endpointId]
  );
  const totalSizeMb = sizeResult[0]?.values?.[0]?.[0] || 0;

  // 5. 命中率
  const hitRate = totalRequests > 0 ? Math.round((cacheHits / totalRequests) * 10000) / 100 : 0;

  // 6. 按小时/天聚合趋势
  const trendResult = db.exec(
    `SELECT
       CASE WHEN ? = 'hour' THEN strftime('%H:00', created_at, 'unixepoch')
            ELSE strftime('%Y-%m-%d', created_at, 'unixepoch') END as time_bucket,
       SUM(cache_hits) as hits,
       SUM(cache_misses) as misses,
       SUM(total_requests) as requests
     FROM kv_cache_stats
     WHERE endpoint_id = ? AND created_at > ?
     GROUP BY time_bucket
     ORDER BY time_bucket ASC`,
    [period, endpointId, startTime]
  );

  return NextResponse.json({
    success: true,
    data: {
      endpoint_id: endpointId,
      period,
      hit_rate_percent: hitRate,
      cache_hits: cacheHits,
      cache_misses: cacheMisses,
      total_requests: totalRequests,
      saved_compute_ms: Math.round(savedComputeMs * 100) / 100,
      saved_cost: Math.round(savedCost * 1000000) / 1000000,
      cache_entries: cacheEntries,
      total_size_mb: Math.round(totalSizeMb * 100) / 100,
      trend: trendResult[0]?.values || [],
      trendColumns: trendResult[0]?.columns || [],
    },
  });
}

export async function DELETE(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const endpointId = searchParams.get('endpoint_id');

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  // 删除缓存条目
  db.run(`DELETE FROM kv_cache_entries WHERE endpoint_id = ?`, [endpointId]);
  // 删除缓存统计
  db.run(`DELETE FROM kv_cache_stats WHERE endpoint_id = ?`, [endpointId]);
  await saveDb();

  return NextResponse.json({
    success: true,
    message: `Cache cleared for endpoint ${endpointId}`,
  });
}
