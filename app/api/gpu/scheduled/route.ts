/**
 * 定时任务 API
 * GET /api/gpu/scheduled — 获取定时任务列表
 * POST /api/gpu/scheduled — 创建定时任务
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');

  let sql = `SELECT * FROM scheduled_jobs WHERE 1=1`;
  const params: any[] = [];
  if (userId) { sql += ` AND user_id = ?`; params.push(userId); }
  sql += ` ORDER BY next_run_at ASC`;

  const result = db.exec(sql, params);
  return NextResponse.json({
    success: true,
    data: (result[0]?.values || []).map((row: any) => ({
      id: row[0], name: row[3], type: row[4], cron_expression: row[5],
      command: row[6], gpu_count: row[7], gpu_model: row[8],
      status: row[9], last_run_at: row[10], next_run_at: row[11],
      run_count: row[12], success_count: row[13],
    })),
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { id, userId, orgId, name, type, cronExpression, command, gpuCount, gpuModel, status } = body;

  if (!userId || !name || !cronExpression) {
    return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const jobId = id || generateId('job');

  // 简单计算下次运行时间（基于 cron 表达式的前缀匹配）
  const nextRun = now + 3600; // 简化：1 小时后

  if (id) {
    db.run(
      `UPDATE scheduled_jobs SET name = ?, type = ?, cron_expression = ?, command = ?, gpu_count = ?, gpu_model = ?, status = ?, updated_at = ? WHERE id = ?`,
      [name, type || 'custom', cronExpression, command, gpuCount || 1, gpuModel, status || 'active', now, id]
    );
  } else {
    db.run(
      `INSERT INTO scheduled_jobs (id, user_id, org_id, name, type, cron_expression, command, gpu_count, gpu_model, status, next_run_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [jobId, userId, orgId, name, type || 'custom', cronExpression, command, gpuCount || 1, gpuModel, nextRun, now, now]
    );
  }

  await saveDb();
  return NextResponse.json({ success: true, data: { id: jobId, message: id ? '任务已更新' : '任务已创建' } });
}
