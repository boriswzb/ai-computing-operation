/**
 * Factor Crowding Detection — 单元测试 (N-P0-1)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectCrowding, applyCrowdingDiscount } from '@/lib/quant/factor/v2/factor-crowding';
import type { V2ScoreResult } from '@/lib/quant/factor/v2/types';

function makeResult(code: string, contributions: Record<string, number>): V2ScoreResult {
  const total = Object.values(contributions).reduce((s, v) => s + (v || 0), 0);
  return {
    code,
    name: `Stock ${code}`,
    price: 10,
    changePercent: 0,
    industry: '科技',
    valuation: contributions.valuation ?? 0,
    quality: contributions.quality ?? 0,
    momentum: contributions.momentum ?? 0,
    reversal: contributions.reversal ?? 0,
    moneyFlow: contributions.moneyFlow ?? 0,
    technical: contributions.technical ?? 0,
    turnover: contributions.turnover ?? 0,
    wqAlpha: contributions.wqAlpha ?? 0,
    composite: total,
    rank: 0,
    contributions: { ...contributions },
    weights: {},
    flags: { isST: false, isLimitUp: false, isLimitDown: false, isSuspended: false, isNewShare: false, isLowLiquidity: false },
  } as V2ScoreResult;
}

test('detectCrowding: 正常分布不触发拥挤', () => {
  const results: V2ScoreResult[] = [];
  // 20 只中每样因子约 2-3 次主导
  const patterns = [
    { valuation: 30, quality: 20, momentum: 10 },
    { quality: 30, valuation: 20, momentum: 10 },
    { momentum: 30, technical: 20, reversal: 10 },
    { reversal: 30, momentum: 20, technical: 10 },
    { moneyFlow: 30, wqAlpha: 20, technical: 10 },
  ];
  for (let i = 0; i < 20; i++) {
    results.push(makeResult(`60000${i}`, patterns[i % patterns.length]));
  }

  const crowding = detectCrowding(results, 20);
  assert.equal(crowding.isCrowded, false);
  assert.equal(crowding.crowdedPillars.length, 0);
});

test('detectCrowding: momentum 主导 >40% 触发拥挤', () => {
  const results: V2ScoreResult[] = [];
  // 20 只中 10 只 momentum 主导（50% > 40%）
  for (let i = 0; i < 10; i++) {
    results.push(makeResult(`60000${i}`, { momentum: 40, technical: 20, reversal: 10 }));
  }
  for (let i = 10; i < 20; i++) {
    results.push(makeResult(`6000${i}`, { valuation: 30, quality: 20, moneyFlow: 10 }));
  }

  const crowding = detectCrowding(results, 20);
  assert.equal(crowding.isCrowded, true);
  assert.ok(crowding.crowdedPillars.includes('momentum'));
  assert.ok(crowding.crowdingDiscounts.momentum === 0.5);
});

test('detectCrowding: 多个因子同时拥挤', () => {
  const results: V2ScoreResult[] = [];
  // momentum 50% + reversal 40%（但 40% 不超阈值 5/12=42%）
  for (let i = 0; i < 6; i++) {
    results.push(makeResult(`60000${i}`, { momentum: 50, technical: 10 }));
  }
  for (let i = 6; i < 12; i++) {
    results.push(makeResult(`6000${i}`, { valuation: 40, quality: 20 }));
  }

  const crowding = detectCrowding(results, 12);
  assert.equal(crowding.isCrowded, true);
  assert.ok(crowding.crowdedPillars.includes('momentum'));
  assert.equal(crowding.crowdedPillars.includes('valuation'), true); // 6/12 = 0.5 > 0.4
});

test('applyCrowdingDiscount: 拥挤因子折扣后 composite 降低', () => {
  const results: V2ScoreResult[] = [
    makeResult('600001', { momentum: 50, technical: 20 }),  // momentum 主导
    makeResult('600002', { momentum: 45, reversal: 25 }),   // momentum 主导
  ];

  const crowding = detectCrowding(results, 20);
  // Manually set as crowded
  const forcedCrowding = {
    ...crowding,
    isCrowded: true,
    crowdedPillars: ['momentum' as const],
    crowdingDiscounts: { ...crowding.crowdingDiscounts, momentum: 0.5 },
  };

  const adjusted = applyCrowdingDiscount(results, forcedCrowding);
  // momentum 主导的票 composite 应该降低
  const orig0 = results[0].composite;
  const adj0 = adjusted[0].composite;
  assert.ok(adj0 < orig0, `Expected ${adj0} < ${orig0}`);
});

test('detectCrowding: 空列表不报错', () => {
  const crowding = detectCrowding([], 20);
  assert.equal(crowding.isCrowded, false);
  assert.equal(crowding.topN, 0);
});
