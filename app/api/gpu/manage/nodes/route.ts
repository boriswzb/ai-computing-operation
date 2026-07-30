/**
 * GPU算力运营系统 — 节点管理API
 * GET /api/gpu/manage/nodes — 获取节点列表
 * POST /api/gpu/manage/nodes — 创建节点
 * PUT /api/gpu/manage/nodes/[id] — 更新节点
 * DELETE /api/gpu/manage/nodes/[id] — 删除节点
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  const nodes = db.exec(`
    SELECT n.*,
           COUNT(g.id) as actual_gpu_count,
           SUM(CASE WHEN g.status = 'online' THEN 1 ELSE 0 END) as online_gpus,
           GROUP_CONCAT(DISTINCT g.model) as gpu_models
    FROM nodes n
    LEFT JOIN gpu_devices g ON g.node_id = n.id
    GROUP BY n.id
    ORDER BY n.rack_location, n.name
  `);

  return NextResponse.json({
    success: true,
    data: nodes[0]?.values || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const { id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, gpu_count } = body;

  if (!id || !name) {
    return NextResponse.json({ success: false, error: '缺少必要字段' }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO nodes (id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, status, gpu_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'offline', ?, ?, ?)`,
    [id, name, cpu_model || null, cpu_count || null, ram_gb || null, ib_ip || null, management_ip || null, rack_location || null, gpu_count || 0, now, now]
  );

  await saveDb();
  return NextResponse.json({ success: true, message: '节点已创建' });
}
