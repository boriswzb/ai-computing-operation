/**
 * 配额管理 API
 * GET /api/gpu/quotas — 获取配额列表
 * POST /api/gpu/quotas — 申请/调整配额
 * POST /api/gpu/quotas/apply — 申请配额
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET() {
  const db = await getGpuDb();
  const result = db.exec(`
    SELECT q.*, 
           CASE WHEN q.user_id IS NOT NULL THEN u.username ELSE o.name END as target_name,
           CASE WHEN q.user_id IS NOT NULL THEN 'user' ELSE 'org' END as target_type
    FROM quotas q
    LEFT JOIN users u ON q.user_id = u.id
    LEFT JOIN organizations o ON q.org_id = o.id
    ORDER BY q.priority DESC
  `);

  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  try {
    const db = await getGpuDb();
    const body = await req.json();
    const { action, quotaId, userId, orgId, maxGpus, maxConcurrentJobs, maxGpuHoursPerDay, maxTokenQuota, priority } = body;

    const now = Math.floor(Date.now() / 1000);

    if (action === 'apply') {
      if (!maxGpus && !maxTokenQuota) {
        return NextResponse.json({ success: false, error: '请指定配额需求' }, { status: 400 });
      }

      const id = generateId('quota');
      db.run(
        `INSERT INTO quotas (id, org_id, user_id, max_gpus, max_concurrent_jobs, max_gpu_hours_per_day, max_token_quota, priority, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, orgId || null, userId || null, maxGpus || 0, maxConcurrentJobs || 1, maxGpuHoursPerDay || 0, maxTokenQuota || 0, priority || 0, now, now]
      );
      await saveDb();
      return NextResponse.json({ success: true, data: { id, message: '配额申请已提交，等待审批' } });
    }

    if (action === 'adjust' && quotaId) {
      db.run(
        `UPDATE quotas SET max_gpus = ?, max_concurrent_jobs = ?, max_gpu_hours_per_day = ?, max_token_quota = ?, priority = ?, updated_at = ? WHERE id = ?`,
        [maxGpus, maxConcurrentJobs, maxGpuHoursPerDay, maxTokenQuota, priority, now, quotaId]
      );
      await saveDb();
      return NextResponse.json({ success: true, data: { message: '配额已调整' } });
    }

    return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
  } catch (error: any) {
    console.error('Quota POST error:', error);
    return NextResponse.json({ success: false, error: error.message || String(error) }, { status: 500 });
  }
}
