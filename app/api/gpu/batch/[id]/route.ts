/**
 * Batch 批量推理 API — 单任务操作
 * GET /api/gpu/batch/[id] — 查询任务状态和结果
 * POST /api/gpu/batch/[id]/cancel — 取消任务
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await getGpuDb();
    const { id } = await params;

    // 获取任务基本信息
    const jobResult = db.exec(`SELECT * FROM batch_jobs WHERE id = ?`, [id]);
    if (!jobResult[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '任务不存在' }, { status: 404 });
    }

    const job = jobResult[0].values[0];
    const columns = jobResult[0].columns;
    const jobObj: any = {};
    columns.forEach((c: string, i: number) => { jobObj[c] = job[i]; });

    // 获取请求统计
    const statsResult = db.exec(`
      SELECT status, COUNT(*) as count
      FROM batch_job_requests
      WHERE batch_job_id = ?
      GROUP BY status
    `, [id]);

    const statusCounts: any = {};
    if (statsResult[0]?.values) {
      for (const row of statsResult[0].values) {
        statusCounts[row[0]] = row[1];
      }
    }

    // 获取最近完成的请求样本
    const recentCompleted = db.exec(`
      SELECT custom_id, tokens_used, cost, completed_at
      FROM batch_job_requests
      WHERE batch_job_id = ? AND status = 'completed'
      ORDER BY completed_at DESC
      LIMIT 5
    `, [id]);

    // 计算进度
    const totalRequests = jobObj.total_requests || 0;
    const completedRequests = jobObj.completed_requests || 0;
    const progress = totalRequests > 0 ? Math.round((completedRequests / totalRequests) * 100) : 0;

    // 估算剩余时间
    let estimatedRemaining = null;
    if (jobObj.status === 'processing' && completedRequests > 0) {
      const elapsed = Math.floor(Date.now() / 1000) - jobObj.created_at;
      const rate = completedRequests / elapsed; // 每秒完成数
      const remaining = (totalRequests - completedRequests) / rate;
      estimatedRemaining = Math.round(remaining);
    }

    return NextResponse.json({
      success: true,
      data: {
        ...jobObj,
        progress,
        status_counts: statusCounts,
        recent_completed: recentCompleted[0]?.values || [],
        estimated_remaining_seconds: estimatedRemaining,
        // 结果下载URL（完成后可用）
        results_available: jobObj.status === 'completed' && completedRequests > 0,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}

// 取消批量任务
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const db = await getGpuDb();
    const { id } = await params;
    const body = await req.json();
    const { action } = body;

    if (action !== 'cancel') {
      return NextResponse.json({ success: false, error: '无效操作' }, { status: 400 });
    }

    const now = Math.floor(Date.now() / 1000);

    // 更新任务状态为 cancelled
    db.run(`UPDATE batch_jobs SET status = 'cancelled', completed_at = ? WHERE id = ? AND status IN ('queued', 'processing')`, [now, id]);

    // 将所有 queued 请求标记为 cancelled
    db.run(`UPDATE batch_job_requests SET status = 'cancelled' WHERE batch_job_id = ? AND status = 'queued'`, [id]);

    await saveDb();

    return NextResponse.json({ success: true, message: '批量任务已取消' });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}
