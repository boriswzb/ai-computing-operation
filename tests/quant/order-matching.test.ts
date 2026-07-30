/**
 * P1-5: 订单撮合增强 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sortOrderBookByPriority,
  computePartialFill,
  createRemainderOrder,
  checkOrderTrigger,
  OrderTriggerResult,
  DEFAULT_ORDER_MATCHING_CONFIG,
  type EnhancedOrderBookEntry,
  type PartialFillResult,
} from '@/lib/quant/execution/order-matching';
import type { Order } from '@/lib/quant/types';

function makeOrder(overrides: Partial<Order> & { code?: string } = {}): Order {
  return {
    id: overrides.id || `test-${Date.now()}-${Math.random()}`,
    code: overrides.code || '600519',
    direction: overrides.direction || 'long',
    type: overrides.type || 'limit',
    price: overrides.price ?? 100,
    volume: overrides.volume ?? 1000,
    filledVolume: overrides.filledVolume ?? 0,
    status: overrides.status || 'pending',
    source: overrides.source || 'manual',
    timestamp: overrides.timestamp || Date.now(),
  };
}

function makeEntry(overrides: Partial<EnhancedOrderBookEntry> = {}): EnhancedOrderBookEntry {
  return {
    order: overrides.order || makeOrder(),
    queueRounds: overrides.queueRounds ?? 0,
    limitPrice: overrides.limitPrice,
    isStopOrder: overrides.isStopOrder ?? false,
  };
}

// ==================== 优先级排序 ====================

test('sortOrderBookByPriority: 止损单排在最前', () => {
  const entries: EnhancedOrderBookEntry[] = [
    makeEntry({ isStopOrder: false, limitPrice: 100 }),
    makeEntry({ isStopOrder: true }),
    makeEntry({ isStopOrder: false, limitPrice: 90 }),
  ];
  const sorted = sortOrderBookByPriority(entries);
  assert.equal(sorted[0].isStopOrder, true);
});

test('sortOrderBookByPriority: 买入限价单按价格降序', () => {
  const entries: EnhancedOrderBookEntry[] = [
    makeEntry({ order: makeOrder({ direction: 'long' }), limitPrice: 100 }),
    makeEntry({ order: makeOrder({ direction: 'long' }), limitPrice: 105 }),
    makeEntry({ order: makeOrder({ direction: 'long' }), limitPrice: 95 }),
  ];
  const sorted = sortOrderBookByPriority(entries);
  assert.equal(sorted[0].limitPrice, 105);
  assert.equal(sorted[1].limitPrice, 100);
  assert.equal(sorted[2].limitPrice, 95);
});

test('sortOrderBookByPriority: 卖出限价单按价格升序', () => {
  const entries: EnhancedOrderBookEntry[] = [
    makeEntry({ order: makeOrder({ direction: 'short' }), limitPrice: 100 }),
    makeEntry({ order: makeOrder({ direction: 'short' }), limitPrice: 95 }),
    makeEntry({ order: makeOrder({ direction: 'short' }), limitPrice: 105 }),
  ];
  const sorted = sortOrderBookByPriority(entries);
  assert.equal(sorted[0].limitPrice, 95);
  assert.equal(sorted[1].limitPrice, 100);
  assert.equal(sorted[2].limitPrice, 105);
});

test('sortOrderBookByPriority: 同价格按时间FIFO', () => {
  const entries: EnhancedOrderBookEntry[] = [
    makeEntry({ order: makeOrder({ timestamp: 200 }), limitPrice: 100 }),
    makeEntry({ order: makeOrder({ timestamp: 100 }), limitPrice: 100 }),
    makeEntry({ order: makeOrder({ timestamp: 150 }), limitPrice: 100 }),
  ];
  const sorted = sortOrderBookByPriority(entries);
  assert.equal(sorted[0].order.timestamp, 100);
  assert.equal(sorted[1].order.timestamp, 150);
  assert.equal(sorted[2].order.timestamp, 200);
});

test('sortOrderBookByPriority: 止损+限价+市价混合排序', () => {
  const entries: EnhancedOrderBookEntry[] = [
    makeEntry({ limitPrice: 100 }),                       // 限价
    makeEntry({}),                                         // 市价（无limitPrice）
    makeEntry({ isStopOrder: true, limitPrice: 100 }),     // 止损
    makeEntry({ limitPrice: 105 }),                        // 限价
  ];
  const sorted = sortOrderBookByPriority(entries);
  assert.equal(sorted[0].isStopOrder, true);  // 止损第一
  assert.equal(sorted[1].limitPrice, 105);    // 限价高优先
  assert.equal(sorted[2].limitPrice, 100);    // 限价低
  assert.equal(sorted[3].limitPrice, undefined); // 市价最后
});

// ==================== 部分成交 ====================

test('computePartialFill: 小单全量成交', () => {
  const order = makeOrder({ volume: 100 });
  const dailyVolume = 100000; // 5% = 5000 > 100
  const result = computePartialFill(order, dailyVolume);
  assert.equal(result.filledShares, 100);
  assert.equal(result.remainingShares, 0);
  assert.equal(result.fullyFilled, true);
  assert.equal(result.isPartial, false);
});

test('computePartialFill: 大单部分成交', () => {
  const order = makeOrder({ volume: 10000 });
  const dailyVolume = 100000; // 5% = 5000 < 10000
  const result = computePartialFill(order, dailyVolume);
  assert.equal(result.filledShares, 5000);
  assert.equal(result.remainingShares, 5000);
  assert.equal(result.fullyFilled, false);
  assert.equal(result.isPartial, true);
});

test('computePartialFill: 止损单不分片', () => {
  const order = makeOrder({ volume: 50000 });
  (order as any).isStopOrder = true;
  const dailyVolume = 100000; // 5% = 5000
  const result = computePartialFill(order, dailyVolume);
  assert.equal(result.filledShares, 50000); // 全量
  assert.equal(result.fullyFilled, true);
});

test('computePartialFill: 已部分成交的订单继续分片', () => {
  const order = makeOrder({ volume: 20000, filledVolume: 5000 }); // 剩余 15000
  const dailyVolume = 100000; // 5% = 5000
  const result = computePartialFill(order, dailyVolume);
  assert.equal(result.filledShares, 5000);
  assert.equal(result.remainingShares, 10000);
});

test('computePartialFill: 零成交量时用最小成交股数', () => {
  const order = makeOrder({ volume: 50 });
  const dailyVolume = 0; // 无成交
  const result = computePartialFill(order, dailyVolume);
  // max(0*0.05, 100) = 100 >= 50, 全量
  assert.equal(result.filledShares, 50);
  assert.equal(result.fullyFilled, true);
});

test('computePartialFill: 成交量极小', () => {
  const order = makeOrder({ volume: 1000 });
  const dailyVolume = 100; // 5% = 5 < minFill=100, so use 100
  const result = computePartialFill(order, dailyVolume);
  assert.equal(result.filledShares, 100);
  assert.equal(result.remainingShares, 900);
  assert.equal(result.isPartial, true);
});

test('computePartialFill: 自定义 participation rate', () => {
  const order = makeOrder({ volume: 10000 });
  const dailyVolume = 100000;
  const result = computePartialFill(order, dailyVolume, {
    ...DEFAULT_ORDER_MATCHING_CONFIG,
    participationRate: 0.10, // 10%
  });
  assert.equal(result.filledShares, 10000); // 10% = 10000, 刚好全量
  assert.equal(result.fullyFilled, true);
});

// ==================== 剩余订单创建 ====================

test('createRemainderOrder: 正确拆分剩余', () => {
  const order = makeOrder({ id: 'order-1', volume: 10000, filledVolume: 5000 });
  const remainder = createRemainderOrder(order, 3000);
  assert.equal(remainder.volume, 7000);       // 剩余 10000-3000
  assert.equal(remainder.filledVolume, 0);
  assert.equal(remainder.status, 'pending');
  assert.notEqual(remainder.id, 'order-1');  // 新ID
});

// ==================== 订单触发检查 ====================

test('checkOrderTrigger: 买入限价单价格触发', () => {
  const entry = makeEntry({
    order: makeOrder({ direction: 'long', price: 100 }),
    limitPrice: 100,
  });
  // 当前价 = 99 <= limit 100 → 触发
  assert.equal(checkOrderTrigger(entry, 99), OrderTriggerResult.TRIGGERED);
  // 当前价 = 101 > limit 100 → 不触发
  assert.equal(checkOrderTrigger(entry, 101), OrderTriggerResult.NOT_TRIGGERED);
});

test('checkOrderTrigger: 卖出限价单价格触发', () => {
  const entry = makeEntry({
    order: makeOrder({ direction: 'short', price: 100 }),
    limitPrice: 100,
  });
  // 当前价 = 101 >= limit 100 → 触发
  assert.equal(checkOrderTrigger(entry, 101), OrderTriggerResult.TRIGGERED);
  // 当前价 = 99 < limit 100 → 不触发
  assert.equal(checkOrderTrigger(entry, 99), OrderTriggerResult.NOT_TRIGGERED);
});

test('checkOrderTrigger: 市价单立即触发', () => {
  const entry = makeEntry({
    order: makeOrder({ direction: 'long' }),
    limitPrice: undefined,  // 无限价
  });
  assert.equal(checkOrderTrigger(entry, 9999), OrderTriggerResult.TRIGGERED);
});

test('checkOrderTrigger: 超时淘汰', () => {
  const entry = makeEntry({
    order: makeOrder({ direction: 'long', price: 100 }),
    limitPrice: 100,
    queueRounds: DEFAULT_ORDER_MATCHING_CONFIG.maxQueueRounds + 1,
  });
  assert.equal(checkOrderTrigger(entry, 50), OrderTriggerResult.QUEUE_TIMEOUT);
});

test('OrderTriggerResult 枚举值正确', () => {
  assert.equal(OrderTriggerResult.TRIGGERED, 'triggered');
  assert.equal(OrderTriggerResult.NOT_TRIGGERED, 'not_triggered');
  assert.equal(OrderTriggerResult.EXPIRED, 'expired');
  assert.equal(OrderTriggerResult.QUEUE_TIMEOUT, 'queue_timeout');
});
