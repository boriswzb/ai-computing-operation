/**
 * GPU裸算力出租 — 预约管理API
 * GET /api/gpu/reservations — 获取预约列表
 * POST /api/gpu/reservations — 创建预约申请
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('orgId');
  const userId = searchParams.get('userId');
  const status = searchParams.get('status');

  let sql = `SELECT r.*, u.username, o.name as org_name FROM gpu_reservations r
    LEFT JOIN users u ON r.user_id = u.id
    LEFT JOIN organizations o ON r.org_id = o.id WHERE 1=1`;
  const params: any[] = [];

  if (orgId) { sql += ` AND r.org_id = ?`; params.push(orgId); }
  if (userId) { sql += ` AND r.user_id = ?`; params.push(userId); }
  if (status) { sql += ` AND r.status = ?`; params.push(status); }

  sql += ` ORDER BY r.created_at DESC`;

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

  const { org_id, user_id, gpu_model, count, type, purpose, duration_hours } = body;

  if (!org_id || !user_id || !gpu_model || !count) {
    return NextResponse.json({ success: false, error: '缺少必要字段' }, { status: 400 });
  }

  // 型号短名 → 全名映射
  const MODEL_MAP: Record<string, string> = {
    'H100': 'H100-SXM5-80GB',
    'A100': 'A100-SXM4-80GB',
    'L40S': 'L40S',
    'Ascend-910B': 'Ascend-910B',
    'Ascend-910C': 'Ascend-910C',
  };
  const fullModel = MODEL_MAP[gpu_model] || gpu_model;

  // 获取当前费率
  const rateResult = db.exec(
    `SELECT rate_per_hour FROM billing_rates WHERE gpu_model = ? AND effective_to IS NULL LIMIT 1`,
    [fullModel]
  );
  const hourlyRate = rateResult[0]?.values?.[0]?.[0] || 0;

  // 计算费用
  const duration = duration_hours || 24;
  const totalCost = hourlyRate * count * duration;

  // 检查配额
  const quotaResult = db.exec(
    `SELECT max_gpus, max_gpu_hours_per_day FROM quotas WHERE org_id = ? LIMIT 1`,
    [org_id]
  );
  const maxGpus = quotaResult[0]?.values?.[0]?.[0] || 0;

  // 检查当前活跃分配
  const activeResult = db.exec(
    `SELECT COALESCE(SUM(r.count), 0) as active_count FROM gpu_reservations r
     WHERE r.org_id = ? AND r.status IN ('active','approved','pending')`,
    [org_id]
  );
  const activeCount = activeResult[0]?.values?.[0]?.[0] || 0;
  const autoApprove = maxGpus > 0 && (activeCount + count) <= maxGpus;

  const now = Math.floor(Date.now() / 1000);
  const id = generateId('res');

  // 先插入预约记录
  db.run(
    `INSERT INTO gpu_reservations (id, org_id, user_id, gpu_model, count, type, purpose, duration_hours, hourly_rate, auto_approve, status, approved_at, started_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, org_id, user_id, fullModel, count, type || 'on_demand', purpose || '', duration, hourlyRate, autoApprove ? 1 : 0,
     autoApprove ? 'active' : 'pending', autoApprove ? now : null, autoApprove ? now : null, autoApprove ? now + duration * 3600 : null]
  );

  // 自动审批时直接分配GPU（必须在预约记录创建之后，因为allocations有FK引用reservation）
  let gpuIds: string[] = [];
  if (autoApprove) {
    const availableGpus = db.exec(
      `SELECT id, node_id FROM gpu_devices WHERE model = ? AND status = 'online' LIMIT ?`,
      [fullModel, count]
    );
    if ((availableGpus[0]?.values?.length || 0) < count) {
      // GPU不足，回滚预约记录
      db.run(`DELETE FROM gpu_reservations WHERE id = ?`, [id]);
      await saveDb();
      return NextResponse.json({ success: false, error: `可用GPU不足，需要${count}张${gpu_model}，当前仅${availableGpus[0]?.values?.length || 0}张` }, { status: 400 });
    }
    for (const gpu of availableGpus[0].values) {
      gpuIds.push(gpu[0]);
      db.run(`UPDATE gpu_devices SET status = 'reserved', updated_at = ? WHERE id = ?`, [now, gpu[0]]);
      db.run(
        `INSERT INTO gpu_allocations (id, reservation_id, device_id, node_id, allocated_at) VALUES (?, ?, ?, ?, ?)`,
        [`alloc-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, id, gpu[0], gpu[1], now]
      );
    }
  }

  await saveDb();

  return NextResponse.json({
    success: true,
    data: { id, status: autoApprove ? 'active' : 'pending', totalCost, gpuIds, message: autoApprove ? '自动审批通过并已分配GPU' : '等待审批' },
  });
}
