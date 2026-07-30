/**
 * 钱包充值 API
 * POST /api/gpu/wallet/recharge — 充值（虚拟）
 * GET /api/gpu/wallet — 查询钱包余额和交易记录
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 充值套餐（对标业界）
const RECHARGE_OPTIONS = [
  { amount: 100, bonus: 0, label: '¥100' },
  { amount: 500, bonus: 25, label: '¥500（送¥25）' },
  { amount: 1000, bonus: 60, label: '¥1000（送¥60）' },
  { amount: 5000, bonus: 400, label: '¥5000（送¥400）' },
  { amount: 10000, bonus: 1000, label: '¥10000（送¥1000）' },
];

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId');

  if (!userId) {
    return NextResponse.json({ success: false, error: '缺少 userId' }, { status: 400 });
  }

  // 获取钱包
  const walletResult = db.exec(
    `SELECT id, user_id, balance, frozen_amount, total_recharged, total_consumed FROM user_wallets WHERE user_id = ?`,
    [userId]
  );

  if (!walletResult[0]?.values?.length) {
    return NextResponse.json({ success: false, error: '钱包不存在' }, { status: 404 });
  }

  const wallet = walletResult[0].values[0];

  // 获取最近交易记录
  const transResult = db.exec(
    `SELECT id, type, amount, balance_after, description, status, created_at
     FROM wallet_transactions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20`,
    [userId]
  );

  return NextResponse.json({
    success: true,
    data: {
      wallet: {
        id: wallet[0],
        balance: wallet[2],
        frozen_amount: wallet[3],
        total_recharged: wallet[4],
        total_consumed: wallet[5],
      },
      transactions: transResult[0]?.values || [],
      recharge_options: RECHARGE_OPTIONS,
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { userId, amount, customAmount } = body;

  if (!userId) {
    return NextResponse.json({ success: false, error: '缺少 userId' }, { status: 400 });
  }

  // 确定充值金额和赠送
  let rechargeAmount = customAmount || amount;
  let bonus = 0;

  if (amount) {
    const option = RECHARGE_OPTIONS.find(o => o.amount === amount);
    if (option) {
      rechargeAmount = option.amount;
      bonus = option.bonus;
    }
  }

  if (!rechargeAmount || rechargeAmount <= 0) {
    return NextResponse.json({ success: false, error: '充值金额无效' }, { status: 400 });
  }

  // 获取或创建钱包
  let walletResult = db.exec(`SELECT id FROM user_wallets WHERE user_id = ?`, [userId]);
  let walletId;

  if (!walletResult[0]?.values?.length) {
    walletId = generateId('wal');
    const now = Math.floor(Date.now() / 1000);
    db.run(
      `INSERT INTO user_wallets (id, user_id, balance, total_recharged, created_at, updated_at)
       VALUES (?, ?, 0, 0, ?, ?)`,
      [walletId, userId, now, now]
    );
  } else {
    walletId = walletResult[0].values[0][0];
  }

  const now = Math.floor(Date.now() / 1000);
  const totalAdd = rechargeAmount + bonus;

  // 更新钱包余额
  db.run(
    `UPDATE user_wallets SET balance = balance + ?, total_recharged = total_recharged + ?, updated_at = ? WHERE id = ?`,
    [totalAdd, rechargeAmount, now, walletId]
  );

  // 获取充值后余额
  const newBalance = db.exec(`SELECT balance FROM user_wallets WHERE id = ?`, [walletId])[0]?.values[0][0];

  // 记录充值交易
  const transId = generateId('txn');
  db.run(
    `INSERT INTO wallet_transactions (id, wallet_id, user_id, type, amount, balance_after, description, status, created_at)
     VALUES (?, ?, ?, 'recharge', ?, ?, ?, 'completed', ?)`,
    [transId, walletId, userId, rechargeAmount, newBalance, `充值 ¥${rechargeAmount}`, now]
  );

  // 记录赠送交易
  if (bonus > 0) {
    const bonusTransId = generateId('txn');
    db.run(
      `INSERT INTO wallet_transactions (id, wallet_id, user_id, type, amount, balance_after, description, status, created_at)
       VALUES (?, ?, ?, 'bonus', ?, ?, ?, 'completed', ?)`,
      [bonusTransId, walletId, userId, bonus, newBalance, `充值赠送 ¥${bonus}`, now]
    );
  }

  await saveDb();

  return NextResponse.json({
    success: true,
    data: {
      recharged: rechargeAmount,
      bonus,
      balance: newBalance,
      message: `充值成功！充值 ¥${rechargeAmount}${bonus > 0 ? `，赠送 ¥${bonus}` : ''}`,
    },
  });
}

export { RECHARGE_OPTIONS };
