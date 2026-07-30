/**
 * 自动扩缩容策略 API
 * GET /api/gpu/autoscaling — 获取扩缩容策略
 * POST /api/gpu/autoscaling — 创建/更新策略
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET() {
  const db = await getGpuDb();
  const result = db.exec(`
    SELECT a.*, e.name as endpoint_name, m.name as model_name,
           COALESCE(e.current_replicas, e.min_replicas, 0) as current_replicas
    FROM autoscaling_policies a
    JOIN inference_endpoints e ON a.endpoint_id = e.id
    JOIN models m ON e.model_id = m.id
    ORDER BY a.created_at DESC
  `);

  return NextResponse.json({
    success: true,
    data: (result[0]?.values || []).map((row: any) => ({
      id: row[0],
      endpoint_id: row[1],
      endpoint_name: row[10],
      model_name: row[11],
      name: row[2],
      min_replicas: row[3],
      max_replicas: row[4],
      metric: row[5],
      target_value: row[6],
      scale_up_cooldown: row[7],
      scale_down_cooldown: row[8],
      current_replicas: row[9],
      status: row[12],
    })),
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { id, endpoint_id, name, min_replicas, max_replicas, metric, target_value, status } = body;

  if (!endpoint_id || !name) {
    return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
  }

  const policyId = id || generateId('asp');
  const now = Math.floor(Date.now() / 1000);

  if (id) {
    db.run(
      `UPDATE autoscaling_policies SET name = ?, min_replicas = ?, max_replicas = ?, metric = ?, target_value = ?, status = ?, updated_at = ? WHERE id = ?`,
      [name, min_replicas || 0, max_replicas || 10, metric || 'requests_per_second', target_value || 100, status || 'active', now, id]
    );
  } else {
    db.run(
      `INSERT INTO autoscaling_policies (id, endpoint_id, name, min_replicas, max_replicas, metric, target_value, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [policyId, endpoint_id, name, min_replicas || 0, max_replicas || 10, metric || 'requests_per_second', target_value || 100, 'active', now, now]
    );
  }

  await saveDb();
  return NextResponse.json({ success: true, data: { id: policyId, message: id ? '策略已更新' : '策略已创建' } });
}
