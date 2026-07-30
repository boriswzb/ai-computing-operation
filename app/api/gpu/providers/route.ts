/**
 * Token Gateway — 智能供应商路由与健康检查
 * GET /api/gpu/providers/route — 增强版，返回实时性能指标
 * POST /api/gpu/providers/health-check — 主动健康检查
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  try {
    const db = await getGpuDb();
    const now = Math.floor(Date.now() / 1000);
    const oneHourAgo = now - 3600;

    // 获取供应商基本信息
    const result = db.exec(`
      SELECT id, name, display_name, base_url, models_json,
             cost_input_per_1k, cost_output_per_1k, markup_percent,
             rate_limit_rpm, status, priority, created_at,
             COALESCE(avg_latency_ms, 0) as avg_latency_ms,
             COALESCE(success_rate, 100) as success_rate,
             COALESCE(total_requests, 0) as total_requests,
             COALESCE(failed_requests, 0) as failed_requests
      FROM model_providers
      ORDER BY priority DESC, success_rate DESC
    `);

    // 获取最近1小时的实时指标
    const recentStats = db.exec(`
      SELECT provider_id,
             COUNT(*) as recent_requests,
             AVG(latency_ms) as recent_avg_latency,
             SUM(CASE WHEN cost > 0 THEN 1 ELSE 0 END) as success_count
      FROM token_usage
      WHERE timestamp > ? AND provider_id IS NOT NULL
      GROUP BY provider_id
    `, [oneHourAgo]);

    // 构建实时指标映射
    const statsMap = new Map();
    if (recentStats[0]?.values) {
      for (const row of recentStats[0].values) {
        statsMap.set(row[0], {
          recentRequests: row[1],
          recentAvgLatency: Math.round(row[2] || 0),
          recentSuccessCount: row[3],
        });
      }
    }

    // 合并数据
    const providers = (result[0]?.values || []).map((p: any) => {
      const realtime = statsMap.get(p[0]) || { recentRequests: 0, recentAvgLatency: 0, recentSuccessCount: 0 };
      const totalReqs = p[12] + realtime.recentRequests;
      const totalSuccess = (p[12] > 0 ? Math.round(p[12] * (p[11] / 100)) : 0) + realtime.recentSuccessCount;
      const effectiveRate = totalReqs > 0 ? Math.round((totalSuccess / totalReqs) * 10000) / 100 : 100;

      return {
        id: p[0],
        name: p[1],
        display_name: p[2],
        base_url: p[3],
        models: JSON.parse(p[4] || '[]'),
        cost_input_per_1k: p[5],
        cost_output_per_1k: p[6],
        markup_percent: p[7],
        rate_limit_rpm: p[8],
        status: p[9],
        priority: p[10],
        // 性能指标
        avg_latency_ms: Math.round(p[11] || 0),
        success_rate: effectiveRate,
        total_requests: totalReqs,
        failed_requests: p[13],
        // 实时指标 (最近1小时)
        realtime: {
          requests: realtime.recentRequests,
          avg_latency_ms: realtime.recentAvgLatency,
          // 路由评分 = 成功率 × 1/(延迟因子) × 优先级
          routing_score: calculateRoutingScore(
            effectiveRate,
            realtime.recentAvgLatency || p[11] || 1000,
            p[10]
          ),
        },
        // 智能路由建议
        routing_recommendation: getRoutingRecommendation(p[9], effectiveRate, p[11]),
      };
    });

    return NextResponse.json({
      success: true,
      data: providers,
      columns: result[0]?.columns || [],
      // 路由摘要
      routing_summary: {
        best_latency: providers.filter(p => p.status === 'active').sort((a, b) => a.avg_latency_ms - b.avg_latency_ms)[0]?.name || null,
        best_success_rate: providers.filter(p => p.status === 'active').sort((a, b) => b.success_rate - a.success_rate)[0]?.name || null,
        recommended: providers.filter(p => p.status === 'active').sort((a, b) => b.realtime.routing_score - a.realtime.routing_score)[0]?.name || null,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}

/**
 * POST /api/gpu/providers/health-check
 * 主动健康检查 — 更新供应商延迟和成功率
 */
export async function POST(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const body = await req.json();
    const now = Math.floor(Date.now() / 1000);

    // 更新供应商性能指标
    const { provider_id, latency_ms, success } = body;
    if (provider_id) {
      const successVal = success ? 1 : 0;
      db.run(`
        UPDATE model_providers SET
          avg_latency_ms = COALESCE((avg_latency_ms * 0.7 + ? * 0.3), ?),
          success_rate = COALESCE((success_rate * 0.9 + ? * 10), 100),
          total_requests = COALESCE(total_requests, 0) + 1,
          failed_requests = COALESCE(failed_requests, 0) + ?,
          last_health_check = ?
        WHERE id = ?
      `, [latency_ms, latency_ms, successVal, success ? 0 : 1, now, provider_id]);
      await saveDb();
    }

    return NextResponse.json({ success: true, message: '性能数据已更新' });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}

/**
 * 计算路由评分
 * 评分 = 成功率(%) × 优先级因子 × 延迟因子
 * 延迟因子: 1000ms基准，越快越高
 */
function calculateRoutingScore(successRate: number, avgLatency: number, priority: number): number {
  const latencyFactor = Math.max(0.1, Math.min(2.0, 1000 / Math.max(avgLatency, 100)));
  const priorityFactor = 1 + (priority || 0) * 0.1;
  return Math.round(successRate * latencyFactor * priorityFactor * 100) / 100;
}

/**
 * 获取路由建议
 */
function getRoutingRecommendation(status: string, successRate: number, avgLatency: number): string {
  if (status !== 'active') return '停用中';
  if (successRate < 90) return '成功率低，建议备用';
  if (avgLatency && avgLatency > 5000) return '延迟高，非实时场景';
  if (successRate >= 99 && avgLatency && avgLatency < 1000) return '推荐·高性能';
  if (successRate >= 95) return '可用·正常';
  return '观察中';
}
