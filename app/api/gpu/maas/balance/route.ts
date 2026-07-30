/**
 * MaaS 余额/充值API
 * GET /api/gpu/maas/balance - 获取余额和交易记录
 * POST /api/gpu/maas/balance/recharge - 充值
 * POST /api/gpu/maas/balance/consume - 消费（内部调用）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('orgId');
  const userId = searchParams.get('userId');

  // 获取余额账户
  let accountSql = `SELECT * FROM balance_accounts WHERE 1=1`;
  const accountParams: any[] = [];
  if (orgId) { accountSql += ` AND org_id = ?`; accountParams.push(orgId); }
  if (userId) { accountSql += ` AND user_id = ?`; accountParams.push(userId); }

  const account = db.exec(accountSql, accountParams);
  const accountData = account[0]?.values?.[0];

  // 获取最近交易记录
  if (accountData) {
    const txSql = `SELECT * FROM balance_transactions WHERE account_id = ? ORDER BY created_at DESC LIMIT 50`;
    const txs = db.exec(txSql, [accountData[0]]);
    return NextResponse.json({
      success: true,
      data: {
        account: accountData,
        transactions: txs[0]?.values || [],
      },
    });
  }

  return NextResponse.json({ success: true, data: { account: null, transactions: [] } });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { action, orgId, userId, amount, description } = body;

  if (action === 'recharge') {
    // 充值
    if (!amount || amount <= 0) {
      return NextResponse.json({ success: false, error: '充值金额必须大于0' }, { status: 400 });
    }

    // 查找或创建账户
    let account = db.exec(
      `SELECT * FROM balance_accounts WHERE org_id = ? OR user_id = ?`,
      [orgId || null, userId || null]
    );

    let accountId: string;
    const now = Math.floor(Date.now() / 1000);

    if (account[0]?.values?.length) {
      accountId = account[0].values[0][0];
      const balanceBefore = account[0].values[0][3];
      const balanceAfter = balanceBefore + amount;
      db.run(
        `UPDATE balance_accounts SET balance = ?, total_recharged = total_recharged + ?, updated_at = ? WHERE id = ?`,
        [balanceAfter, amount, now, accountId]
      );
    } else {
      accountId = `bal_${Date.now()}`;
      db.run(
        `INSERT INTO balance_accounts (id, user_id, org_id, account_type, balance, total_recharged, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [accountId, userId || null, orgId || null, orgId ? 'org' : 'user', amount, amount, now, now]
      );
    }

    // 记录交易
    const txId = `tx_${Date.now()}`;
    const currentBalance = db.exec(`SELECT balance FROM balance_accounts WHERE id = ?`, [accountId])[0]?.values[0]?.[0] || amount;
    db.run(
      `INSERT INTO balance_transactions (id, account_id, transaction_type, amount, balance_before, balance_after, description, created_at)
       VALUES (?, ?, 'recharge', ?, ?, ?, ?, ?)`,
      [txId, accountId, amount, currentBalance - amount, currentBalance, description || '账户充值', now]
    );

    await saveDb();
    return NextResponse.json({ success: true, message: '充值成功', data: { accountId, amount } });
  }

  if (action === 'consume') {
    // 消费（内部调用）
    if (!amount || amount <= 0) {
      return NextResponse.json({ success: false, error: '消费金额必须大于0' }, { status: 400 });
    }

    const account = db.exec(
      `SELECT * FROM balance_accounts WHERE org_id = ? OR user_id = ?`,
      [orgId || null, userId || null]
    );

    if (!account[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '账户不存在' }, { status: 404 });
    }

    const accountId = account[0].values[0][0];
    const balanceBefore = account[0].values[0][3];

    if (balanceBefore < amount) {
      return NextResponse.json({ success: false, error: '余额不足' }, { status: 400 });
    }

    const balanceAfter = balanceBefore - amount;
    const now = Math.floor(Date.now() / 1000);

    db.run(
      `UPDATE balance_accounts SET balance = ?, total_consumed = total_consumed + ?, updated_at = ? WHERE id = ?`,
      [balanceAfter, amount, now, accountId]
    );

    const txId = `tx_${Date.now()}`;
    db.run(
      `INSERT INTO balance_transactions (id, account_id, transaction_type, amount, balance_before, balance_after, description, reference_id, created_at)
       VALUES (?, ?, 'consumption', ?, ?, ?, ?, ?, ?)`,
      [txId, accountId, amount, balanceBefore, balanceAfter, description || 'Token消费', body.referenceId || null, now]
    );

    await saveDb();
    return NextResponse.json({ success: true, message: '消费成功', data: { accountId, balanceAfter } });
  }

  return NextResponse.json({ success: false, error: '未知操作' }, { status: 400 });
}
