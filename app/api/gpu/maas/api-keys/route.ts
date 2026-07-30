/**
 * MaaS API Key管理API
 * GET /api/gpu/maas/api-keys - 获取API Key列表
 * POST /api/gpu/maas/api-keys - 创建API Key
 * PUT /api/gpu/maas/api-keys/[id] - 更新API Key
 * DELETE /api/gpu/maas/api-keys/[id] - 吊销API Key
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateApiKey(): { fullKey: string; prefix: string; hash: string } {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const prefix = 'sk-';
  let key = prefix;
  for (let i = 0; i < 40; i++) {
    key += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  // Simple hash for storage (in production use bcrypt)
  const hash = Buffer.from(key).toString('base64');
  return { fullKey: key, prefix: key.substring(0, 12) + '...', hash };
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');
  const orgId = searchParams.get('orgId');

  let sql = `SELECT id, user_id, org_id, name, key_prefix, permissions,
                    rate_limit_rpm, rate_limit_tpm, rate_limit_concurrent,
                    total_tokens_allowed, total_tokens_used,
                    status, expires_at, last_used_at, created_at
             FROM api_keys WHERE 1=1`;
  const params: any[] = [];

  if (userId) { sql += ` AND user_id = ?`; params.push(userId); }
  if (orgId) { sql += ` AND org_id = ?`; params.push(orgId); }
  sql += ` ORDER BY created_at DESC`;

  const keys = db.exec(sql, params);
  return NextResponse.json({ success: true, data: keys[0]?.values || [] });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const { user_id, org_id, name, rate_limit_rpm, rate_limit_tpm, rate_limit_concurrent, total_tokens_allowed } = body;

  if (!user_id || !name) {
    return NextResponse.json({ success: false, error: '缺少必要字段' }, { status: 400 });
  }

  const { fullKey, prefix, hash } = generateApiKey();
  const id = `ak_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO api_keys (id, user_id, org_id, name, key_prefix, key_hash,
       rate_limit_rpm, rate_limit_tpm, rate_limit_concurrent, total_tokens_allowed, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, user_id, org_id || null, name, prefix, hash,
     rate_limit_rpm || 60, rate_limit_tpm || 100000, rate_limit_concurrent || 5,
     total_tokens_allowed || 0, now]
  );

  await saveDb();
  return NextResponse.json({
    success: true,
    message: 'API Key已创建',
    data: { id, apiKey: fullKey, prefix, message: '请立即复制保存，此Key仅显示一次' },
  });
}
