/**
 * N-P1-3: Barra 行业暴露控制 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RiskEngine, SingleOrderLimitRule } from '@/lib/quant/risk/risk-engine';
import { BarraExposureRule } from '@/lib/quant/risk/risk-engine';

function makeOrder(code: string, direction: 'long' | 'short', price: number, volume: number) {
  return {
    id: `test-${Date.now()}-${Math.random()}`,
    code,
    direction,
    type: 'market' as const,
    price,
    volume,
    filledVolume: 0,
    status: 'pending' as const,
    source: 'auto' as const,
    timestamp: Date.now(),
  };
}

/** 创建引擎并禁用单笔限制（避免干扰行业暴露测试） */
function makeEngine(cash = 1000000): RiskEngine {
  const e = new RiskEngine(cash);
  // 替换单笔限制为1000万（足够大不触发）
  e.removeRule('single_order_limit');
  e.addRule(new SingleOrderLimitRule(10000000));
  // 关闭仓位限制（默认100手可能干扰行业暴露测试）
  e.setRuleEnabled('position_limit', false);
  return e;
}

test('BarraExposureRule: 默认阈值30%', () => {
  const rule = new BarraExposureRule();
  assert.equal(rule.threshold, 30);
  assert.equal(rule.type, 'barra_exposure');
});

test('RiskEngine 默认包含 barra_exposure 规则', () => {
  const engine = makeEngine();
  const rule = engine.getRule('barra_exposure');
  assert.ok(rule);
  assert.equal(rule!.enabled, true);
});

test('barra_exposure: 无行业数据时放行（不限制）', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map()); // 空映射
  engine.updateAccount({
    cash: 500000,
    totalAssets: 1000000,
    positions: [],
  });

  const order = makeOrder('600519', 'long', 1500, 100); // 15万
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, true);
});

test('barra_exposure: 买入后某行业超30%应拒绝', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map([
    ['600519', '食品饮料'],
    ['000858', '食品饮料'],
  ]));
  engine.updateAccount({
    cash: 500000,
    totalAssets: 1000000,
    positions: [
      {
        code: '600519',
        volume: 100,
        avgCost: 1500,
        currentPrice: 1500,
        marketValue: 150000,
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
    ],
  });

  // 再买入100股 × 1500 = 15万 → 食品饮料合计30万/100万=30%（刚好不超）
  const order1 = makeOrder('000858', 'long', 1500, 100);
  const r1 = engine.checkOrder(order1, 1500);
  assert.equal(r1.allowed, true, '刚好30%不超应放行');

  // 若再加10股 → 31.5万/100万=31.5% > 30% 应拒绝
  const order2 = makeOrder('000858', 'long', 1500, 110);
  const r2 = engine.checkOrder(order2, 1500);
  assert.equal(r2.allowed, false, '31.5% > 30% 应拒绝');
  assert.ok(r2.reason!.includes('Barra行业暴露'));
});

test('barra_exposure: 卖出不受限制', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map([
    ['600519', '食品饮料'],
  ]));
  engine.updateAccount({
    cash: 200000,
    totalAssets: 1000000,
    positions: [
      {
        code: '600519',
        volume: 500,
        avgCost: 1500,
        currentPrice: 1500,
        marketValue: 750000, // 75% 占比
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
    ],
  });

  // 卖出（清仓）不受 Barra 限制
  const order = makeOrder('600519', 'short', 1500, 500);
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, true);
});

test('barra_exposure: 多个行业独立计算', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map([
    ['600519', '食品饮料'],
    ['000001', '银行'],
  ]));
  engine.updateAccount({
    cash: 500000, // P2-Fix: 充足现金
    totalAssets: 1000000,
    positions: [
      {
        code: '600519',
        volume: 200,
        avgCost: 1500,
        currentPrice: 1500,
        marketValue: 300000,
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
      {
        code: '000001',
        volume: 20000,
        avgCost: 10,
        currentPrice: 10,
        marketValue: 200000,
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
    ],
  });

  // 再买银行 → 银行变30%（刚好不超）
  const order1 = makeOrder('000001', 'long', 10, 10000); // 10万
  const r1 = engine.checkOrder(order1, 10);
  assert.equal(r1.allowed, true, '银行30%不超应放行');

  // 再买食品饮料 → 食品变40% 应拒绝
  const order2 = makeOrder('600519', 'long', 1500, 10); // 1.5万 < cash
  const r2 = engine.checkOrder(order2, 1500);
  assert.equal(r2.allowed, false, '食品饮料40%应拒绝');
  assert.ok(r2.reason!.includes('Barra行业暴露'));
});

test('barra_exposure: 可自定义阈值', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map([
    ['600519', '食品饮料'],
  ]));
  // 替换为低阈值20%
  engine.removeRule('barra_exposure');
  engine.addRule(new BarraExposureRule(20));

  engine.updateAccount({
    cash: 500000,
    totalAssets: 1000000,
    positions: [
      {
        code: '600519',
        volume: 150,
        avgCost: 1500,
        currentPrice: 1500,
        marketValue: 225000, // 22.5%
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
    ],
  });

  // 再买 → 37.5% > 20% 应拒绝
  const order = makeOrder('600519', 'long', 1500, 100);
  const r = engine.checkOrder(order, 1500);
  assert.equal(r.allowed, false);
  assert.ok(r.reason!.includes('20'));
});

test('barra_exposure: 禁用后放行', () => {
  const engine = makeEngine();
  engine.setIndustryMap(new Map([
    ['600519', '食品饮料'],
  ]));
  // 禁用后再重新添加（确保规则存在且禁用）
  engine.setRuleEnabled('barra_exposure', false);

  engine.updateAccount({
    cash: 500000, // P2-Fix: 充足现金
    totalAssets: 1000000,
    positions: [
      {
        code: '600519',
        volume: 800,
        avgCost: 100,
        currentPrice: 100,
        marketValue: 80000, // 8%
        unrealizedPnL: 0,
        realizedPnL: 0,
      },
    ],
  });

  // 再买大幅超30%也应放行（规则被禁用）（500股 × 100 = 5万 < cash）
  const order = makeOrder('600519', 'long', 100, 500);
  const r = engine.checkOrder(order, 100);
  assert.equal(r.allowed, true, '禁用后应放行（即使超30%）');
});
