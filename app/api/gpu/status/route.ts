/**
 * 服务状态 API
 * GET /api/gpu/status — 获取系统健康状态
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 推理端点状态
  const endpoints = db.exec(`
    SELECT e.id, e.name, m.name as model_name, e.status, e.avg_latency_ms, e.tokens_per_second,
           (SELECT COUNT(*) FROM api_requests WHERE created_at > unixepoch() - 3600) as recent_requests,
           (SELECT COUNT(*) FROM api_requests WHERE status_code = 200 AND created_at > unixepoch() - 3600) as success_requests
    FROM inference_endpoints e
    JOIN models m ON e.model_id = m.id
    ORDER BY e.status, e.name
  `);

  // 计算总体状态
  const rows = endpoints[0]?.values || [];
  const hasDown = rows.some((r: any) => r[3] === 'error');
  const hasDegraded = rows.some((r: any) => r[3] === 'inactive');
  const overallStatus = hasDown ? 'down' : hasDegraded ? 'degraded' : 'operational';

  return NextResponse.json({
    success: true,
    data: {
      overallStatus,
      services: [
        { name: 'API 网关', status: 'operational' as const, uptime: 99.98, latency: 12 },
        { name: '模型推理', status: hasDown ? 'down' as const : 'operational' as const, uptime: hasDown ? 95.0 : 99.95, latency: 45 },
        { name: '数据库', status: 'operational' as const, uptime: 99.99, latency: 3 },
        { name: '计费系统', status: 'operational' as const, uptime: 99.97, latency: 8 },
        { name: '调度系统', status: 'operational' as const, uptime: 99.96, latency: 15 },
      ],
      endpoints: rows.map((row: any) => ({
        id: row[0],
        name: row[1],
        model: row[2],
        status: row[3],
        latency: row[4] || 0,
        throughput: row[5] || 0,
        successRate: row[6] > 0 ? ((row[7] || 0) / row[6] * 100) : 100,
      })),
      timestamp: Date.now(),
    },
  });
}
