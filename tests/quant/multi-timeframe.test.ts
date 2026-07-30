/**
 * P1-4: 多时间框架分析 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateDailyToWeekly,
  computeWeeklyTrend,
  estimateIntradayMomentum,
  filterSignalByTimeframe,
  DEFAULT_TIMEFRAME_FILTER_CONFIG,
  type TrendDirection,
  type IntradayMomentum,
  type WeeklyKBar,
} from '@/lib/quant/analysis/multi-timeframe';
import type { KBar } from '@/lib/quant/types';

// 辅助：快速创建日K（时间戳递增）
// 使用固定的周：2026-01-05 (Mon) 到 2026-01-09 (Fri)
function makeDailyBar(dayOffset: number, open: number, high: number, low: number, close: number): KBar {
  return {
    code: '600519',
    timestamp: new Date(2026, 0, 5 + dayOffset).getTime(), // 2026-01-05 (Mon) + offset
    open,
    high,
    low,
    close,
    volume: 10000,
    amount: close * 10000,
  };
}

// ==================== 周线聚合 ====================

test('aggregateDailyToWeekly: 空输入返回空', () => {
  assert.equal(aggregateDailyToWeekly([]).length, 0);
});

test('aggregateDailyToWeekly: 单周聚合正确', () => {
  const dailies = [
    makeDailyBar(0, 100, 105, 98, 102),   // Mon
    makeDailyBar(1, 102, 108, 101, 107),  // Tue
    makeDailyBar(2, 107, 110, 105, 108),  // Wed
    makeDailyBar(3, 108, 112, 106, 110),  // Thu
    makeDailyBar(4, 110, 115, 108, 113),  // Fri
  ];
  const weekly = aggregateDailyToWeekly(dailies);
  assert.equal(weekly.length, 1);
  assert.equal(weekly[0].open, 100);    // 周一 open
  assert.equal(weekly[0].close, 113);   // 周五 close
  assert.equal(weekly[0].high, 115);    // 最高 high
  assert.equal(weekly[0].low, 98);      // 最低 low
  assert.equal(weekly[0].volume, 50000); // 合量 = 5天*10000
});

test('aggregateDailyToWeekly: 多周分离', () => {
  const dailies = [
    makeDailyBar(0, 100, 105, 98, 102),    // week1 (Mon 2026-01-05)
    makeDailyBar(7, 110, 115, 108, 113),   // week2 (Mon 2026-01-12)
  ];
  const weekly = aggregateDailyToWeekly(dailies);
  assert.equal(weekly.length, 2);
});

test('aggregateDailyToWeekly: 无序输入也能正确聚合', () => {
  const dailies = [
    makeDailyBar(2, 107, 110, 105, 108),  // Wed
    makeDailyBar(0, 100, 105, 98, 102),   // Mon
    makeDailyBar(4, 110, 115, 108, 113),  // Fri
  ];
  const weekly = aggregateDailyToWeekly(dailies);
  assert.equal(weekly.length, 1);
  assert.equal(weekly[0].open, 100);
  assert.equal(weekly[0].close, 113);
});

// ==================== 周线趋势 ====================

test('computeWeeklyTrend: 数据不足返回neutral', () => {
  const result = computeWeeklyTrend([], 5, 2);
  assert.equal(result.direction, 'neutral');
});

test('computeWeeklyTrend: 上涨趋势（close > MA）', () => {
  const weeklyBars: WeeklyKBar[] = [
    { timestamp: 1, open: 100, high: 110, low: 95, close: 100, volume: 100, amount: 10000 },
    { timestamp: 2, open: 100, high: 110, low: 95, close: 102, volume: 100, amount: 10200 },
    { timestamp: 3, open: 102, high: 112, low: 97, close: 104, volume: 100, amount: 10400 },
    { timestamp: 4, open: 104, high: 114, low: 99, close: 106, volume: 100, amount: 10600 },
    { timestamp: 5, open: 106, high: 116, low: 101, close: 108, volume: 100, amount: 10800 },
  ];
  const result = computeWeeklyTrend(weeklyBars, 5);
  assert.equal(result.direction, 'uptrend');
  assert.ok(result.currentClose > result.maValue);
});

test('computeWeeklyTrend: 下跌趋势（close < MA）', () => {
  const weeklyBars: WeeklyKBar[] = [
    { timestamp: 1, open: 116, high: 116, low: 101, close: 110, volume: 100, amount: 11000 },
    { timestamp: 2, open: 110, high: 110, low: 95, close: 106, volume: 100, amount: 10600 },
    { timestamp: 3, open: 106, high: 106, low: 91, close: 102, volume: 100, amount: 10200 },
    { timestamp: 4, open: 102, high: 102, low: 87, close: 98, volume: 100, amount: 9800 },
    { timestamp: 5, open: 98, high: 98, low: 83, close: 94, volume: 100, amount: 9400 },
  ];
  const result = computeWeeklyTrend(weeklyBars, 5);
  assert.equal(result.direction, 'downtrend');
  assert.ok(result.currentClose < result.maValue);
});

test('computeWeeklyTrend: 持续趋势周数计数', () => {
  const weeklyBars: WeeklyKBar[] = [
    { timestamp: 1, open: 100, high: 110, low: 95, close: 100, volume: 100, amount: 10000 },
    { timestamp: 2, open: 100, high: 110, low: 95, close: 101, volume: 100, amount: 10100 },
    { timestamp: 3, open: 101, high: 111, low: 96, close: 103, volume: 100, amount: 10300 },
    { timestamp: 4, open: 103, high: 113, low: 98, close: 105, volume: 100, amount: 10500 },
    { timestamp: 5, open: 105, high: 115, low: 100, close: 107, volume: 100, amount: 10700 },
    { timestamp: 6, open: 107, high: 117, low: 102, close: 109, volume: 100, amount: 10900 },
    { timestamp: 7, open: 109, high: 119, low: 104, close: 111, volume: 100, amount: 11100 },
  ];
  const result = computeWeeklyTrend(weeklyBars, 5);
  assert.ok(result.direction === 'uptrend');
});

// ==================== 日内动量 ====================

test('estimateIntradayMomentum: 强多头（高位收盘 + 上涨 + 跳空高开）', () => {
  const bar = makeDailyBar(0, 102, 110, 101, 109); // open=102, close=109, high=110, low=101
  const result = estimateIntradayMomentum(bar, 100);
  assert.ok(result.score > 0);
  assert.ok(['strong_bull', 'bull'].includes(result.momentum));
  // closePosition = (109-101)/(110-101) = 8/9 ≈ 0.89
  assert.ok(result.closePosition > 0.8);
});

test('estimateIntradayMomentum: 强空头（低位收盘 + 下跌 + 跳空低开）', () => {
  const bar = makeDailyBar(0, 98, 100, 90, 91); // 低开低收
  const result = estimateIntradayMomentum(bar, 100);
  assert.ok(result.score < 0);
  assert.ok(['strong_bear', 'bear'].includes(result.momentum));
});

test('estimateIntradayMomentum: 中性（收盘在中间）', () => {
  const bar = makeDailyBar(0, 100, 110, 90, 100); // 收在正中间
  const result = estimateIntradayMomentum(bar, 100);
  assert.ok(Math.abs(result.score) < 0.1);
});

test('estimateIntradayMomentum: closePosition 范围正确', () => {
  const barHigh = makeDailyBar(0, 100, 110, 90, 110); // 收盘=最高
  const r1 = estimateIntradayMomentum(barHigh, 100);
  assert.equal(r1.closePosition, 1);

  const barLow = makeDailyBar(0, 100, 110, 90, 90); // 收盘=最低
  const r2 = estimateIntradayMomentum(barLow, 100);
  assert.equal(r2.closePosition, 0);
});

// ==================== 信号过滤 ====================

test('filterSignalByTimeframe: 周线向上时允许多头', () => {
  const result = filterSignalByTimeframe(
    'long',
    'uptrend',
    'bull',
    DEFAULT_TIMEFRAME_FILTER_CONFIG
  );
  assert.equal(result, true);
});

test('filterSignalByTimeframe: 周线向下时拒绝多头（默认配置）', () => {
  const result = filterSignalByTimeframe(
    'long',
    'downtrend',
    'bull',
    DEFAULT_TIMEFRAME_FILTER_CONFIG
  );
  assert.equal(result, false);
});

test('filterSignalByTimeframe: 允许逆势交易（配置为true）', () => {
  const config = { ...DEFAULT_TIMEFRAME_FILTER_CONFIG, allowCounterTrend: true };
  const result = filterSignalByTimeframe('long', 'downtrend', 'bull', config);
  assert.equal(result, true);
});

test('filterSignalByTimeframe: 周线向上时拒绝空头', () => {
  const result = filterSignalByTimeframe(
    'short',
    'uptrend',
    'bear',
    DEFAULT_TIMEFRAME_FILTER_CONFIG
  );
  assert.equal(result, false);
});

test('filterSignalByTimeframe: 关闭周线滤波', () => {
  const config = { ...DEFAULT_TIMEFRAME_FILTER_CONFIG, enableWeeklyFilter: false };
  const result = filterSignalByTimeframe('long', 'downtrend', 'neutral', config);
  assert.equal(result, true);
});

test('filterSignalByTimeframe: 中性信号不被允许', () => {
  const result = filterSignalByTimeframe(
    'neutral',
    'uptrend',
    'bull',
    DEFAULT_TIMEFRAME_FILTER_CONFIG
  );
  assert.equal(result, false);
});

test('DEFAULT_TIMEFRAME_FILTER_CONFIG 默认值正确', () => {
  assert.equal(DEFAULT_TIMEFRAME_FILTER_CONFIG.enableWeeklyFilter, true);
  assert.equal(DEFAULT_TIMEFRAME_FILTER_CONFIG.allowCounterTrend, false);
  assert.equal(DEFAULT_TIMEFRAME_FILTER_CONFIG.minIntradayMomentum, 'neutral');
});
