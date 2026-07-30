/**
 * GPU资源管理系统 — 计量计费API (增强版)
 * GET /api/gpu/billing — 获取用量/账单统计（含Token级精确计量）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  const period = searchParams.get('period') || 'month'; // day/week/month

  const now = Math.floor(Date.now() / 1000);
  let startTime = now;

  switch (period) {
    case 'day':
      startTime = now - 86400;
      break;
    case 'week':
      startTime = now - 7 * 86400;
      break;
    case 'month':
      startTime = now - 30 * 86400;
      break;
  }

  // 按用户统计用量
  let usageSql = `
    SELECT 
      u.username,
      u.team,
      COUNT(*) as job_count,
      SUM(j.cost) as total_cost,
      SUM(CASE WHEN j.status = 'running' THEN j.gpu_count ELSE 0 END) as active_gpus
    FROM jobs j
    LEFT JOIN users u ON j.user_id = u.id
    WHERE j.created_at > ?
  `;
  const params: any[] = [startTime];

  if (userId) {
    usageSql += ` AND j.user_id = ?`;
    params.push(userId);
  }

  usageSql += ` GROUP BY j.user_id ORDER BY total_cost DESC`;

  const usageResult = db.exec(usageSql, params);

  // 按GPU型号统计
  const byModelSql = `
    SELECT 
      gpu_type,
      COUNT(*) as job_count,
      SUM(total_cost) as total_cost
    FROM usage_records
    WHERE start_time > ?
    GROUP BY gpu_type
    ORDER BY total_cost DESC
  `;
  const byModelResult = db.exec(byModelSql, [startTime]);

  // 计费规则
  const ratesResult = db.exec(`SELECT * FROM billing_rates WHERE effective_to IS NULL`);

  // ===== Token 级精确计量统计 =====
  const tokenParams: any[] = [startTime];
  let tokenWhere = `WHERE timestamp > ?`;

  if (userId) {
    tokenWhere += ` AND user_id = ?`;
    tokenParams.push(userId);
  }

  // Token维度总统计
  const tokenStatsSql = `
    SELECT
      COALESCE(SUM(prompt_tokens), 0) as total_prompt_tokens,
      COALESCE(SUM(completion_tokens), 0) as total_completion_tokens,
      COALESCE(SUM(total_tokens), 0) as total_all_tokens,
      COALESCE(SUM(cache_read_tokens), 0) as total_cache_read_tokens,
      COALESCE(SUM(cache_write_tokens), 0) as total_cache_write_tokens,
      COALESCE(SUM(cost), 0) as total_token_cost,
      COUNT(*) as total_token_requests,
      COALESCE(AVG(latency_ms), 0) as avg_latency_ms,
      COALESCE(AVG(queue_time_ms), 0) as avg_queue_time_ms,
      COALESCE(AVG(prefill_time_ms), 0) as avg_prefill_time_ms,
      COALESCE(AVG(decode_time_ms), 0) as avg_decode_time_ms
    FROM token_usage
    ${tokenWhere}
  `;
  const tokenStatsResult = db.exec(tokenStatsSql, tokenParams);

  // 按模型的Token费用分布
  const tokenByModelSql = `
    SELECT
      model_id,
      COUNT(*) as request_count,
      SUM(prompt_tokens) as prompt_tokens,
      SUM(completion_tokens) as completion_tokens,
      SUM(total_tokens) as total_tokens,
      SUM(cache_read_tokens) as cache_read_tokens,
      SUM(cache_write_tokens) as cache_write_tokens,
      SUM(cost) as total_cost,
      AVG(latency_ms) as avg_latency_ms
    FROM token_usage
    ${tokenWhere}
    GROUP BY model_id
    ORDER BY total_cost DESC
  `;
  const tokenByModelResult = db.exec(tokenByModelSql, tokenParams);

  // 按Provider的Token统计
  const tokenByProviderSql = `
    SELECT
      provider_id,
      COUNT(*) as request_count,
      SUM(total_tokens) as total_tokens,
      SUM(cache_read_tokens) as cache_read_tokens,
      SUM(cost) as total_cost
    FROM token_usage
    ${tokenWhere}
    GROUP BY provider_id
    ORDER BY total_cost DESC
  `;
  const tokenByProviderResult = db.exec(tokenByProviderSql, tokenParams);

  // 解析Token统计数据
  const tsValues = tokenStatsResult[0]?.values?.[0] || [];
  const totalPromptTokens = Number(tsValues[0]) || 0;
  const totalCompletionTokens = Number(tsValues[1]) || 0;
  const totalAllTokens = Number(tsValues[2]) || 0;
  const totalCacheReadTokens = Number(tsValues[3]) || 0;
  const totalCacheWriteTokens = Number(tsValues[4]) || 0;
  const totalTokenCost = Number(tsValues[5]) || 0;
  const totalTokenRequests = Number(tsValues[6]) || 0;
  const avgLatencyMs = Number(tsValues[7]) || 0;
  const avgQueueTimeMs = Number(tsValues[8]) || 0;
  const avgPrefillTimeMs = Number(tsValues[9]) || 0;
  const avgDecodeTimeMs = Number(tsValues[10]) || 0;

  // 缓存命中率计算：cache_read_tokens / total_tokens
  const cacheHitRate = totalAllTokens > 0
    ? (totalCacheReadTokens / totalAllTokens * 100)
    : 0;

  // 缓存节省费用估算（假设缓存读取成本为正常价格的20%）
  const cacheSavingsEstimate = totalAllTokens > 0
    ? (totalCacheReadTokens / totalAllTokens) * totalTokenCost * 0.8
    : 0;

  // 构建按模型的Token分布
  const modelTokenDistribution = (tokenByModelResult[0]?.values || []).map((row: any[]) => ({
    modelId: row[0],
    requestCount: Number(row[1]) || 0,
    promptTokens: Number(row[2]) || 0,
    completionTokens: Number(row[3]) || 0,
    totalTokens: Number(row[4]) || 0,
    cacheReadTokens: Number(row[5]) || 0,
    cacheWriteTokens: Number(row[6]) || 0,
    totalCost: Number(row[7]) || 0,
    avgLatencyMs: Number(row[8]) || 0,
    cacheHitRate: Number(row[4]) > 0 ? (Number(row[5]) / Number(row[4]) * 100) : 0,
  }));

  // 构建按Provider的Token分布
  const providerTokenStats = (tokenByProviderResult[0]?.values || []).map((row: any[]) => ({
    providerId: row[0],
    requestCount: Number(row[1]) || 0,
    totalTokens: Number(row[2]) || 0,
    cacheReadTokens: Number(row[3]) || 0,
    totalCost: Number(row[4]) || 0,
    cacheHitRate: Number(row[2]) > 0 ? (Number(row[3]) / Number(row[2]) * 100) : 0,
  }));

  return NextResponse.json({
    success: true,
    data: {
      usage: usageResult[0]?.values || [],
      byModel: byModelResult[0]?.values || [],
      rates: ratesResult[0]?.values || [],
      period,
      startTime,
      endTime: now,
      tokenStats: {
        totalPromptTokens,
        totalCompletionTokens,
        totalTokens: totalAllTokens,
        totalCacheReadTokens,
        totalCacheWriteTokens,
        totalTokenCost,
        totalTokenRequests,
        cacheHitRate: Math.round(cacheHitRate * 100) / 100,
        cacheSavingsEstimate: Math.round(cacheSavingsEstimate * 100) / 100,
        avgLatencyMs: Math.round(avgLatencyMs * 100) / 100,
        avgQueueTimeMs: Math.round(avgQueueTimeMs * 100) / 100,
        avgPrefillTimeMs: Math.round(avgPrefillTimeMs * 100) / 100,
        avgDecodeTimeMs: Math.round(avgDecodeTimeMs * 100) / 100,
        byModel: modelTokenDistribution,
        byProvider: providerTokenStats,
      },
    },
  });
}
