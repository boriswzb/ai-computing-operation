/**
 * 市场冲击模型测试
 * 运行: npx tsx --test tests/quant/market-impact.test.ts
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMarketImpact,
  computeHistoricalVolatility,
  generateVWAPSlices,
  generateTWAPSlices,
  shouldSliceOrder,
  DEFAULT_MARKET_IMPACT_CONFIG,
} from '@/lib/quant/risk/market-impact';
import type { KBar } from '@/lib/quant/types';

function makeBars(closes: number[], volumes: number[]): KBar[] {
  return closes.map((c, i) => ({
    code: 'TEST',
    timestamp: new Date(2024, 0, i + 1).getTime(),
    open: c * 0.99,
    high: c * 1.02,
    low: c * 0.98,
    close: c,
    volume: volumes[i] || 10000,
    amount: c * (volumes[i] || 10000),
  }));
}

test('computeMarketImpact - 小额订单冲击小', () => {
  // 买100股，日均成交量10万股，参与率=0.1%
  const impact = computeMarketImpact(100, 100, 100000, 0.35, 'long');
  assert.ok(impact.effectiveSlippage < 10, `small order slippage should be <10bps, got ${impact.effectiveSlippage}`);
  assert.ok(impact.participationRate < 0.01, 'participation rate should be tiny');
  assert.equal(impact.isLiquid, true);
});

test('computeMarketImpact - 大额订单冲击大且可能非流动性', () => {
  // 买5万股，日均成交量10万股，参与率=50%
  const impact = computeMarketImpact(50000, 100, 100000, 0.35, 'long');
  assert.ok(impact.effectiveSlippage > 10, `large order slippage should be >10bps, got ${impact.effectiveSlippage}`);
  assert.ok(impact.participationRate > 0.4, 'participation rate should be high');
  assert.equal(impact.isLiquid, false);
});

test('computeMarketImpact - 卖出方向冲击对称', () => {
  const buy = computeMarketImpact(1000, 50, 50000, 0.30, 'long');
  const sell = computeMarketImpact(1000, 50, 50000, 0.30, 'short');
  assert.ok(Math.abs(buy.effectiveSlippage - sell.effectiveSlippage) < 0.01);
});

test('computeMarketImpact - 波动率越高冲击越大', () => {
  const lowVol = computeMarketImpact(1000, 50, 50000, 0.15, 'long');
  const highVol = computeMarketImpact(1000, 50, 50000, 0.60, 'long');
  assert.ok(highVol.effectiveSlippage > lowVol.effectiveSlippage,
    `high vol should have bigger slippage: ${highVol.effectiveSlippage} > ${lowVol.effectiveSlippage}`);
});

test('computeMarketImpact - 滑点在min/max范围内', () => {
  for (let i = 0; i < 10; i++ && i++) {
    const vol = Math.floor(Math.random() * 100000);
    const impact = computeMarketImpact(
      vol, 100, Math.max(1, vol * 10), 0.3, 'long'
    );
    assert.ok(impact.effectiveSlippage >= DEFAULT_MARKET_IMPACT_CONFIG.minSlippageBps - 0.01,
      `slippage ${impact.effectiveSlippage} below min`);
    assert.ok(impact.effectiveSlippage <= DEFAULT_MARKET_IMPACT_CONFIG.maxSlippageBps + 0.01,
      `slippage ${impact.effectiveSlippage} above max`);
  }
});

test('computeHistoricalVolatility - 正常计算', () => {
  // 构造上涨趋势 + 噪音的日K线
  const closes: number[] = [];
  const volumes: number[] = [];
  let price = 100;
  for (let i = 0; i < 30; i++) {
    price *= (1 + (Math.random() - 0.48) * 0.02);
    closes.push(price);
    volumes.push(10000 + Math.floor(Math.random() * 5000));
  }
  const bars = makeBars(closes, volumes);
  const vol = computeHistoricalVolatility(bars, 20);
  assert.ok(vol > 0.05 && vol < 1.0, `annualized vol should be reasonable, got ${vol}`);
});

test('computeHistoricalVolatility - 数据不足返回默认值', () => {
  const vol = computeHistoricalVolatility([], 20);
  assert.equal(vol, 0.3);
});

test('shouldSliceOrder - 需要拆单', () => {
  // 60000股 / 100000股 = 60% > 5% → 需要拆单
  assert.equal(shouldSliceOrder(60000, 100000, 0.05), true);
});

test('shouldSliceOrder - 不需要拆单', () => {
  // 100股 / 100000股 = 0.1% < 5% → 不需要
  assert.equal(shouldSliceOrder(100, 100000, 0.05), false);
});

test('generateVWAPSlices - 按成交量比例分配', () => {
  const prices = [100, 101, 102, 103, 104];
  const volumes = [10000, 20000, 30000, 20000, 10000]; // 中段量大
  const slices = generateVWAPSlices(9000, prices, volumes, 100, 0.30);

  assert.ok(slices.length > 0, 'should produce slices');
  const totalVolume = slices.reduce((s, sl) => s + sl.volume, 0);
  assert.ok(totalVolume <= 9000, `total slice volume should <= order: ${totalVolume}`);
  assert.ok(totalVolume >= 8900, `total should be close to order: ${totalVolume}`);
  // 量大的中段分得更多
  const slice2Volume = slices.find(s => s.sliceIndex === 2)?.volume || 0;
  const slice0Volume = slices.find(s => s.sliceIndex === 0)?.volume || 0;
  assert.ok(slice2Volume >= slice0Volume, 'mid period with more volume should get more shares');
});

test('generateTWAPSlices - 等股数分配', () => {
  const slices = generateTWAPSlices(1000, 4, 0.05, 200000, 50, 0.30, 'long');
  assert.ok(slices.length >= 3, `should produce ≥3 slices, got ${slices.length}`);
  const totalVolume = slices.reduce((s, sl) => s + sl.volume, 0);
  assert.ok(totalVolume <= 1000 && totalVolume >= 900, `total should be close to 1000: ${totalVolume}`);
});

test('generateTWAPSlices - 自动计算片数', () => {
  // 10000股 / 200000股均量 = 5% 单片，threshold=0.05 → 可能要拆
  const slices = generateTWAPSlices(10000, undefined, 0.05, 200000, 100, 0.30, 'long');
  assert.ok(slices.length >= 2, `auto-slice should produce ≥2 slices, got ${slices.length}`);
});
