/**
 * P2-9: 可转债双低策略 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDualLow,
  getDualLowZone,
  scoreCB,
  rankConvertibleBonds,
  buildCBPortfolio,
  DEFAULT_CB_CONFIG,
  type ConvertibleBond,
  type CBRankingResult,
} from '@/lib/quant/strategies/cb-dual-low';

function makeCB(overrides: Partial<ConvertibleBond> = {}): ConvertibleBond {
  return {
    code: '123456',
    name: '测试转债',
    price: 100,
    conversionValue: 95,
    conversionPremium: 0.25,
    ytm: 0.02,
    remainingYears: 3,
    rating: 'AA',
    stockCode: '600519',
    ...overrides,
  };
}

// ==================== 双低值计算 ====================

test('computeDualLow: 标准公式', () => {
  // 价格 100 + 溢价 25% × 100 = 125
  assert.equal(computeDualLow(100, 0.25), 125);
});

test('computeDualLow: 零溢价', () => {
  assert.equal(computeDualLow(100, 0), 100);
});

test('computeDualLow: 高溢价', () => {
  assert.equal(computeDualLow(110, 0.50), 160);
});

// ==================== 区间分类 ====================

test('getDualLowZone: 安全区间（<=120）', () => {
  assert.equal(getDualLowZone(115), 'safe');
  assert.equal(getDualLowZone(120), 'safe');
});

test('getDualLowZone: 中等区间（121-135）', () => {
  assert.equal(getDualLowZone(125), 'moderate');
  assert.equal(getDualLowZone(135), 'moderate');
});

test('getDualLowZone: 风险区间（>135）', () => {
  assert.equal(getDualLowZone(140), 'risky');
  assert.equal(getDualLowZone(160), 'risky');
});

// ==================== 评分 ====================

test('scoreCB: 双低越低分越高', () => {
  const cb1: CBRankingResult = {
    code: 'A', name: 'A', price: 100, conversionPremium: 0.10, dualLow: 110,
    ytm: 0.03, rating: 'AAA', zone: 'safe',
  };
  const cb2: CBRankingResult = {
    code: 'B', name: 'B', price: 120, conversionPremium: 0.40, dualLow: 160,
    ytm: -0.02, rating: 'C', zone: 'risky',
  };
  assert.ok(scoreCB(cb1) > scoreCB(cb2));
});

test('scoreCB: YTM越高分越高', () => {
  const cb1: CBRankingResult = {
    code: 'A', name: 'A', price: 100, conversionPremium: 0.20, dualLow: 120,
    ytm: 0.05, rating: 'AA', zone: 'safe',
  };
  const cb2: CBRankingResult = {
    code: 'B', name: 'B', price: 100, conversionPremium: 0.20, dualLow: 120,
    ytm: -0.01, rating: 'AA', zone: 'safe',
  };
  assert.ok(scoreCB(cb1) > scoreCB(cb2));
});

// ==================== 排序和过滤 ====================

test('rankConvertibleBonds: 包含符合条件的债券', () => {
  const bonds = [
    makeCB({ code: 'A', price: 105, conversionPremium: 0.15, ytm: 0.03 }),
    makeCB({ code: 'B', price: 130, conversionPremium: 0.60, ytm: -0.01 }), // 超溢价
  ];
  const ranked = rankConvertibleBonds(bonds);
  assert.ok(ranked.some(r => r.code === 'A'));
  assert.ok(!ranked.some(r => r.code === 'B'));
});

test('rankConvertibleBonds: 按评分降序', () => {
  const bonds = [
    makeCB({ code: 'LOW', price: 115, conversionPremium: 0.05, ytm: 0.04, rating: 'AAA' }),
    makeCB({ code: 'HIGH', price: 125, conversionPremium: 0.40, ytm: -0.02, rating: 'BBB' }),
  ];
  const ranked = rankConvertibleBonds(bonds);
  assert.equal(ranked[0].code, 'LOW');
});

test('rankConvertibleBonds: 排除低评级', () => {
  const bonds = [
    makeCB({ code: 'JUNK', price: 80, conversionPremium: 0.10, ytm: 0, rating: 'C' }),
  ];
  const ranked = rankConvertibleBonds(bonds);
  assert.equal(ranked.length, 0);
});

test('rankConvertibleBonds: 排除价格超限', () => {
  const bonds = [
    makeCB({ code: 'EXPENSIVE', price: 200, conversionPremium: 0.10, ytm: 0.02 }),
  ];
  const ranked = rankConvertibleBonds(bonds);
  assert.equal(ranked.length, 0);
});

test('rankConvertibleBonds: 计算正确的 zone', () => {
  const bonds = [
    makeCB({ code: 'SAFE', price: 105, conversionPremium: 0.10, ytm: 0.03 }),
  ];
  // dualLow = 105 + 10 = 115 → safe
  const ranked = rankConvertibleBonds(bonds);
  assert.equal(ranked[0].dualLow, 115);
  assert.equal(ranked[0].zone, 'safe');
});

// ==================== 组合构建 ====================

test('buildCBPortfolio: Top N 持仓', () => {
  const bonds = Array.from({ length: 20 }, (_, i) =>
    makeCB({
      code: `CB${i}`,
      price: 100 + i,
      conversionPremium: 0.10 + i * 0.01,
      ytm: 0.03 - i * 0.001,
      rating: 'AA',
    })
  );
  const ranked = rankConvertibleBonds(bonds);
  const portfolio = buildCBPortfolio(ranked);
  assert.equal(portfolio.holdings.length, DEFAULT_CB_CONFIG.maxHoldings);
});

test('buildCBPortfolio: 空输入', () => {
  const portfolio = buildCBPortfolio([]);
  assert.equal(portfolio.holdings.length, 0);
  assert.equal(portfolio.avgDualLow, 0);
});

test('buildCBPortfolio: 平均指标计算正确', () => {
  const ranked: CBRankingResult[] = [
    { code: 'A', name: 'A', price: 100, conversionPremium: 0.10, dualLow: 110, ytm: 0.02, rating: 'AA', zone: 'safe' },
    { code: 'B', name: 'B', price: 110, conversionPremium: 0.20, dualLow: 130, ytm: 0.01, rating: 'AA', zone: 'moderate' },
  ];
  const portfolio = buildCBPortfolio(ranked, { ...DEFAULT_CB_CONFIG, maxHoldings: 10 });
  assert.equal(portfolio.avgDualLow, 120);
  assert.equal(portfolio.avgYtm, 0.015);
  assert.equal(portfolio.dispersion, 20);
});

test('DEFAULT_CB_CONFIG 默认值', () => {
  assert.equal(DEFAULT_CB_CONFIG.maxHoldings, 10);
  assert.equal(DEFAULT_CB_CONFIG.maxDualLow, 150);
  assert.equal(DEFAULT_CB_CONFIG.excludeRatings.includes('C'), true);
});
