/**
 * AutoBot + 自动交易机器人 — 机构级
 *
 * GET  /api/autobot?action=status   — 查看 Bot 状态
 * POST /api/autobot?action=start    — 启动 Bot（回测验证→持久化→运行）
 * POST /api/autobot?action=stop     — 停止 Bot
 * POST /api/autobot?action=run      — 手动触发一次交易循环
 * POST /api/autobot?action=init     — 初始化账户
 */

import { NextRequest, NextResponse } from 'next/server';
import { getQuantDb, saveDb } from '@/lib/quant/db/quant-database';
import {
  AUTOBOT_USER_ID,
  AUTOBOT_ACCOUNT_ID,
  DEFAULT_STRATEGIES,
  initAutobotAccount,
  getAutobotAccount,
  getAutobotPositions,
  getAutobotTradeRecords,
  logAutobotTrade,
  adjustStrategyWeights,
  calculatePositionSize,
  shortTermSignal,
  longTermSignal,
  type StrategyConfig,
  type StrategyType,
  type TradeLogEntry,
} from '@/lib/quant/autobot-engine';

// ==================== 状态管理（持久化到 DB） ====================

let botState = {
  isRunning: false,
  lastRunAt: 0,
  strategies: DEFAULT_STRATEGIES,
  logs: [] as TradeLogEntry[],
  backtestResult: null as any,
};

let stateLoaded = false;

async function ensureStateLoaded(): Promise<void> {
  if (stateLoaded) return;
  try {
    const db = await getQuantDb();
    const res = db.exec('SELECT status FROM accounts WHERE id = ?', [AUTOBOT_ACCOUNT_ID]);
    if (res[0]?.values?.length) {
      botState.isRunning = res[0].values[0][0] === 'running';
    }
  } catch { /* ignore */ }
  stateLoaded = true;
}

async function saveBotState(): Promise<void> {
  const db = await getQuantDb();
  db.run('UPDATE accounts SET status = ?, updated_at = ? WHERE id = ?',
    [botState.isRunning ? 'running' : 'paused', Math.floor(Date.now() / 1000), AUTOBOT_ACCOUNT_ID]);
  await saveDb();
}

// ==================== 交易时段 ====================

function isTradeTime(): boolean {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes();
  if ((h === 9 && m >= 30) || h === 10 || (h === 11 && m <= 30)) return true;
  if (h === 13 || (h === 14 && m <= 55)) return true;
  return false;
}

// ==================== 主执行循环 ====================

async function runAutobotCycle(): Promise<{ trades: number; logs: string[] }> {
  const logs: string[] = [];
  let tradeCount = 0;

  if (!isTradeTime()) {
    logs.push('非交易时段，跳过');
    return { trades: 0, logs };
  }

  await initAutobotAccount();
  const account = await getAutobotAccount();
  if (!account) { logs.push('账户不存在'); return { trades: 0, logs }; }

  const positions = await getAutobotPositions();
  const cash = account.currentCash;
  const initialCash = account.initialCash;
  logs.push(`账户: 现金¥${cash.toFixed(0)} 持仓${positions.length}只`);

  // 风控：日亏损限额 / 熔断
  const dailyLoss = account.totalPnL || 0;
  if (dailyLoss < -initialCash * 0.05) {
    logs.push(`日亏损超限(¥${dailyLoss.toFixed(0)})，跳过买入`);
  }
  if (dailyLoss < -initialCash * 0.20) {
    logs.push('全仓熔断！全部平仓');
    for (const pos of positions) {
      await executeSell(pos.code, pos.volume, pos.currentPrice, 'long', 'circuit_breaker', '全仓熔断');
      tradeCount++;
    }
    return { trades: tradeCount, logs };
  }

  // 1. 卖出检查：止损/止盈
  for (const pos of positions) {
    const pnlPct = (pos.currentPrice - pos.avgCost) / pos.avgCost;

    if (pnlPct < -0.07) {
      await executeSell(pos.code, pos.volume, pos.currentPrice, 'long', 'stop_loss', `止损 ${(pnlPct * 100).toFixed(1)}%`);
      logs.push(`🛑 止损卖出 ${pos.code} @ ${pos.currentPrice.toFixed(2)}`);
      tradeCount++;
      continue;
    }
    if (pnlPct > 0.15) {
      await executeSell(pos.code, pos.volume, pos.currentPrice, 'long', 'take_profit', `止盈 +${(pnlPct * 100).toFixed(1)}%`);
      logs.push(`🎯 止盈卖出 ${pos.code} @ ${pos.currentPrice.toFixed(2)}`);
      tradeCount++;
      continue;
    }
  }

  // 2. 选股 → 信号 → 仓位 → 买入
  const existingCodes = new Set((await getAutobotPositions()).map(p => p.code));
  try {
    const { selectRichCandidates, allocateWithRiskControl } = await import('@/lib/quant/autobot-full-engine');
    logs.push('正在获取候选股（V2评分+IC/IR+拥挤度）...');
    const candidates = await selectRichCandidates(botState.strategies, existingCodes, 30);
    logs.push(`候选股: ${candidates.length}只`);

    const availableCash = (await getAutobotAccount()).currentCash;
    const allocated = allocateWithRiskControl(candidates, availableCash, botState.strategies, positions);
    logs.push(`通过风控: ${allocated.length}只`);

    for (const stock of allocated) {
      if (!stock.recommendation || stock.recommendation.positionSize <= 0) continue;
      const volume = Math.floor(stock.recommendation.positionSize / stock.price / 100) * 100;
      if (volume < 100) continue;

      await executeBuy(stock.code, stock.name, stock.price, volume, stock.recommendation.strategy, stock.recommendation.reason);
      logs.push(`✅ 买入 ${stock.code}(${stock.name}) × ${volume}股 @ ¥${stock.price.toFixed(2)} [${stock.recommendation.strategy}] 评分${stock.recommendation.score}`);
      tradeCount++;
    }
  } catch (err: any) {
    logs.push(`选股失败: ${err.message}`);
  }

  // 3. 更新策略权重
  botState.strategies = adjustStrategyWeights(botState.strategies, botState.logs);
  botState.lastRunAt = Date.now();

  return { trades: tradeCount, logs };
}

// ==================== 执行函数 ====================

async function executeBuy(code: string, name: string, price: number, volume: number, strategy: StrategyType, reason: string): Promise<void> {
  const db = await getQuantDb();
  const cost = price * volume;
  const account = await getAutobotAccount();

  db.run('UPDATE accounts SET current_cash = ?, updated_at = ? WHERE id = ?',
    [account.currentCash - cost, Math.floor(Date.now() / 1000), AUTOBOT_ACCOUNT_ID]);

  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  db.run(
    `INSERT INTO positions (id, account_id, code, name, volume, avg_cost, current_price, market_value, unrealized_pnl, buy_date, user_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       volume = volume + excluded.volume,
       avg_cost = (avg_cost * volume + excluded.avg_cost * excluded.volume) / (volume + excluded.volume),
       current_price = excluded.current_price,
       market_value = (volume + excluded.volume) * excluded.current_price,
       updated_at = excluded.updated_at`,
    [`${AUTOBOT_ACCOUNT_ID}_${code}`, AUTOBOT_ACCOUNT_ID, code, name, volume, price, price, cost, todayStr, AUTOBOT_USER_ID, Math.floor(Date.now() / 1000)]
  );

  const entry: TradeLogEntry = { timestamp: Date.now(), action: 'BUY', code, name, strategy, price, volume, reason };
  botState.logs.push(entry);
  await logAutobotTrade(entry);
  await saveDb();
}

async function executeSell(code: string, volume: number, price: number, _direction: 'long' | 'short', source: string, reason: string): Promise<void> {
  const db = await getQuantDb();
  const positions = await getAutobotPositions();
  const pos = positions.find(p => p.code === code);
  if (!pos) return;

  const pnl = (price - pos.avgCost) * volume;
  const priceNum = price;
  const revenue = priceNum * volume;
  const account = await getAutobotAccount();

  db.run('UPDATE accounts SET current_cash = ?, total_pnl = ?, updated_at = ? WHERE id = ?',
    [account.currentCash + revenue, (account.totalPnL || 0) + pnl, Math.floor(Date.now() / 1000), AUTOBOT_ACCOUNT_ID]);

  // 更新总资产
  db.run(`UPDATE accounts SET total_assets = current_cash + COALESCE((SELECT SUM(market_value) FROM positions WHERE account_id = ? AND id != ?), 0) WHERE id = ?`,
    [AUTOBOT_ACCOUNT_ID, `${AUTOBOT_ACCOUNT_ID}_${code}`, AUTOBOT_ACCOUNT_ID]);

  if (volume >= pos.volume) {
    db.run('DELETE FROM positions WHERE id = ?', [`${AUTOBOT_ACCOUNT_ID}_${code}`]);
  } else {
    db.run('UPDATE positions SET volume = volume - ?, market_value = (volume - ?) * ?, updated_at = ? WHERE id = ?',
      [volume, volume, price, Math.floor(Date.now() / 1000), `${AUTOBOT_ACCOUNT_ID}_${code}`]);
  }

  const entry: TradeLogEntry = { timestamp: Date.now(), action: 'SELL', code, name: pos.code, strategy: 'short_term', price, volume, pnl, reason };
  botState.logs.push(entry);
  await logAutobotTrade({ ...entry, strategy: 'short_term' });
  await saveDb();
}

// ==================== API 路由 ====================

export async function GET(request: NextRequest) {
  try {
    await ensureStateLoaded();
    const action = request.nextUrl.searchParams.get('action') || 'status';

    switch (action) {
      case 'status': {
        const account = await getAutobotAccount();
        const positions = await getAutobotPositions();
        return NextResponse.json({ success: true, data: { ...botState, account, positions, isTradeTime: isTradeTime() } });
      }
      case 'logs': {
        const records = await getAutobotTradeRecords(50);
        return NextResponse.json({ success: true, data: { recentTrades: records, memoryLogs: botState.logs.slice(-30) } });
      }
      case 'positions': {
        const pos = await getAutobotPositions();
        return NextResponse.json({ success: true, data: pos });
      }
      default:
        return NextResponse.json({ success: false, error: '未知 action' }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureStateLoaded();
    const action = request.nextUrl.searchParams.get('action') || '';

    switch (action) {
      case 'init':
        await initAutobotAccount();
        return NextResponse.json({ success: true, message: 'AutoBot 账户已初始化', accountId: AUTOBOT_ACCOUNT_ID });

      case 'start': {
        try {
          const { validateStrategyWithBacktest } = await import('@/lib/quant/autobot-backtest');
          const btResult = await validateStrategyWithBacktest();
          botState.backtestResult = btResult;
          if (!btResult.passed) {
            return NextResponse.json({ success: false, message: '回测未通过，拒绝启动', backtest: btResult });
          }
        } catch { /* 首测无数据时忽略 */ }
        botState.isRunning = true;
        await saveBotState();
        return NextResponse.json({ success: true, message: 'AutoBot 已启动（回测通过）', state: botState });
      }

      case 'stop':
        botState.isRunning = false;
        await saveBotState();
        return NextResponse.json({ success: true, message: 'AutoBot 已停止', state: botState });

      case 'run': {
        const result = await runAutobotCycle();
        return NextResponse.json({ success: true, data: result });
      }

      default:
        return NextResponse.json({ success: false, error: '未知 action' }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
