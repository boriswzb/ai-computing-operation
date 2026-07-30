/**
 * Quant V3 — 多时间框架分析 (P1-4)
 *
 * 1. 周线趋势滤波：将日K聚合为周K，计算周均线趋势方向
 *    - 用途：只有周线向上时才做日线多头信号（减少逆势交易）
 * 2. 日内动量：利用日K线OHLC关系估算日内动量方向
 *    - 用途：判断日内是强势收盘还是弱势收盘
 */

import type { KBar } from '@/lib/quant/types';

// ==================== 周线聚合 ====================

export interface WeeklyKBar {
  /** 周结束日期时间戳 */
  timestamp: number;
  /** 周内第一天的open */
  open: number;
  /** 周内最高high */
  high: number;
  /** 周内最低low */
  low: number;
  /** 周内最后一天的close */
  close: number;
  /** 周成交量合计 */
  volume: number;
  /** 周成交额合计 */
  amount: number;
}

/**
 * 将日K线聚合为周K线
 * 假设输入的dailyBars已按日期升序排列
 */
export function aggregateDailyToWeekly(dailyBars: KBar[]): WeeklyKBar[] {
  if (dailyBars.length === 0) return [];

  const weeks: Map<string, KBar[]> = new Map();

  for (const bar of dailyBars) {
    const date = new Date(bar.timestamp);
    // 获取本周一的日期字符串 (YYYY-Www)
    const monday = new Date(date);
    const day = date.getDay(); // 0=周日
    const diff = day === 0 ? -6 : 1 - day;
    monday.setDate(date.getDate() + diff);
    const weekKey = `${monday.getFullYear()}-W${String(getWeekNumber(monday)).padStart(2, '0')}`;

    let bars = weeks.get(weekKey);
    if (!bars) {
      bars = [];
      weeks.set(weekKey, bars);
    }
    bars.push(bar);
  }

  const weeklyBars: WeeklyKBar[] = [];
  weeks.forEach((bars) => {
    if (bars.length === 0) return;
    // 确保按时间升序排列
    bars.sort((a, b) => a.timestamp - b.timestamp);
    weeklyBars.push({
      timestamp: bars[bars.length - 1].timestamp,
      open: bars[0].open,
      high: Math.max(...bars.map(b => b.high)),
      low: Math.min(...bars.map(b => b.low)),
      close: bars[bars.length - 1].close,
      volume: bars.reduce((s, b) => s + b.volume, 0),
      amount: bars.reduce((s, b) => s + b.amount, 0),
    });
  });

  return weeklyBars.sort((a, b) => a.timestamp - b.timestamp);
}

function getWeekNumber(date: Date): number {
  const firstDayOfYear = new Date(date.getFullYear(), 0, 1);
  const pastDaysOfYear = (date.getTime() - firstDayOfYear.getTime()) / 86400000;
  return Math.ceil((pastDaysOfYear + firstDayOfYear.getDay() + 1) / 7);
}

// ==================== 周线趋势 ====================

export type TrendDirection = 'uptrend' | 'downtrend' | 'neutral';

export interface WeeklyTrendResult {
  /** 趋势方向 */
  direction: TrendDirection;
  /** 当前周收盘价 */
  currentClose: number;
  /** N周均价 */
  maValue: number;
  /** 距离均线的偏离度 */
  deviation: number;
  /** 持续趋势周数 */
  trendWeeks: number;
  /** 周线数据量 */
  weeklyBarCount: number;
}

/**
 * 计算周线趋势
 * @param weeklyBars 周K线序列（升序）
 * @param maPeriod 均线周期（默认 5 周）
 * @param trendConfirmWeeks 确认趋势所需的最少同向周数（默认 2）
 */
export function computeWeeklyTrend(
  weeklyBars: WeeklyKBar[],
  maPeriod: number = 5,
  trendConfirmWeeks: number = 2
): WeeklyTrendResult {
  if (weeklyBars.length < maPeriod) {
    return {
      direction: 'neutral',
      currentClose: weeklyBars.length > 0 ? weeklyBars[weeklyBars.length - 1].close : 0,
      maValue: 0,
      deviation: 0,
      trendWeeks: 0,
      weeklyBarCount: weeklyBars.length,
    };
  }

  const recent = weeklyBars.slice(-maPeriod);
  const maValue = recent.reduce((s, b) => s + b.close, 0) / recent.length;
  const currentClose = weeklyBars[weeklyBars.length - 1].close;
  const deviation = (currentClose - maValue) / maValue;

  // 判断方向
  let direction: TrendDirection = 'neutral';
  if (deviation > 0.02) direction = 'uptrend';
  else if (deviation < -0.02) direction = 'downtrend';

  // 计算持续趋势周数
  let trendWeeks = 0;
  for (let i = weeklyBars.length - 1; i >= maPeriod - 1; i--) {
    const slice = weeklyBars.slice(i - maPeriod + 1, i + 1);
    const sliceMa = slice.reduce((s, b) => s + b.close, 0) / slice.length;
    const sliceClose = weeklyBars[i].close;
    const sliceDir: TrendDirection = sliceClose > sliceMa * 1.02 ? 'uptrend'
      : sliceClose < sliceMa * 0.98 ? 'downtrend' : 'neutral';
    if (sliceDir === direction && direction !== 'neutral') {
      trendWeeks++;
    } else {
      break;
    }
  }

  return { direction, currentClose, maValue, deviation, trendWeeks, weeklyBarCount: weeklyBars.length };
}

// ==================== 日内动量估算 ====================

export type IntradayMomentum = 'strong_bull' | 'bull' | 'neutral' | 'bear' | 'strong_bear';

export interface IntradayMomentumResult {
  /** 动量方向 */
  momentum: IntradayMomentum;
  /** 动量得分 -1 到 1 */
  score: number;
  /** 收盘价位置 (0=最低价收盘, 1=最高价收盘) */
  closePosition: number;
  /**
   * 日内振幅（相对昨日收盘）
   * (high-low) / prevClose
   */
  amplitude: number;
  /** gap (开盘跳空) */
  gap: number;
}

/**
 * 估算日内动量（基于日K线）
 * 利用OHLC关系推断日内买卖力量
 *
 * @param bar 今日K线
 * @param prevClose 昨日收盘价
 */
export function estimateIntradayMomentum(bar: KBar, prevClose: number): IntradayMomentumResult {
  const range = bar.high - bar.low;
  const closePosition = range > 0 ? (bar.close - bar.low) / range : 0.5;
  const amplitude = prevClose > 0 ? range / prevClose : 0;
  const gap = prevClose > 0 ? (bar.open - prevClose) / prevClose : 0;

  // 动量得分：综合收盘价位置 + gap + 涨跌
  const changePct = prevClose > 0 ? (bar.close - prevClose) / prevClose : 0;

  // 得分 = 收盘位置权重 + 方向权重 + gap权重
  let score = (closePosition - 0.5) * 0.4;  // -0.2 到 0.2
  score += Math.max(-0.3, Math.min(0.3, changePct * 3));  // 涨跌贡献
  score += Math.max(-0.2, Math.min(0.2, gap * 5));  // 跳空贡献

  // 分类
  let momentum: IntradayMomentum = 'neutral';
  if (score > 0.3) momentum = 'strong_bull';
  else if (score > 0.05) momentum = 'bull';
  else if (score > -0.05) momentum = 'neutral';
  else if (score > -0.3) momentum = 'bear';
  else momentum = 'strong_bear';

  return { momentum, score, closePosition, amplitude, gap };
}

// ==================== 信号过滤 ====================

export interface TimeframeFilterConfig {
  /** 周线趋势滤波启用 */
  enableWeeklyFilter: boolean;
  /** 逆势交易允许（false = 只在顺周线趋势时开仓） */
  allowCounterTrend: boolean;
  /** 日内动量最低要求 */
  minIntradayMomentum: IntradayMomentum;
}

export const DEFAULT_TIMEFRAME_FILTER_CONFIG: TimeframeFilterConfig = {
  enableWeeklyFilter: true,
  allowCounterTrend: false,
  minIntradayMomentum: 'neutral',
};

const MOMENTUM_RANK: Record<IntradayMomentum, number> = {
  strong_bear: -2,
  bear: -1,
  neutral: 0,
  bull: 1,
  strong_bull: 2,
};

/**
 * 多时间框架信号过滤
 *
 * @param signalDirection 原始信号方向 ('long' | 'short')
 * @param weeklyTrend 周线趋势
 * @param intradayMomentumResult 日内动量
 * @param config 过滤配置
 * @returns true = 允许该信号
 */
export function filterSignalByTimeframe(
  signalDirection: 'long' | 'short' | 'neutral',
  weeklyTrend: TrendDirection,
  intradayMomentumResult: IntradayMomentum,
  config: TimeframeFilterConfig = DEFAULT_TIMEFRAME_FILTER_CONFIG
): boolean {
  if (signalDirection === 'neutral') return false;

  // 周线趋势过滤
  if (config.enableWeeklyFilter && !config.allowCounterTrend) {
    if (signalDirection === 'long' && weeklyTrend === 'downtrend') {
      return false; // 周线向下时不做多头
    }
    if (signalDirection === 'short' && weeklyTrend === 'uptrend') {
      return false; // 周线向上时不做空头
    }
  }

  // 日内动量过滤
  const momRank = MOMENTUM_RANK[intradayMomentumResult];
  const minRank = MOMENTUM_RANK[config.minIntradayMomentum];

  if (signalDirection === 'long' && momRank < minRank) return false;
  if (signalDirection === 'short' && momRank > -minRank) return false;

  return true;
}
