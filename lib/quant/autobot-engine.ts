/**
 * AutoBot — 自动量化交易机器人
 *
 * 独立账户、独立策略、独立风控
 * - 初始资金 50 万
 * - 短线：均值回归（布林带 + RSI），持仓 3-10 天
 * - 长线：多因子动量（20日），持仓 10-30 天
 * - 仓位管理：Kelly 公式 + 单股上限 20%
 * - 基于盈亏动态调整策略权重
 */

import { getQuantDb, saveDb } from '@/lib/quant/db/quant-database';

export const AUTOBOT_USER_ID = 'autobot';
export const AUTOBOT_ACCOUNT_ID = 'srv_autobot';
export const AUTOBOT_INITIAL_CASH = 500000;

// ==================== 策略定义 ====================

export type StrategyType = 'short_term' | 'long_term';

export interface StrategyConfig {
  type: StrategyType;
  name: string;
  weight: number;        // 策略权重（根据盈亏动态调整）
  maxPositions: number;  // 最大持仓数
  holdDays: [number, number]; // [最短, 最长] 持有天数
  stopLoss: number;      // 止损比例 (0.07 = 7%)
  takeProfit: number;    // 止盈比例 (0.15 = 15%)
  positionSize: number;  // 单笔仓位比例 (0.2 = 20%)
}

export const DEFAULT_STRATEGIES: StrategyConfig[] = [
  {
    type: 'short_term',
    name: '均线回归',
    weight: 0.4,
    maxPositions: 5,
    holdDays: [3, 10],
    stopLoss: 0.05,
    takeProfit: 0.10,
    positionSize: 0.15,
  },
  {
    type: 'long_term',
    name: '多因子动量',
    weight: 0.6,
    maxPositions: 5,
    holdDays: [10, 30],
    stopLoss: 0.08,
    takeProfit: 0.20,
    positionSize: 0.20,
  },
];

// ==================== 操作日志 ====================

export interface TradeLogEntry {
  timestamp: number;
  action: 'BUY' | 'SELL' | 'HOLD' | 'SKIP';
  code: string;
  name: string;
  strategy: StrategyType;
  price: number;
  volume: number;
  pnl?: number;
  reason: string;
}

// ==================== Bot 状态 ====================

export interface BotState {
  isRunning: boolean;
  lastRunAt: number;
  totalTrades: number;
  winCount: number;
  lossCount: number;
  strategies: StrategyConfig[];
  logs: TradeLogEntry[];
}

// ==================== 核心函数 ====================

/** 初始化 AutoBot 账户 */
export async function initAutobotAccount(): Promise<void> {
  const db = await getQuantDb();

  // 确保用户存在
  db.run(
    'INSERT OR IGNORE INTO users (user_id, source) VALUES (?, ?)',
    [AUTOBOT_USER_ID, 'invite']
  );

  // 确保账户存在
  const existing = db.exec('SELECT id FROM accounts WHERE id = ?', [AUTOBOT_ACCOUNT_ID]);
  if (!existing[0]?.values?.length) {
    const ts = Math.floor(Date.now() / 1000);
    db.run(
      `INSERT INTO accounts (id, user_id, name, initial_cash, current_cash, total_assets, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'paused', ?, ?)`,
      [AUTOBOT_ACCOUNT_ID, AUTOBOT_USER_ID, '自动交易机器人', AUTOBOT_INITIAL_CASH, AUTOBOT_INITIAL_CASH, AUTOBOT_INITIAL_CASH, ts, ts]
    );
    await saveDb();
  }
}

/** 获取 AutoBot 账户数据 */
export async function getAutobotAccount(): Promise<any> {
  const db = await getQuantDb();
  const res = db.exec(
    `SELECT id, user_id, name, initial_cash, current_cash, total_assets, total_pnl, status, updated_at
     FROM accounts WHERE id = ? LIMIT 1`,
    [AUTOBOT_ACCOUNT_ID]
  );
  if (!res[0]?.values?.length) return null;
  const row = res[0].values[0];
  return {
    id: row[0], userId: row[1], name: row[2],
    initialCash: row[3], currentCash: row[4], totalAssets: row[5],
    totalPnL: row[6], status: row[7], updatedAt: row[8],
  };
}

/** 获取当前持仓 */
export async function getAutobotPositions(): Promise<any[]> {
  const db = await getQuantDb();
  const res = db.exec(
    `SELECT code, volume, avg_cost, current_price, market_value, unrealized_pnl, buy_date
     FROM positions WHERE account_id = ? AND volume > 0`,
    [AUTOBOT_ACCOUNT_ID]
  );
  if (!res[0]?.values) return [];
  return res[0].values.map((v: any) => ({
    code: v[0], volume: v[1], avgCost: v[2], currentPrice: v[3],
    marketValue: v[4], unrealizedPnL: v[5], buyDate: v[6],
  }));
}

/** 获取交易记录 */
export async function getAutobotTradeRecords(limit = 50): Promise<any[]> {
  const db = await getQuantDb();
  const res = db.exec(
    `SELECT code, name, direction, price, volume, pnl, strategy_id, timestamp
     FROM trade_records WHERE account_id = ? ORDER BY timestamp DESC LIMIT ?`,
    [AUTOBOT_ACCOUNT_ID, limit]
  );
  if (!res[0]?.values) return [];
  return res[0].values.map((v: any) => ({
    code: v[0], name: v[1], direction: v[2], price: v[3],
    volume: v[4], pnl: v[5], strategyName: v[6] || '', timestamp: v[7],
  }));
}

/** 记录操作日志 */
export async function logAutobotTrade(entry: TradeLogEntry): Promise<void> {
  const db = await getQuantDb();
  const ts = Math.floor(Date.now() / 1000);
  db.run(
    `INSERT INTO trade_records (id, account_id, timestamp, code, name, direction, price, volume, pnl, strategy_id, user_id, commission)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      `${AUTOBOT_USER_ID}_${entry.code}_${ts}`,
      AUTOBOT_ACCOUNT_ID,
      ts,
      entry.code,
      entry.name,
      entry.action === 'BUY' ? 'long' : 'short',
      entry.price,
      entry.volume,
      entry.pnl || 0,
      entry.strategy,
      AUTOBOT_USER_ID,
      0,
    ]
  );
  await saveDb();
}

/** 更新策略权重（基于盈亏） */
export function adjustStrategyWeights(
  strategies: StrategyConfig[],
  logs: TradeLogEntry[]
): StrategyConfig[] {
  const result = [...strategies];

  for (let i = 0; i < result.length; i++) {
    const strat = result[i];
    const stratLogs = logs.filter(l => l.strategy === strat.type && l.pnl !== undefined);
    const recentLogs = stratLogs.slice(-20); // 最近20笔

    if (recentLogs.length < 3) continue; // 不足3笔不调

    const winRate = recentLogs.filter(l => (l.pnl || 0) > 0).length / recentLogs.length;
    const avgPnl = recentLogs.reduce((s, l) => s + (l.pnl || 0), 0) / recentLogs.length;

    // 胜率 > 60% 且平均盈利 > 0 → 加权重
    if (winRate > 0.6 && avgPnl > 0) {
      result[i] = { ...strat, weight: Math.min(0.8, strat.weight + 0.05) };
    }
    // 胜率 < 40% 或平均亏损 → 减权重
    else if (winRate < 0.4 || avgPnl < -500) {
      result[i] = { ...strat, weight: Math.max(0.1, strat.weight - 0.05) };
    }
  }

  // 重新归一化权重
  const totalWeight = result.reduce((s, r) => s + r.weight, 0);
  if (totalWeight > 0) {
    for (let i = 0; i < result.length; i++) {
      result[i] = { ...result[i], weight: result[i].weight / totalWeight };
    }
  }

  return result;
}

/** 计算仓位大小（基于 Kelly + 策略权重） */
export function calculatePositionSize(
  cash: number,
  strategy: StrategyConfig,
  winRate: number,
  avgWin: number,
  avgLoss: number
): number {
  // Kelly 公式：f = (p × b - q) / b, 其中 b = avgWin/avgLoss
  const b = avgLoss > 0 ? avgWin / avgLoss : 1.5;
  const p = winRate;
  const q = 1 - p;
  const kelly = (p * b - q) / b;

  // 半 Kelly 保守
  const halfKelly = Math.max(0, kelly * 0.5);

  // 仓位 = 现金 × 策略权重 × 半 Kelly，不超过单股上限
  const maxPosition = cash * strategy.positionSize;
  const kellyPosition = cash * strategy.weight * halfKelly;

  return Math.min(maxPosition, kellyPosition);
}

/** 短线策略信号：布林带+RSI 均值回归 */
export function shortTermSignal(
  prices: number[], // 最近 20 日收盘价
  volumes: number[]  // 最近 20 日成交量
): { signal: 'BUY' | 'SELL' | 'HOLD'; strength: number; reason: string } {
  if (prices.length < 20) return { signal: 'HOLD', strength: 0, reason: '数据不足' };

  const close = prices[prices.length - 1];
  const slice20 = prices.slice(-20);

  // 布林带（20日，2倍标准差）
  const mean = slice20.reduce((s, v) => s + v, 0) / 20;
  const std = Math.sqrt(slice20.reduce((s, v) => s + (v - mean) ** 2, 0) / 20);
  const lowerBand = mean - 2 * std;
  const upperBand = mean + 2 * std;

  // RSI（14日）
  const changes = [];
  for (let i = prices.length - 14; i < prices.length; i++) {
    changes.push(prices[i] - prices[i - 1]);
  }
  const gains = changes.filter(c => c > 0);
  const losses = changes.filter(c => c < 0).map(c => Math.abs(c));
  const avgGain = gains.length > 0 ? gains.reduce((s, v) => s + v, 0) / 14 : 0;
  const avgLoss = losses.length > 0 ? losses.reduce((s, v) => s + v, 0) / 14 : 0;
  const rs = avgLoss > 0 ? avgGain / avgLoss : avgGain > 0 ? 100 : 1;
  const rsi = 100 - (100 / (1 + rs));

  // 买入信号：价格触及下轨 + RSI < 35
  if (close <= lowerBand && rsi < 35) {
    const strength = Math.min(1, (lowerBand - close) / std * 0.5 + (35 - rsi) / 35 * 0.5);
    return { signal: 'BUY', strength, reason: `布林下轨+RSI超卖(${rsi.toFixed(0)})` };
  }

  // 卖出信号：价格触及上轨 + RSI > 65
  if (close >= upperBand && rsi > 65) {
    const strength = Math.min(1, (close - upperBand) / std * 0.5 + (rsi - 65) / 35 * 0.5);
    return { signal: 'SELL', strength, reason: `布林上轨+RSI超买(${rsi.toFixed(0)})` };
  }

  return { signal: 'HOLD', strength: 0, reason: '无信号' };
}

/** 长线策略信号：20日动量 + 成交量确认 */
export function longTermSignal(
  prices: number[], // 最近 30 日
  volumes: number[]
): { signal: 'BUY' | 'SELL' | 'HOLD'; strength: number; reason: string } {
  if (prices.length < 30) return { signal: 'HOLD', strength: 0, reason: '数据不足' };

  const close = prices[prices.length - 1];

  // 20日动量
  const momentum20 = (close - prices[prices.length - 20]) / prices[prices.length - 20];

  // 10日 vs 30日均价（金叉）
  const ma10 = prices.slice(-10).reduce((s, v) => s + v, 0) / 10;
  const ma30 = prices.slice(-30).reduce((s, v) => s + v, 0) / 30;

  // 量能放大
  const vol5 = volumes.slice(-5).reduce((s, v) => s + v, 0) / 5;
  const vol20 = volumes.slice(-20).reduce((s, v) => s + v, 0) / 20;
  const volExpand = vol20 > 0 ? vol5 / vol20 : 1;

  // 买入信号：动量 > 5% + 量能放大 + MA10 > MA30
  if (momentum20 > 0.05 && volExpand > 1.3 && ma10 > ma30) {
    const strength = Math.min(1, momentum20 * 5 + (volExpand - 1) * 0.3 + (ma10 - ma30) / ma30 * 10);
    return { signal: 'BUY', strength, reason: `20日动量${(momentum20 * 100).toFixed(1)}%+量能放大${volExpand.toFixed(1)}x` };
  }

  // 卖出信号：动量反转 -3% 或 MA10 < MA30 + 缩量
  if (momentum20 < -0.03 || (ma10 < ma30 * 0.98 && volExpand < 0.7)) {
    const strength = Math.min(1, Math.abs(momentum20) * 10);
    return { signal: 'SELL', strength, reason: `动量反转${(momentum20 * 100).toFixed(1)}%` };
  }

  return { signal: 'HOLD', strength: 0, reason: '无信号' };
}
