/**
 * 组合风险模型测试
 * 运行: npx tsx --test tests/quant/portfolio-risk.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  pearsonCorrelation,
  computeCorrelationMatrix,
  computeCVaR,
  analyzeConcentration,
  generatePortfolioRiskReport,
  STRESS_SCENARIOS,
} from '@/lib/quant/risk/portfolio-risk';
import type { Position } from '@/lib/quant/types';

// 构造测试持仓
function makePositions(): Position[] {
  return [
    { code: '600519.SH', volume: 100, avgCost: 1800, currentPrice: 1850, marketValue: 185000, unrealizedPnL: 5000, realizedPnL: 0 },
    { code: '000858.SZ', volume: 200, avgCost: 150, currentPrice: 160, marketValue: 32000, unrealizedPnL: 2000, realizedPnL: 0 },
    { code: '601318.SH', volume: 500, avgCost: 45, currentPrice: 48, marketValue: 24000, unrealizedPnL: 1500, realizedPnL: 0 },
  ];
}

test('pearsonCorrelation - 完全正相关', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [2, 4, 6, 8, 10];
  const r = pearsonCorrelation(x, y);
  assert.ok(r > 0.99, `expected >0.99, got ${r}`);
});

test('pearsonCorrelation - 完全负相关', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [10, 8, 6, 4, 2];
  const r = pearsonCorrelation(x, y);
  assert.ok(r < -0.99, `expected <-0.99, got ${r}`);
});

test('pearsonCorrelation - 不相关', () => {
  const x = [1, 2, 3, 4, 5];
  const y = [3, 3, 3, 3, 3]; // 常数序列
  const r = pearsonCorrelation(x, y);
  assert.equal(r, 0);
});

test('pearsonCorrelation - 数据不足返回0', () => {
  assert.equal(pearsonCorrelation([1, 2], [3, 4]), 0);
});

test('computeCorrelationMatrix - 3x3矩阵', () => {
  const returns: Record<string, number[]> = {
    'A': [0.01, 0.02, -0.01, 0.015, 0.005],
    'B': [0.02, 0.04, -0.02, 0.03, 0.01],
    'C': [-0.01, 0.005, 0.02, -0.005, 0.01],
  };
  const { codes, matrix } = computeCorrelationMatrix(returns);
  assert.equal(codes.length, 3);
  assert.equal(matrix.length, 3);
  assert.equal(matrix[0][0], 1);
  assert.equal(matrix[0][1], matrix[1][0]);
  // A和B高度正相关
  assert.ok(matrix[0][1] > 0.9);
});

test('computeCVaR - 基本计算', () => {
  // 模拟日收益率（轻微正偏）
  const returns: number[] = [];
  for (let i = 0; i < 100; i++) {
    returns.push((Math.random() - 0.48) * 0.03); // 均值约 +0.6%/天
  }
  // 插入几个极端负收益作为尾部
  returns.push(-0.08, -0.12, -0.15);

  const cvar = computeCVaR(returns);
  assert.ok(cvar.var95 > 0, 'VaR95 should be positive');
  assert.ok(cvar.cvar95 >= cvar.var95, 'CVaR should be >= VaR');
  assert.ok(cvar.var99 > cvar.var95, 'VaR99 should be > VaR95');
  assert.ok(cvar.cvar99 > cvar.cvar95, 'CVaR99 should be > CVaR95');
});

test('computeCVaR - 空数据或少量数据', () => {
  const cvar = computeCVaR([]);
  assert.equal(cvar.var95, 0);
  assert.equal(cvar.cvar95, 0);
});

test('analyzeConcentration - 个股集中度', () => {
  const positions = makePositions();
  const totalAssets = 1000000;
  // singleStock 中权重 = 个股市值 / 组合总市值
  const totalMktVal = positions.reduce((s, p) => s + p.marketValue, 0);
  const conc = analyzeConcentration(positions, totalAssets);
  const top = conc.singleStock[0];
  assert.equal(top.code, '600519.SH');
  const expectedWeight = 185000 / totalMktVal;
  assert.ok(Math.abs(top.weight - expectedWeight) < 0.01, `weight=${top.weight}, expected=${expectedWeight}`);
  assert.equal(top.warning, true); // 185000/241000 ≈ 77% > 25%
});

test('analyzeConcentration - 高集中度预警', () => {
  const positions: Position[] = [
    { code: '600519.SH', volume: 500, avgCost: 1800, currentPrice: 1800, marketValue: 900000, unrealizedPnL: 0, realizedPnL: 0 },
    { code: '000001.SZ', volume: 1000, avgCost: 10, currentPrice: 10, marketValue: 10000, unrealizedPnL: 0, realizedPnL: 0 },
  ];
  const conc = analyzeConcentration(positions, 1000000);
  assert.ok(conc.singleStock[0].weight > 0.25, 'top weight should exceed 25%');
  assert.equal(conc.singleStock[0].warning, true);
});

test('analyzeConcentration - HHI指数', () => {
  // 等权组合 HHI = 1/n
  const positions: Position[] = [
    { code: 'A', volume: 1, avgCost: 100, currentPrice: 100, marketValue: 2500, unrealizedPnL: 0, realizedPnL: 0 },
    { code: 'B', volume: 1, avgCost: 100, currentPrice: 100, marketValue: 2500, unrealizedPnL: 0, realizedPnL: 0 },
    { code: 'C', volume: 1, avgCost: 100, currentPrice: 100, marketValue: 2500, unrealizedPnL: 0, realizedPnL: 0 },
    { code: 'D', volume: 1, avgCost: 100, currentPrice: 100, marketValue: 2500, unrealizedPnL: 0, realizedPnL: 0 },
  ];
  const conc = analyzeConcentration(positions, 10000);
  assert.ok(Math.abs(conc.hhi - 0.25) < 0.01, `expected HHI≈0.25, got ${conc.hhi}`);
});

test('STRESS_SCENARIOS - 至少定义3个情景', () => {
  assert.ok(STRESS_SCENARIOS.length >= 3);
  const crash = STRESS_SCENARIOS.find(s => s.name === 'market_crash_08');
  assert.ok(crash);
  assert.ok(crash!.shocks['__market__'] < 0);
});

test('generatePortfolioRiskReport - 完整报告', () => {
  const positions = makePositions();
  const totalAssets = 250000;
  const portfolioReturns: number[] = [];
  for (let i = 0; i < 30; i++) {
    portfolioReturns.push((Math.random() - 0.48) * 0.02);
  }

  const returnsByCode: Record<string, number[]> = {};
  for (const p of positions) {
    returnsByCode[p.code] = [];
    for (let i = 0; i < 30; i++) {
      returnsByCode[p.code].push((Math.random() - 0.48) * 0.025);
    }
  }

  const report = generatePortfolioRiskReport(
    positions, totalAssets, portfolioReturns, returnsByCode,
    (code) => code.startsWith('600') ? '金融' : '消费'
  );

  assert.ok(report.score >= 0 && report.score <= 100, `score=${report.score}`);
  assert.ok(['low', 'medium', 'high', 'critical'].includes(report.level));
  assert.ok(typeof report.correlation.avgCorrelation === 'number');
  assert.ok(report.cvar.var95 >= 0);
  assert.ok(report.stressTest.length > 0);
  assert.ok(report.concentration.singleStock.length === 3);
  assert.ok(Array.isArray(report.recommendations));
});
