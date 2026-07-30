/**
 * 盈利日历 API — 每日盈亏热力图 + 交易明细
 *
 * GET /api/profit-calendar?year=2026&month=7&userId=xxx
 *
 * 返回:
 * - days: [{ date, realizedPnl, unrealizedPnl, totalPnl, trades: [], positions: [] }]
 * - summary: { totalRealized, totalUnrealized, totalPnl, winDays, lossDays, bestDay, worstDay }
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { getQuantDb } from '@/lib/quant/db/quant-database';
import { UserDataStore } from '@/lib/quant/store/user-data-store';

export async function GET(request: NextRequest) {
  try {
    const { userId: callerId, invited } = await getServerUserId();
    const queryUserId = request.nextUrl.searchParams.get('userId') || undefined;
    
    // 权限检查：只能查自己的数据
    if (queryUserId && queryUserId !== callerId && !invited) {
      // 受邀用户（管理员）可以查任何人
      if (!(await getServerUserId()).invited) {
        return NextResponse.json({ success: false, error: '无权查看其他用户数据' }, { status: 403 });
      }
    }

    const userId = queryUserId || callerId;
    await UserDataStore.ensureUser(userId, (await getServerUserId(userId)).invited ? 'invite' : 'guest');

    const year = parseInt(request.nextUrl.searchParams.get('year') || new Date().getFullYear().toString());
    const month = parseInt(request.nextUrl.searchParams.get('month') || (new Date().getMonth() + 1).toString());

    const db = await getQuantDb();

    // 获取该用户的 accountId
    const accRes = db.exec('SELECT id FROM accounts WHERE user_id = ? LIMIT 1', [userId]);
    if (!accRes[0]?.values?.length) {
      return NextResponse.json({
        success: true,
        data: { days: [], summary: emptySummary(), year, month, userId }
      });
    }
    const accountId = accRes[0].values[0][0] as string;

    // ===== 1. 已实现盈亏（成交记录）=====
    // 从 trade_records 按日期聚合
    const tradesRes = db.exec(
      `SELECT 
        DATE(timestamp, 'unixepoch', 'localtime') as trade_date,
        SUM(pnl) as daily_pnl,
        COUNT(*) as trade_count,
        SUM(CASE WHEN pnl > 0 THEN 1 ELSE 0 END) as win_count,
        SUM(CASE WHEN pnl < 0 THEN 1 ELSE 0 END) as loss_count,
        GROUP_CONCAT(code || '|' || pnl || '|' || volume || '|' || price, ';;') as details
       FROM trade_records 
       WHERE account_id = ? 
         AND strftime('%Y-%m', timestamp, 'unixepoch', 'localtime') = ?
       GROUP BY DATE(timestamp, 'unixepoch', 'localtime')
       ORDER BY trade_date`,
      [accountId, `${year}-${month.toString().padStart(2, '0')}`]
    );

    const realizedMap = new Map<string, any>();
    if (tradesRes[0]?.values) {
      for (const row of tradesRes[0].values) {
        const date = row[0] as string;
        const details = (row[5] as string || '').split(';;').filter(Boolean).map((d: string) => {
          const parts = d.split('|');
          return { code: parts[0], pnl: parseFloat(parts[1]) || 0, volume: parseInt(parts[2]) || 0, price: parseFloat(parts[3]) || 0 };
        });
        realizedMap.set(date, {
          pnl: row[1] as number || 0,
          count: row[2] as number || 0,
          winCount: row[3] as number || 0,
          lossCount: row[4] as number || 0,
          details,
        });
      }
    }

    // ===== 2. 当前持仓（未实现盈亏）=====
    const posRes = db.exec(
      `SELECT code, name, volume, avg_cost, current_price, unrealized_pnl 
       FROM positions WHERE account_id = ? AND volume > 0`,
      [accountId]
    );
    const positions = posRes[0]?.values?.map((p: any) => ({
      code: p[0], name: p[1], volume: p[2],
      avgCost: p[3], currentPrice: p[4], unrealizedPnl: p[5],
    })) || [];
    const totalUnrealizedPnl = positions.reduce((sum: number, p: any) => sum + (p.unrealizedPnl || 0), 0);

    // ===== 3. 组装日历数据 =====
    const daysInMonth = new Date(year, month, 0).getDate();
    const today = new Date();
    const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

    const days = [];
    let totalRealized = 0;
    let winDays = 0;
    let lossDays = 0;
    let bestDay = { date: '', pnl: 0 };
    let worstDay = { date: '', pnl: 0 };

    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${month.toString().padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayOfWeek = new Date(year, month - 1, d).getDay();
      
      // 跳过未来日期
      if (dateStr > todayStr) continue;
      // 跳过周末（A股不开市）
      if (dayOfWeek === 0 || dayOfWeek === 6) continue;

      const realized = realizedMap.get(dateStr);
      const realizedPnl = realized?.pnl || 0;
      
      // 只有今天显示未实现盈亏
      const showUnrealized = dateStr === todayStr;
      const dayUnrealized = showUnrealized ? totalUnrealizedPnl : 0;
      const totalPnl = realizedPnl + dayUnrealized;

      totalRealized += realizedPnl;
      if (realizedPnl > 0) winDays++;
      if (realizedPnl < 0) lossDays++;
      if (realizedPnl > bestDay.pnl) bestDay = { date: dateStr, pnl: realizedPnl };
      if (realizedPnl < worstDay.pnl) worstDay = { date: dateStr, pnl: realizedPnl };

      if (realized || showUnrealized) {
        days.push({
          date: dateStr,
          dayOfWeek,
          realizedPnl: realizedPnl || 0,
          unrealizedPnl: dayUnrealized,
          totalPnl,
          tradeCount: realized?.count || 0,
          winCount: realized?.winCount || 0,
          lossCount: realized?.lossCount || 0,
          trades: realized?.details || [],
          isToday: dateStr === todayStr,
          hasTrades: !!realized,
        });
      }
    }

    return NextResponse.json({
      success: true,
      data: {
        year,
        month,
        userId,
        days,
        positions,
        summary: {
          totalRealized: Math.round(totalRealized * 100) / 100,
          totalUnrealized: Math.round(totalUnrealizedPnl * 100) / 100,
          totalPnl: Math.round((totalRealized + totalUnrealizedPnl) * 100) / 100,
          winDays,
          lossDays,
          neutralDays: days.filter(d => d.realizedPnl === 0 && d.hasTrades).length,
          bestDay,
          worstDay,
          tradingDays: realizedMap.size,
          totalTrades: Array.from(realizedMap.values()).reduce((s, r) => s + r.count, 0),
          positionsCount: positions.length,
        }
      }
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

function emptySummary() {
  return {
    totalRealized: 0, totalUnrealized: 0, totalPnl: 0,
    winDays: 0, lossDays: 0, neutralDays: 0,
    bestDay: { date: '', pnl: 0 }, worstDay: { date: '', pnl: 0 },
    tradingDays: 0, totalTrades: 0, positionsCount: 0,
  };
}
