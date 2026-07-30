/**
 * 服务订购 API
 * GET /api/gpu/services — 获取服务列表
 * POST /api/gpu/services — 创建订单
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export async function GET() {
  const db = await getGpuDb();
  const result = db.exec(`SELECT * FROM service_catalog WHERE status = 'active' ORDER BY service_type, name`);
  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { org_id, service_id, quantity, unit_price, total_price } = body;

  if (!org_id || !service_id) {
    return NextResponse.json({ success: false, error: '缺少参数' }, { status: 400 });
  }

  const id = generateId('ord');
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO orders (id, org_id, service_id, quantity, unit_price, total_price, status, start_date, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [id, org_id, service_id, quantity || 1, unit_price || 0, total_price || 0, now, now, now]
  );
  await saveDb();
  return NextResponse.json({ success: true, data: { id, message: '订单已创建' } });
}
