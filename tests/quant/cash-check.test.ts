/**
 * P2-Fix 新增测试：现金不足检查
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { RiskEngine } from '@/lib/quant/risk/risk-engine';
import type { Order } from '@/lib/quant/types';

function makeOrder(code: string, direction: 'long' | 'short', price: number, volume: number): Order {
  return {
    id: `test-${Date.now()}-${Math.random()}`,
    code,
    direction,
    type: 'market',
    price,
    volume,
    filledVolume: 0,
    status: 'pending',
    source: 'manual',
    timestamp: Date.now(),
  };
}

test('cash check: 买入现金不足应拒绝', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 5000, // 只有 5000 现金
    totalAssets: 1000000,
    positions: [],
  });

  const order = makeOrder('600519', 'long', 1500, 100); // 需 15万
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, false);
  assert.ok(result.reason!.includes('现金不足'));
});

test('cash check: 现金充足时放行', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 200000,
    totalAssets: 1000000,
    positions: [],
  });

  // 50股 × 1500 = 75000 < 100000 single_order_limit, < 200000 cash
  const order = makeOrder('600519', 'long', 1500, 50);
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, true);
});

test('cash check: 卖出不受现金限制', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 0, // 零现金
    totalAssets: 1000000,
    positions: [
      { code: '600519', volume: 100, avgCost: 1400, currentPrice: 1500, marketValue: 150000, unrealizedPnL: 10000, realizedPnL: 0 },
    ],
  });

  // 卖出不需要现金（30股 × 1500 = 45000 < 100000 limit）
  const order = makeOrder('600519', 'short', 1500, 30);
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, true); // 卖出不检查现金
});

test('cash check: 边界值（刚好等于现金）', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 75000,
    totalAssets: 1000000,
    positions: [],
  });

  // 50股 × 1500 = 75000 = 可用现金，也在 single_order_limit 内
  const order = makeOrder('600519', 'long', 1500, 50);
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, true);
});

test('cash check: 现金只差1元也应拒绝', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 74999,
    totalAssets: 1000000,
    positions: [],
  });

  // 50股 × 1500 = 75000 > 74999
  const order = makeOrder('600519', 'long', 1500, 50);
  const result = engine.checkOrder(order, 1500);
  assert.equal(result.allowed, false);
  assert.ok(result.reason!.includes('现金不足'));
});

test('cash check: price=0 时跳过（限价单未设价格）', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 0,
    totalAssets: 1000000,
    positions: [],
  });

  const order = makeOrder('600519', 'long', 0, 100); // price=0 → 不检查
  const result = engine.checkOrder(order, 0);
  assert.equal(result.allowed, true); // price=0 时跳过
});

test('cash check: 现金为0时拒绝任何买入', () => {
  const engine = new RiskEngine(1000000);
  engine.updateAccount({
    cash: 0,
    totalAssets: 1000000,
    positions: [],
  });

  const order = makeOrder('600519', 'long', 10, 100); // 最小买入
  const result = engine.checkOrder(order, 10);
  assert.equal(result.allowed, false);
});
