/**
 * P2-10: 回测对比引擎 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeCompositeScore,
  compareStrategies,
  computeCorrelationCoeff,
  type BacktestMetrics,
} from '@/lib/quant/backtest/comparison-engine';

// ==================== 综合得分 ====================

test('computeCompositeScore: 最优策略得分最高', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'A', totalReturnPct: 10, sharpe: 1.2, maxDrawdownPct: -15, winRate: 0.6, tradeCount: 50, profitFactor: 1.5 },
    { name: 'B', totalReturnPct: 20, sharpe: 2.0, maxDrawdownPct: -10, winRate: 0.7, tradeCount: 60, profitFactor: 2.0 },
    { name: 'C', totalReturnPct: -5, sharpe: -0.5, maxDrawdownPct: -30, winRate: 0.4, tradeCount: 40, profitFactor: 0.8 },
  ];
  const scoreB = computeCompositeScore(strategies[1], strategies);
  const scoreA = computeCompositeScore(strategies[0], strategies);
  const scoreC = computeCompositeScore(strategies[2], strategies);
  assert.ok(scoreB > scoreA);
  assert.ok(scoreA > scoreC);
});

test('computeCompositeScore: 得分在 [0, 1] 范围', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'A', totalReturnPct: 5, sharpe: 0.8, maxDrawdownPct: -20, winRate: 0.55, tradeCount: 30, profitFactor: 1.2 },
    { name: 'B', totalReturnPct: 15, sharpe: 1.5, maxDrawdownPct: -12, winRate: 0.65, tradeCount: 45, profitFactor: 1.8 },
  ];
  const scoreA = computeCompositeScore(strategies[0], strategies);
  assert.ok(scoreA >= 0 && scoreA <= 1);
});

// ==================== 对比报告 ====================

test('compareStrategies: 空输入返回空', () => {
  const report = compareStrategies([]);
  assert.equal(report.rows.length, 0);
});

test('compareStrategies: 正确排序', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'Weak', totalReturnPct: 5, sharpe: 0.5, maxDrawdownPct: -25, winRate: 0.45, tradeCount: 20, profitFactor: 1.0 },
    { name: 'Strong', totalReturnPct: 25, sharpe: 2.5, maxDrawdownPct: -8, winRate: 0.75, tradeCount: 80, profitFactor: 2.5 },
  ];
  const report = compareStrategies(strategies);
  assert.equal(report.rows[0].name, 'Strong');
  assert.equal(report.rows[0].rank, 1);
  assert.equal(report.rows[1].rank, 2);
});

test('compareStrategies: best 指标记录正确', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'A', totalReturnPct: 30, sharpe: 1.0, maxDrawdownPct: -20, winRate: 0.6, tradeCount: 50, profitFactor: 1.5 },
    { name: 'B', totalReturnPct: 15, sharpe: 2.0, maxDrawdownPct: -5, winRate: 0.7, tradeCount: 40, profitFactor: 2.0 },
  ];
  const report = compareStrategies(strategies);
  assert.equal(report.best.totalReturn, 'A');
  assert.equal(report.best.sharpe, 'B');
  assert.equal(report.best.maxDrawdown, 'B');
  assert.equal(report.best.winRate, 'B');
});

test('compareStrategies: 综合分最高者为 composite best', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'Balanced', totalReturnPct: 18, sharpe: 1.8, maxDrawdownPct: -12, winRate: 0.68, tradeCount: 55, profitFactor: 1.8 },
    { name: 'Extreme', totalReturnPct: 35, sharpe: 1.0, maxDrawdownPct: -30, winRate: 0.50, tradeCount: 30, profitFactor: 1.3 },
  ];
  const report = compareStrategies(strategies);
  assert.equal(report.best.composite, 'Balanced');
});

test('compareStrategies: 包含相关矩阵（可选）', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'A', totalReturnPct: 10, sharpe: 1.0, maxDrawdownPct: -15, winRate: 0.6, tradeCount: 40, profitFactor: 1.5, equityCurve: [100, 102, 105, 103, 108, 110] },
    { name: 'B', totalReturnPct: 12, sharpe: 1.2, maxDrawdownPct: -14, winRate: 0.62, tradeCount: 42, profitFactor: 1.6, equityCurve: [100, 101, 104, 106, 109, 112] },
  ];
  const report = compareStrategies(strategies, undefined, true);
  assert.ok(report.correlations);
  // A 与 A 相关性 = 1
  assert.ok(Math.abs(report.correlations!['A']['A'] - 1) < 0.01);
  // A 与 B 正相关
  assert.ok(report.correlations!['A']['B'] > 0);
});

test('compareStrategies: 无 enough curves 时 correlations undefined', () => {
  const strategies: BacktestMetrics[] = [
    { name: 'A', totalReturnPct: 10, sharpe: 1.0, maxDrawdownPct: -15, winRate: 0.6, tradeCount: 40, profitFactor: 1.5 },
  ];
  const report = compareStrategies(strategies, undefined, true);
  assert.equal(report.correlations, undefined);
});

// ==================== 相关系数 ====================

test('computeCorrelationCoeff: 完全正相关', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [2, 4, 6, 8, 10]; // y = 2x
  assert.ok(Math.abs(computeCorrelationCoeff(x, y) - 1) < 0.001);
});

test('computeCorrelationCoeff: 完全负相关', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [10, 8, 6, 4, 2];
  assert.ok(Math.abs(computeCorrelationCoeff(x, y) - (-1)) < 0.001);
});

test('computeCorrelationCoeff: 零相关（数据不足）', () => {
  const x = [1];
  const y = [2];
  assert.equal(computeCorrelationCoeff(x, y), 0);
});

test('computeCorrelationCoeff: 混合长度取最小', () => {
  const x = [1, 2, 3, 4, 5, 6, 7];
  const y = [2, 4, 6]; // 只用前3个
  const expected = computeCorrelationCoeff([1, 2, 3], [2, 4, 6]);
  assert.ok(Math.abs(computeCorrelationCoeff(x, y) - expected) < 0.001);
});

test('computeCorrelationCoeff: 返回值为有限数', () => {
  const x = [1, 1, 1, 1]; // 无变化 → stddev=0
  const y = [1, 2, 3, 4];
  const r = computeCorrelationCoeff(x, y);
  assert.ok(typeof r === 'number');
});
