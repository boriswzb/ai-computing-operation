/**
 * 单个用户数据查询/更新 API
 * GET    /api/users/[userId] — 获取指定用户的完整数据概览
 * PATCH  /api/users/[userId] — 更新用户配置（初始资金等）
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { getQuantDb } from '@/lib/quant/db/quant-database';
import { engineManager } from '@/lib/quant/simulator/engine-manager';

export async function GET(
  request: NextRequest,
  { params }: { params: { userId: string } }
) {
  try {
    const { userId: callerId, invited } = await getServerUserId();
    const targetUserId = params.userId;

    // 权限检查
    if (callerId !== targetUserId && !invited) {
      return NextResponse.json({ success: false, error: '无权查看其他用户数据' }, { status: 403 });
    }

    const db = await getQuantDb();

    // 账户信息
    const accRes = db.exec(
      `SELECT id, name, initial_cash, current_cash, total_assets, total_pnl, status, auto_pilot, updated_at
       FROM accounts WHERE user_id = ? LIMIT 1`,
      [targetUserId]
    );

    if (!accRes[0]?.values?.length) {
      return NextResponse.json({ success: false, error: '用户不存在' }, { status: 404 });
    }

    const acc = accRes[0].values[0];
    const accountId = acc[0] as string;

    // 持仓
    const posRes = db.exec(
      `SELECT code, name, volume, avg_cost, current_price, market_value, unrealized_pnl, buy_date
       FROM positions WHERE account_id = ? AND volume > 0`,
      [accountId]
    );
    const positions = posRes[0]?.values?.map((p: any) => ({
      code: p[0], name: p[1], volume: p[2], avgCost: p[3],
      currentPrice: p[4], marketValue: p[5], unrealizedPnL: p[6], buyDate: p[7],
    })) || [];

    // 最近订单
    const ordersRes = db.exec(
      `SELECT code, direction, type, price, volume, filled_volume, status, timestamp
       FROM orders WHERE account_id = ? ORDER BY timestamp DESC LIMIT 20`,
      [accountId]
    );
    const orders = ordersRes[0]?.values?.map((o: any) => ({
      code: o[0], direction: o[1], type: o[2], price: o[3],
      volume: o[4], filledVolume: o[5], status: o[6], timestamp: o[7],
    })) || [];

    // 盯盘列表
    const wlRes = db.exec(`SELECT name, codes FROM watchlists WHERE user_id = ?`, [targetUserId]);
    const watchlists = wlRes[0]?.values?.map((w: any) => ({
      name: w[0], codes: w[1] ? JSON.parse(w[1]) : [],
    })) || [];

    // 引擎状态
    const engine = engineManager.getExisting(targetUserId);

    return NextResponse.json({
      success: true,
      data: {
        userId: targetUserId,
        account: {
          id: acc[0], name: acc[1], initialCash: acc[2], currentCash: acc[3],
          totalAssets: acc[4], totalPnL: acc[5], status: acc[6],
          autoPilot: acc[7] === 1, updatedAt: acc[8],
        },
        positions,
        orders,
        watchlists,
        engine: engine ? {
          isRunning: engine.isActive(),
          isAutoPilot: engine.isAutoPilotActive(),
          tradingCodes: engine.getTradingCodes(),
          strategiesCount: engine.getStrategiesCount(),
        } : null,
      }
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: { userId: string } }
) {
  try {
    const { userId: callerId, invited } = await getServerUserId();
    if (!invited) {
      return NextResponse.json({ success: false, error: '需要管理员权限' }, { status: 403 });
    }

    const targetUserId = params.userId;
    const body = await request.json();
    const db = await getQuantDb();

    // 更新账户字段
    const updates: string[] = [];
    const values: any[] = [];

    if (body.name !== undefined) { updates.push('name = ?'); values.push(body.name); }
    if (body.status !== undefined) { updates.push('status = ?'); values.push(body.status); }
    if (body.autoPilot !== undefined) { updates.push('auto_pilot = ?'); values.push(body.autoPilot ? 1 : 0); }

    if (updates.length > 0) {
      updates.push('updated_at = ?');
      values.push(Math.floor(Date.now() / 1000));
      values.push(targetUserId);
      db.run(`UPDATE accounts SET ${updates.join(', ')} WHERE user_id = ?`, values);
      const { saveDb } = await import('@/lib/quant/db/quant-database');
      await saveDb();
    }

    return NextResponse.json({ success: true, message: '用户配置已更新' });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
