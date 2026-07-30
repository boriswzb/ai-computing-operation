/**
 * 用户注册 API
 * POST /api/gpu/users/register — 注册新用户
 * GET /api/gpu/users — 获取用户列表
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

  let sql = `SELECT id, username, email, role, org_id, team, status, created_at FROM users WHERE 1=1`;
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
  const { username, email, password, org_name, role } = body;

  if (!username || !email || !password) {
    return NextResponse.json({ success: false, error: '用户名、邮箱、密码不能为空' }, { status: 400 });
  }

  // 检查用户名是否已存在
  const existing = db.exec(`SELECT id FROM users WHERE username = ? OR email = ?`, [username, email]);
  if (existing[0]?.values?.length) {
    return NextResponse.json({ success: false, error: '用户名或邮箱已存在' }, { status: 409 });
  }

  const now = Math.floor(Date.now() / 1000);
  const userId = generateId('usr');

  // 创建组织（如果是新用户注册）
  let orgId = body.org_id;
  if (!orgId && org_name) {
    orgId = generateId('org');
    db.run(
      `INSERT INTO organizations (id, name, contact_email, status, created_at, updated_at)
       VALUES (?, ?, ?, 'active', ?, ?)`,
      [orgId, org_name, email, now, now]
    );
  }

  // 创建用户
  db.run(
    `INSERT INTO users (id, username, email, role, org_id, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, 'active', ?, ?)`,
    [userId, username, email, role || 'user', orgId, now, now]
  );

  // 创建钱包
  const walletId = generateId('wal');
  db.run(
    `INSERT INTO user_wallets (id, user_id, balance, created_at, updated_at)
     VALUES (?, ?, 0, ?, ?)`,
    [walletId, userId, now, now]
  );

  // 赠送新用户注册奖励（¥10 体验金）
  const bonusAmount = 10;
  db.run(
    `UPDATE user_wallets SET balance = balance + ?, total_recharged = total_recharged + ?, updated_at = ? WHERE id = ?`,
    [bonusAmount, bonusAmount, now, walletId]
  );

  // 记录赠送交易
  const transId = generateId('txn');
  db.run(
    `INSERT INTO wallet_transactions (id, wallet_id, user_id, type, amount, balance_after, description, status, created_at)
     VALUES (?, ?, ?, 'bonus', ?, ?, '新用户注册奖励', 'completed', ?)`,
    [transId, walletId, userId, bonusAmount, bonusAmount, now]
  );

  await saveDb();

  return NextResponse.json({
    success: true,
    data: {
      user_id: userId,
      username,
      email,
      org_id: orgId,
      wallet_id: walletId,
      bonus: bonusAmount,
      message: '注册成功！已赠送 ¥10 体验金'
    },
  });
}
