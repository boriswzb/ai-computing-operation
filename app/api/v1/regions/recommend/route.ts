/**
 * Region Recommendation API
 * GET /api/v1/regions/recommend — 推荐最优区域
 *
 * 参数:
 *   gpu_count: 需要的GPU数量
 *   gpu_model: GPU型号 (可选)
 *   priority: 优先级策略 (latency/cost/availability)
 *   org_id: 组织ID (可选，用于检查配额)
 *
 * 算法:
 *   - latency: 选 network_latency_ms 最低且资源足够的
 *   - cost: 选 electricity_cost_factor 最低且资源足够的
 *   - availability: 选 gpu_available 最多的
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);

  const gpuCountParam = searchParams.get('gpu_count');
  const gpuModel = searchParams.get('gpu_model');
  const priority = searchParams.get('priority') || 'availability';
  const orgId = searchParams.get('org_id');

  const gpuCount = parseInt(gpuCountParam || '1', 10);

  if (isNaN(gpuCount) || gpuCount < 1) {
    return NextResponse.json(
      { success: false, error: 'gpu_count must be a positive integer' },
      { status: 400 }
    );
  }

  if (!['latency', 'cost', 'availability'].includes(priority)) {
    return NextResponse.json(
      { success: false, error: 'priority must be one of: latency, cost, availability' },
      { status: 400 }
    );
  }

  // 获取所有 active 区域
  const regionsResult = db.exec(
    `SELECT * FROM regions WHERE status = 'active'`
  );
  const columns = regionsResult[0]?.columns || [];
  let regions = (regionsResult[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    return obj;
  });

  // 如果有 gpu_model 过滤，查询各区域该型号的可用GPU数
  if (gpuModel) {
    const modelStatsResult = db.exec(
      `SELECT n.region_id, COUNT(g.id) as model_available
       FROM gpu_devices g
       JOIN nodes n ON g.node_id = n.id
       WHERE g.model = ? AND g.status = 'online' AND n.region_id IS NOT NULL
       GROUP BY n.region_id`,
      [gpuModel]
    );
    const statsCols = modelStatsResult[0]?.columns || [];
    const modelAvail: Record<string, number> = {};
    for (const row of modelStatsResult[0]?.values || []) {
      const obj: any = {};
      statsCols.forEach((col: string, i: number) => {
        obj[col] = row[i];
      });
      modelAvail[obj.region_id] = obj.model_available;
    }

    // 更新各区域的 gpu_available 为该型号的可用数
    regions = regions.map((r: any) => ({
      ...r,
      gpu_available: modelAvail[r.id] || 0,
    }));
  }

  // 过滤出资源足够的区域
  const eligible = regions.filter((r: any) => r.gpu_available >= gpuCount);

  if (eligible.length === 0) {
    // 没有足够资源的区域，返回所有区域供参考（标记为不足）
    return NextResponse.json({
      success: true,
      data: {
        recommended: null,
        alternatives: regions.map((r: any) => ({
          ...r,
          sufficient: false,
          shortfall: gpuCount - r.gpu_available,
        })),
        reason: `No region has enough available GPUs (${gpuCount} requested). Consider reducing gpu_count or using cross-region scheduling.`,
        cross_region_suggested: true,
      },
    });
  }

  // 根据优先级策略排序
  let sorted: any[];
  let reason: string;

  switch (priority) {
    case 'latency':
      sorted = [...eligible].sort((a, b) => (a.network_latency_ms || 0) - (b.network_latency_ms || 0));
      reason = `Selected ${sorted[0].name} (${sorted[0].code}) — lowest network latency at ${sorted[0].network_latency_ms}ms with ${sorted[0].gpu_available} GPUs available`;
      break;

    case 'cost':
      sorted = [...eligible].sort((a, b) => (a.electricity_cost_factor || 1) - (b.electricity_cost_factor || 1));
      reason = `Selected ${sorted[0].name} (${sorted[0].code}) — lowest cost factor at ${sorted[0].electricity_cost_factor}x with ${sorted[0].gpu_available} GPUs available`;
      break;

    case 'availability':
    default:
      sorted = [...eligible].sort((a, b) => (b.gpu_available || 0) - (a.gpu_available || 0));
      reason = `Selected ${sorted[0].name} (${sorted[0].code}) — highest availability with ${sorted[0].gpu_available} GPUs available`;
      break;
  }

  // 检查组织配额（如果提供了 org_id）
  if (orgId) {
    const quotaResult = db.exec(
      `SELECT * FROM region_quotas WHERE org_id = ? AND region_id = ?`,
      [orgId, sorted[0].id]
    );
    if (quotaResult.length > 0 && quotaResult[0].values.length > 0) {
      const qCols = quotaResult[0].columns;
      const qRow = quotaResult[0].values[0];
      const quota: any = {};
      qCols.forEach((col: string, i: number) => { quota[col] = qRow[i]; });

      if (quota.max_gpus > 0 && gpuCount > quota.max_gpus) {
        // 超出配额，尝试下一个区域
        const fallback = sorted.find((r: any) => {
          const rq = db.exec(`SELECT max_gpus FROM region_quotas WHERE org_id = ? AND region_id = ?`, [orgId, r.id]);
          if (rq.length === 0 || rq[0].values.length === 0) return true;
          const maxGpus = rq[0].values[0][0];
          return maxGpus === 0 || gpuCount <= maxGpus;
        });

        if (fallback) {
          return NextResponse.json({
            success: true,
            data: {
              recommended: { ...fallback, sufficient: true },
              alternatives: sorted.filter((r: any) => r.id !== fallback.id).map((r: any) => ({ ...r, sufficient: true })),
              reason: `Primary recommendation exceeded org quota. Selected ${fallback.name} (${fallback.code}) as fallback — ${fallback.gpu_available} GPUs available`,
              quota_applied: true,
            },
          });
        }
      }
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      recommended: { ...sorted[0], sufficient: true },
      alternatives: sorted.slice(1).map((r: any) => ({ ...r, sufficient: true })),
      reason,
      priority,
      gpu_count_requested: gpuCount,
      gpu_model: gpuModel || null,
    },
  });
}
