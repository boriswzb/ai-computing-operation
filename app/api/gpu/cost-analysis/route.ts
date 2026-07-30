/**
 * 成本分析 API
 * GET /api/gpu/cost-analysis — 成本分析
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const { searchParams } = new URL(req.url);
    const orgId = searchParams.get('orgId');
    const period = searchParams.get('period') || 'month';

    const now = Math.floor(Date.now() / 1000);
    let startTime = now;
    switch (period) {
      case 'day': startTime = now - 86400; break;
      case 'week': startTime = now - 7 * 86400; break;
      case 'month': startTime = now - 30 * 86400; break;
      case 'quarter': startTime = now - 90 * 86400; break;
    }

    // 按 GPU 型号分组统计
    const byGpuModel = db.exec(`
      SELECT gpu_type, SUM(total_cost) as cost, 
             SUM(COALESCE(end_time, unixepoch()) - start_time) / 3600.0 as hours, 
             COUNT(*) as jobs
      FROM usage_records
      WHERE start_time > ?
      GROUP BY gpu_type ORDER BY cost DESC
    `, [startTime]);

    // 闲置资源检测
    const idleResources = db.exec(`
      SELECT g.id, g.name, g.model, AVG(m.utilization) as avg_util
      FROM gpu_devices g
      LEFT JOIN metrics m ON g.id = m.gpu_id AND m.timestamp > unixepoch() - 3600
      WHERE g.status = 'online'
      GROUP BY g.id
      HAVING avg_util < 10 OR avg_util IS NULL
      LIMIT 10
    `);

    const recommendations: string[] = [];
    const idleCount = idleResources[0]?.values?.length || 0;
    if (idleCount > 0) {
      recommendations.push('检测到 ' + idleCount + ' 张 GPU 利用率低于 10%，建议回收或分配任务');
    }
    recommendations.push('使用 Spot 竞价实例可节省 50-70% 训练成本');
    recommendations.push('年付套餐比月付节省约 17%');

    return NextResponse.json({
      success: true,
      data: {
        byGpuModel: byGpuModel[0]?.values || [],
        idleResources: idleResources[0]?.values || [],
        recommendations,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
