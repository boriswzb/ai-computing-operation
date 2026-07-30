/**
 * 用户订阅 API
 * GET /api/gpu/subscriptions?userId=xxx — 获取用户订阅列表
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');

  if (!userId) {
    return NextResponse.json({ success: false, error: '缺少 userId' }, { status: 400 });
  }

  const result = db.exec(`
    SELECT s.id, s.package_id, p.name as package_name, p.package_type, s.status, s.billing_cycle,
           s.price_paid, s.token_used, s.gpu_hours_used, s.started_at, s.expires_at,
           p.token_quota, p.gpu_hours_quota, p.api_key_limit, p.concurrent_jobs, p.features
    FROM user_subscriptions s
    JOIN packages p ON s.package_id = p.id
    WHERE s.user_id = ?
    ORDER BY s.created_at DESC
  `, [userId]);

  const subscriptions = (result[0]?.values || []).map((row: any) => ({
    id: row[0],
    package_id: row[1],
    package_name: row[2],
    package_type: row[3],
    status: row[4],
    billing_cycle: row[5],
    price_paid: row[6],
    token_used: row[7],
    gpu_hours_used: row[8],
    started_at: row[9],
    expires_at: row[10],
    token_quota: row[11],
    gpu_hours_quota: row[12],
    api_key_limit: row[13],
    concurrent_jobs: row[14],
    features: JSON.parse(row[15] || '[]'),
  }));

  return NextResponse.json({ success: true, data: subscriptions });
}
