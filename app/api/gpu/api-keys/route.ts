/**
 * Token Gateway — API Key 管理
 * GET /api/gpu/api-keys — 获取 Key 列表
 * POST /api/gpu/api-keys — 创建新 Key
 * DELETE /api/gpu/api-keys — 吊销 Key
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateApiKey(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let key = 'sk-gpu-';
  for (let i = 0; i < 32; i++) {
    key += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return key;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('orgId');

  let sql = `SELECT id, org_id, user_id, key_value, name, permissions, rate_limit_rpm, status, created_at, last_used_at FROM api_keys WHERE 1=1`;
  const params: any[] = [];
  if (orgId) { sql += ` AND org_id = ?`; params.push(orgId); }
  sql += ` ORDER BY created_at DESC`;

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
  const { org_id, user_id, name, rate_limit_rpm } = body;

  if (!org_id || !user_id) {
    return NextResponse.json({ success: false, error: '缺少 org_id 或 user_id' }, { status: 400 });
  }

  const id = `key-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const keyValue = generateApiKey();
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO api_keys (id, org_id, user_id, key_value, name, rate_limit_rpm, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 'active', ?)`,
    [id, org_id, user_id, keyValue, name || 'default', rate_limit_rpm || 60, now]
  );

  await saveDb();
  return NextResponse.json({ success: true, data: { id, key_value: keyValue, message: 'API Key 已创建，请立即保存，此 Key 仅显示一次' } });
}

export async function DELETE(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) return NextResponse.json({ success: false, error: '缺少 id' }, { status: 400 });

  db.run(`UPDATE api_keys SET status = 'revoked' WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: 'API Key 已吊销' });
}
