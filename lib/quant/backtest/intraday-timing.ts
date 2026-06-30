/**
 * Quant V3 P2-7 — 日内择时分析器
 *
 * 业界现实：日频回测用收盘价买卖，但实盘执行时段差异可达 0.5-1.5%。
 * 本模块在日频信号基础上，模拟不同入场/出场时间，量化择时对收益的影响。
 *
 * 测试场景（业界常用 5 种）：
 *   A. 开盘买 + 收盘卖（最差情况：追高+没吃到尾盘拉升）
 *   B. 开盘买 + 盘中高点卖（理想情况但不可持续）
 *   C. 10:00 买 + 收盘卖（避开开盘噪声）
 *   D. 14:30 买 + 收盘卖（尾盘进场）
 *   E. 收盘买 + 收盘卖（回测默认，基准）
 *
 * 由于没有真正的分钟 K 线，用日 OHLC 近似：
 *   - 开盘买 ≈ open（含隔夜跳空）
 *   - 10:00 买 ≈ open + (high-open)*0.3（开盘后 30 分钟）
 *   - 14:30 买 ≈ close - (close-low)*0.2（收盘前 30 分钟）
 *   - 盘中高点卖 ≈ high * 0.995（不可能精确抓顶）
 *   - 收盘卖 ≈ close
 */

import type { KBar } from '../types';

// ==================== 执行时间策略 ====================

export type EntryTiming = 'open' | 'mid_morning' | 'late_afternoon' | 'close';
export type ExitTiming = 'close' | 'intraday_high' | 'mid_afternoon';

export interface TimingScenario {
  name: string;
  entry: EntryTiming;
  exit: ExitTiming;
  description: string;
}

/** 5 种测试场景 */
export const TIMING_SCENARIOS: TimingScenario[] = [
  { name: '基准(收盘买卖)', entry: 'close', exit: 'close', description: '日频回测默认，现实不可执行' },
  { name: '开盘买+收盘卖', entry: 'open', exit: 'close', description: '最差：追高开盘+吃不到尾盘' },
  { name: '盘中买+收盘卖', entry: 'mid_morning', exit: 'close', description: '避开开盘噪声（推荐）' },
  { name: '尾盘买+收盘卖', entry: 'late_afternoon', exit: 'close', description: '尾盘进场，确定性高' },
  { name: '盘中买+高点卖', entry: 'mid_morning', exit: 'intraday_high', description: '理想上限（不可持续）' },
];

// ==================== 价格估算（日 OHLC → 日内近似价） ====================

function estimateEntryPrice(bar: KBar, timing: EntryTiming): number {
  switch (timing) {
    case 'open':
      return bar.open;
    case 'mid_morning':
      return bar.open + (bar.high - bar.open) * 0.3;
    case 'late_afternoon':
      return bar.close - (bar.close - bar.low) * 0.2;
    case 'close':
      return bar.close;
  }
}

function estimateExitPrice(bar: KBar, timing: ExitTiming): number {
  switch (timing) {
    case 'close':
      return bar.close;
    case 'intraday_high':
      return bar.high * 0.995; // 不可能精确抓到最高点
    case 'mid_afternoon':
      return bar.high - (bar.high - bar.close) * 0.3; // 下午中段
  }
}

// ==================== 日内择时回测 ====================

export interface IntradayTimingResult {
  scenario: string;
  totalReturn: number;       // 累计收益 %
  annualizedReturn: number;  // 年化 %
  maxDrawdown: number;       // 最大回撤 %
  avgSlippage: number;       // 相比基准的平均滑点 bps
  totalSlippage: number;     // 累计滑点 bps
  signalCount: number;       // 执行的信号数
}

/**
 * 日内择时回测
 *
 * @param dailySignals 日频信号列表 [{date, code, direction, close}]
 * @param barsByCode Map<code, KBar[]> 每只股票的日K线（需含 open/high/low/close）
 * @param initialCapital 初始资金
 */
export function runIntradayTimingBacktest(
  dailySignals: { date: string; code: string; direction: 'long' | 'short' }[],
  barsByCode: Map<string, KBar[]>,
  initialCapital: number = 1000000,
): IntradayTimingResult[] {
  const results: IntradayTimingResult[] = [];

  for (const scenario of TIMING_SCENARIOS) {
    let cash = initialCapital;
    let equity = initialCapital;
    let peak = initialCapital;
    let maxDrawdown = 0;
    let totalSlippageBps = 0;
    let signalCount = 0;

    // 简化的持仓追踪：Map<code, {shares, cost}>
    const holdings = new Map<string, { shares: number; cost: number }>();

    for (const signal of dailySignals) {
      const bars = barsByCode.get(signal.code);
      if (!bars || bars.length === 0) continue;

      // 找到信号当天的 bar
      const bar = bars.find(b => {
        const d = new Date(b.timestamp).toISOString().slice(0, 10);
        return d === signal.date;
      });
      if (!bar) continue;

      const entryPrice = estimateEntryPrice(bar, scenario.entry);
      const exitPrice = estimateExitPrice(bar, scenario.exit);

      // 与基准（close-close）的滑点
      const baseReturn = (bar.close - bar.close) / bar.close; // 0 by definition
      const timingReturn = (exitPrice - entryPrice) / entryPrice;
      const slippageBps = (timingReturn - baseReturn) * 10000;

      totalSlippageBps += Math.abs(slippageBps) * (signal.direction === 'long' ? 1 : -1);

      if (signal.direction === 'long') {
        // 买入 + 次日卖出
        const nextIdx = bars.indexOf(bar) + 1;
        if (nextIdx >= bars.length) continue;

        const nextBar = bars[nextIdx];
        const buyPrice = entryPrice;
        const sellPrice = estimateExitPrice(nextBar, scenario.exit);

        const shares = Math.floor(cash * 0.1 / buyPrice / 100) * 100; // 10% 仓位
        if (shares < 100) continue;

        const cost = shares * buyPrice;
        const commission = cost * 0.00075;
        cash -= cost + commission;

        const revenue = shares * sellPrice;
        const sellCommission = revenue * 0.00075;
        cash += revenue - sellCommission;

        signalCount++;
      }

      equity = cash;
      peak = Math.max(peak, equity);
      maxDrawdown = Math.max(maxDrawdown, (peak - equity) / peak);
    }

    const totalReturn = (equity / initialCapital - 1) * 100;
    const tradingDays = dailySignals.length > 0 ? dailySignals.length : 252;
    const annualizedReturn = (Math.pow(1 + totalReturn / 100, 252 / tradingDays) - 1) * 100;
    const avgSlippage = signalCount > 0 ? totalSlippageBps / signalCount : 0;

    results.push({
      scenario: scenario.name,
      totalReturn: Math.round(totalReturn * 100) / 100,
      annualizedReturn: Math.round(annualizedReturn * 100) / 100,
      maxDrawdown: Math.round(maxDrawdown * 10000) / 100,
      avgSlippage: Math.round(avgSlippage),
      totalSlippage: Math.round(totalSlippageBps),
      signalCount,
    });
  }

  return results;
}

// ==================== 快速对比：最佳/最差入场时机 ====================

export interface TimingComparison {
  bestScenario: string;
  worstScenario: string;
  bestReturn: number;
  worstReturn: number;
  spread: number;       // 最佳-最差收益差 %
  recommendation: string;
}

/**
 * 快速对比：在所有场景中找出最佳和最差
 */
export function compareTimings(results: IntradayTimingResult[]): TimingComparison {
  if (results.length === 0) {
    return { bestScenario: '', worstScenario: '', bestReturn: 0, worstReturn: 0, spread: 0, recommendation: '无数据' };
  }

  const sorted = [...results].sort((a, b) => b.totalReturn - a.totalReturn);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const spread = best.totalReturn - worst.totalReturn;

  let recommendation: string;
  if (spread > 5) {
    recommendation = `⚠️ 择时差异巨大(${spread.toFixed(1)}%)！强烈建议用「${best.scenario}」`;
  } else if (spread > 2) {
    recommendation = `择时有影响(${spread.toFixed(1)}%)，建议优先「${best.scenario}」`;
  } else {
    recommendation = `择时影响不大(${spread.toFixed(1)}%)，任意入场均可`;
  }

  return {
    bestScenario: best.scenario,
    worstScenario: worst.scenario,
    bestReturn: best.totalReturn,
    worstReturn: worst.totalReturn,
    spread,
    recommendation,
  };
}