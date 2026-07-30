/**
 * Batch 批量推理 API
 * POST /api/gpu/batch — 创建批量推理任务
 * GET /api/gpu/batch — 查询批量任务列表
 * GET /api/gpu/batch/[id] — 查询单个任务状态
 * POST /api/gpu/batch/[id]/cancel — 取消任务
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

// 创建批量推理任务
export async function POST(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const body = await req.json();
    const now = Math.floor(Date.now() / 1000);

    const { org_id, user_id, model_id, requests, discount_percent = 50 } = body;

    if (!org_id || !model_id || !requests || !Array.isArray(requests) || requests.length === 0) {
      return NextResponse.json({ success: false, error: '缺少必要参数: org_id, model_id, requests' }, { status: 400 });
    }

    if (requests.length > 50000) {
      return NextResponse.json({ success: false, error: '单次批量请求不能超过 50,000 条' }, { status: 400 });
    }

    const batchId = `batch_${now}_${Math.random().toString(36).substring(2, 10)}`;

    // 创建批量任务记录
    db.run(`
      INSERT INTO batch_jobs (id, org_id, user_id, model_id, status, total_requests, completed_requests, failed_requests, discount_percent, cost, created_at)
      VALUES (?, ?, ?, ?, 'queued', ?, 0, 0, ?, 0, ?)
    `, [batchId, org_id, user_id, model_id, requests.length, discount_percent, now]);

    // 插入批量请求记录
    for (let i = 0; i < requests.length; i++) {
      const r = requests[i];
      const reqId = `${batchId}_${i}`;
      db.run(`
        INSERT INTO batch_job_requests (id, batch_job_id, custom_id, input_json, status, created_at)
        VALUES (?, ?, ?, ?, 'queued', ?)
      `, [reqId, batchId, r.custom_id || `req_${i}`, JSON.stringify(r), now]);
    }

    await saveDb();

    return NextResponse.json({
      success: true,
      data: {
        batch_id: batchId,
        status: 'queued',
        total_requests: requests.length,
        discount_percent,
        estimated_cost_per_request: '待计算',
        message: `批量任务已创建，共 ${requests.length} 条请求，预计24小时内完成`,
      },
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message, stack: e.stack }, { status: 500 });
  }
}

// 查询批量任务列表
export async function GET(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const { searchParams } = new URL(req.url);
    const orgId = searchParams.get('org_id');
    const status = searchParams.get('status');

    let sql = `SELECT * FROM batch_jobs WHERE 1=1`;
    const params: any[] = [];

    if (orgId) {
      sql += ` AND org_id = ?`;
      params.push(orgId);
    }
    if (status) {
      sql += ` AND status = ?`;
      params.push(status);
    }

    sql += ` ORDER BY created_at DESC LIMIT 50`;

    const result = db.exec(sql, params);

    return NextResponse.json({
      success: true,
      data: result[0]?.values || [],
      columns: result[0]?.columns || [],
    });
  } catch (e: any) {
    return NextResponse.json({ success: false, error: e.message }, { status: 500 });
  }
}
