/**
 * Factor Attribution — 单元测试 (N-P0-2)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  attributePositionPnl,
  attributePortfolioPnl,
  buildPreviousCloseMap,
  type PositionAttribution,
} from '@/lib/quant/factor/v2/factor-attribution';
import type { Position } from '@/lib/quant/types';

function makePosition(
  code: string,
  avgCost: number,
  currentPrice: number,
  volume: number,
  factorContributions?: Record<string, number>
): Position {
  return {
    code,
    volume,
    avgCost,
    currentPrice,
    marketValue: volume * currentPrice,
    unrealizedPnL: (currentPrice - avgCost) * volume,
    realizedPnL: 0,
    factorContributions,
  };
}

test('attributePositionPnl: 有因子贡献时正确拆分日盈亏', () => {
  const pos = makePosition('600519', 1500, 1520, 100, {
    valuation: 30, quality: 20, momentum: 10, reversal: 0,
    moneyFlow: 0, technical: 0, turnover: 0, wqAlpha: 0,
  });
  // 昨收 1510，今收 1520 → 日盈亏 = (1520-1510)*100 = 1000
  const attr = attributePositionPnl(pos, 1510, '茅台');

  assert.equal(attr.dayPnl, 1000);
  assert.equal(attr.attributions.length > 0, true);

  // valuation 贡献 = 50%, quality = 33.3%, momentum = 16.7%
  const valuationAttr = attr.attributions.find(a => a.pillar === 'valuation');
  assert.ok(valuationAttr);
  assert.ok(Math.abs(valuationAttr!.pnl - 500) < 1); // 50% of 1000
  assert.equal(valuationAttr!.weight.toFixed(1), '50.0');
});

test('attributePositionPnl: 无因子贡献时返回空归因', () => {
  const pos = makePosition('600519', 1500, 1520, 100);
  const attr = attributePositionPnl(pos, 1510);

  assert.equal(attr.attributions.length, 0);
  assert.equal(attr.totalContribution, 0);
});

test('attributePositionPnl: 亏损时归因为负', () => {
  const pos = makePosition('000001', 12, 11, 1000, {
    valuation: 25, quality: 25, momentum: 25, reversal: 0,
    moneyFlow: 0, technical: 0, turnover: 0, wqAlpha: 0,
  });
  // 昨收 11.5，今收 11 → 日盈亏 = (11-11.5)*1000 = -500
  const attr = attributePositionPnl(pos, 11.5, '平安');

  assert.equal(attr.dayPnl, -500);
  const valuationAttr = attr.attributions.find(a => a.pillar === 'valuation');
  assert.ok(valuationAttr!.pnl < 0);
});

test('attributePortfolioPnl: 多只持仓汇总', () => {
  const positions: Position[] = [
    makePosition('600519', 1500, 1520, 100, { valuation: 50, quality: 20 }),
    makePosition('000001', 11, 11.5, 1000, { momentum: 40, reversal: 20 }),
  ];
  const priceHistory = new Map([
    ['600519', [1500, 1510, 1520]],
    ['000001', [10, 11, 11.5]],
  ]);
  const prevClose = buildPreviousCloseMap(positions, priceHistory);
  const result = attributePortfolioPnl(positions, prevClose);

  // 600519: 50/70 = 71.4% → 714
  assert.ok(result.totalByPillar.valuation > 700 && result.totalByPillar.valuation < 730);
  assert.ok(result.totalByPillar.momentum > 300 && result.totalByPillar.momentum < 350);
  assert.equal(result.explanationRatio, 1); // 全部解释
});

test('buildPreviousCloseMap: 从历史数据提取昨收', () => {
  const positions: Position[] = [
    makePosition('600519', 1500, 1520, 100),
  ];
  const priceHistory = new Map([
    ['600519', [1500, 1510]],  // [older, prev_close], current=1520
  ]);
  const map = buildPreviousCloseMap(positions, priceHistory);
  // length=2, 取倒数第2个 = 1500
  assert.equal(map.get('600519'), 1500);
});

test('attributePortfolioPnl: 部分持仓无历史数据', () => {
  const positions: Position[] = [
    makePosition('600519', 1500, 1520, 100, { valuation: 50 }),
    makePosition('000001', 11, 11.5, 1000), // 无因子贡献
  ];
  const priceHistory = new Map([
    ['600519', [1500, 1510]],
    ['000001', [10, 11]],
  ]);
  const prevClose = buildPreviousCloseMap(positions, priceHistory);
  const result = attributePortfolioPnl(positions, prevClose);

  // 000001 无因子贡献 → 总盈亏被部分解释
  assert.ok(result.explanationRatio < 1);
  assert.equal(result.byPosition.length, 2);
});
