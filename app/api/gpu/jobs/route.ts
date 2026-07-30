/**
 * GPU资源管理系统 — 作业管理API
 * GET /api/gpu/jobs — 获取作业列表
 * POST /api/gpu/jobs — 创建作业
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const userId = searchParams.get('userId');

  let sql = `SELECT j.*, u.username FROM jobs j LEFT JOIN users u ON j.user_id = u.id WHERE 1=1`;
  const params: any[] = [];

  if (status) {
    sql += ` AND j.status = ?`;
    params.push(status);
  }
  if (userId) {
    sql += ` AND j.user_id = ?`;
    params.push(userId);
  }

  sql += ` ORDER BY j.created_at DESC LIMIT 100`;

  const result = db.exec(sql, params);
  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const { user_id, name, type, gpu_count, priority, container_image, command, requested_duration_hours, requested_memory_gb } = body;

  if (!user_id || !name || !type || !gpu_count) {
    return NextResponse.json({ success: false, error: '缺少必要字段' }, { status: 400 });
  }

  // 检查配额
  const quotaResult = db.exec(
    `SELECT * FROM quotas WHERE user_id = ?`,
    [user_id]
  );
  
  if (quotaResult[0]?.values?.length) {
    const quota = quotaResult[0].values[0];
    const maxGpus = quota[2] as number; // max_gpus
    
    if (gpu_count > maxGpus) {
      return NextResponse.json({ success: false, error: `超出配额限制，最大可用 ${maxGpus} 张GPU` }, { status: 400 });
    }
  }

  // 查找可用GPU
  const availableGpus = db.exec(
    `SELECT id FROM gpu_devices WHERE status = 'online' AND id NOT IN (
      SELECT json_each.value FROM jobs, json_each(jobs.gpu_ids) 
      WHERE jobs.status = 'running'
    ) LIMIT ?`,
    [gpu_count]
  );

  const job_id = `job-${Date.now()}`;
  const gpuIds = availableGpus[0]?.values?.map((r: any) => r[0]) || [];
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO jobs (id, user_id, name, type, gpu_count, gpu_ids, priority, container_image, command, requested_duration_hours, requested_memory_gb, status, created_at) 
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?)`,
    [job_id, user_id, name, type, gpu_count, JSON.stringify(gpuIds), priority || 0, container_image || null, command || null, requested_duration_hours || null, requested_memory_gb || null, now]
  );

  await saveDb();

  return NextResponse.json({
    success: true,
    data: { job_id, gpu_ids: gpuIds, status: 'queued' },
    message: `作业已提交，分配了 ${gpuIds.length} 张GPU`,
  });
}
