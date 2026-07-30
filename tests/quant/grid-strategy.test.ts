/**
 * P1-6: 网格交易策略 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GridStrategy, createGridState, backtestGrid, DEFAULT_GRID_CONFIG } from '@/lib/quant/strategies/grid-strategy';
import type { KBar, Signal } from '@/lib/quant/types';

function makeBar(close: number, code = '600519', ts = Date.now()): KBar {
  return {
    code,
    timestamp: ts,
    open: close,
    high: close * 1.01,
    low: close * 0.99,
    close,
    volume: 10000,
    amount: close * 10000,
  };
}

test('GridStrategy: 首次K线不产生信号（初始化）', () => {
  const strategy = new GridStrategy();
  const bar = makeBar(100);
  const signal = strategy.onBar(bar);
  assert.equal(signal, null);
  assert.equal(strategy.getState().initialized, true);
  assert.equal(strategy.getState().avgCost, 100);
});

test('GridStrategy: 价格不变不产生信号', () => {
  const strategy = new GridStrategy();
  strategy.onBar(makeBar(100)); // 初始化
  const signal = strategy.onBar(makeBar(100));
  assert.equal(signal, null);
});

test('GridStrategy: 下跌2%触发买入', () => {
  const strategy = new GridStrategy({ gridSpacing: 0.02 });
  strategy.onBar(makeBar(100)); // 初始化
  const signal = strategy.onBar(makeBar(98)); // 跌2%
  assert.ok(signal);
  assert.equal(signal!.direction, 'long');
  assert.ok(signal!.reason!.includes('网格买入'));
  assert.equal(strategy.getState().currentVolume, 100); // gridVolume
});

test('GridStrategy: 小幅波动不触发（< gridSpacing）', () => {
  const strategy = new GridStrategy({ gridSpacing: 0.02 });
  strategy.onBar(makeBar(100));
  const signal = strategy.onBar(makeBar(99)); // 跌1%
  assert.equal(signal, null);
});

test('GridStrategy: 上涨触发卖出', () => {
  const strategy = new GridStrategy({ gridSpacing: 0.02 });
  strategy.onBar(makeBar(100)); // 初始化
  strategy.onBar(makeBar(98));  // 买入 level 1
  assert.equal(strategy.getState().currentVolume, 100);

  // 价格回到基准之上（101 > 100 base，deviation > 0），gridIndex=0 < lastGridIndex=1 → 卖出
  const sellSignal = strategy.onBar(makeBar(101));
  assert.ok(sellSignal);
  assert.equal(sellSignal!.direction, 'short');
  assert.ok(sellSignal!.reason!.includes('网格卖出'));
  assert.equal(strategy.getState().currentVolume, 0); // 清仓
});

test('GridStrategy: 多次网格触发累计持仓', () => {
  const strategy = new GridStrategy({ gridSpacing: 0.02, maxGridLevels: 5 });
  strategy.onBar(makeBar(100)); // init
  strategy.onBar(makeBar(98));  // level 1 buy
  assert.equal(strategy.getState().currentVolume, 100);

  // 再跌2%（从base 100跌到96 = level 2）
  strategy.onBar(makeBar(96));
  assert.equal(strategy.getState().currentVolume, 200);
});

test('GridStrategy: 最大持仓限制', () => {
  const strategy = new GridStrategy({
    gridSpacing: 0.02,
    gridVolume: 1000,
    maxPositionVolume: 2000, // 最大2000
  });
  strategy.onBar(makeBar(100)); // init
  strategy.onBar(makeBar(98));  // buy 1000
  assert.equal(strategy.getState().currentVolume, 1000);
  // 再跌2%
  const s2 = strategy.onBar(makeBar(96));
  assert.ok(s2);
  assert.equal(strategy.getState().currentVolume, 2000); // 达到上限

  // 再跌不买
  const s3 = strategy.onBar(makeBar(94));
  assert.ok(strategy.getState().currentVolume <= 2000);
});

test('GridStrategy: 移动止损触发', () => {
  const strategy = new GridStrategy({ trailingStopPct: 0.07 });
  strategy.onBar(makeBar(100)); // init: avgCost=100, highestPrice=100
  strategy.onBar(makeBar(98));  // buy level 1, highestPrice=100

  // 涨到 102（+2% from base, gridIndex=1 = lastGridIndex → 无信号，不触发网格卖出）
  // 但 highestPrice 更新为 102
  strategy.onBar(makeBar(102));

  // 从高点 102 回撤 7%: 102 * 0.93 = 94.86 → 触发止损
  const stopSignal = strategy.onBar(makeBar(94));
  assert.ok(stopSignal);
  assert.equal(stopSignal!.direction, 'short');
  assert.ok(stopSignal!.reason!.includes('止损'));
  assert.equal(strategy.getState().currentVolume, 0);
});

test('GridStrategy: 止损不触发（回撤不足）', () => {
  const strategy = new GridStrategy({ trailingStopPct: 0.07 });
  strategy.onBar(makeBar(100));
  strategy.onBar(makeBar(98)); // buy

  // 涨到 105
  strategy.onBar(makeBar(105));

  // 跌到 100（从高点回撤 4.8% < 7%）
  const s = strategy.onBar(makeBar(100));
  assert.equal(s, null); // 不触发（price=100 高于止损线 105*0.93=97.65）
});

test('GridStrategy: 金字塔加仓', () => {
  const strategy = new GridStrategy({
    gridSpacing: 0.02,
    pyramidMultiplier: 0.5,
    gridVolume: 100,
    maxGridLevels: 5,
  });
  strategy.onBar(makeBar(100)); // init

  // Level 1: 100 * 1.5^0 = 100（价格跌2%到98）
  strategy.onBar(makeBar(98));
  assert.equal(strategy.getState().currentVolume, 100);

  // Level 2: 100 * 1.5^1 = 150（价格跌4%到96）
  strategy.onBar(makeBar(96));
  assert.equal(strategy.getState().currentVolume, 250);
});

test('GridStrategy: getUnrealizedPnL 计算正确', () => {
  const strategy = new GridStrategy();
  strategy.onBar(makeBar(100));
  strategy.onBar(makeBar(98)); // buy at 98, volume 100
  // avgCost should be ~98, current price 98 → 0% PnL
  assert.equal(strategy.getUnrealizedPnLPct(98), 0);
  // price 100 → (100-98)/98 ~ 2.04%
  const pnlPct = strategy.getUnrealizedPnLPct(100);
  assert.ok(Math.abs(pnlPct - 0.0204) < 0.001);
  // amount: (100-98)*100 = 200
  assert.ok(Math.abs(strategy.getUnrealizedPnL(100) - 200) < 1);
});

test('GridStrategy: reset 状态正确', () => {
  const strategy = new GridStrategy();
  strategy.onBar(makeBar(100));
  strategy.onBar(makeBar(98));
  assert.equal(strategy.getState().currentVolume, 100);
  strategy.reset();
  const state = strategy.getState();
  assert.equal(state.currentVolume, 0);
  assert.equal(state.initialized, false);
});

test('GridStrategy: 空K线不报错', () => {
  const strategy = new GridStrategy();
  const emptyBar = { code: '600519', timestamp: Date.now(), open: 0, high: 0, low: 0, close: 0, volume: 0, amount: 0 };
  const signal = strategy.onBar(emptyBar);
  assert.equal(signal, null);
});

test('backtestGrid: 简单回测', () => {
  const bars: KBar[] = [
    makeBar(100, '600519', 1000),
    makeBar(98, '600519', 2000),  // 跌 2% → 买入 level 1
    makeBar(96, '600519', 3000),  // 跌 4% → 买入 level 2
    makeBar(102, '600519', 4000), // 涨超基准 → 卖出
    makeBar(104, '600519', 5000), // 继续涨 → 无持仓不卖
  ];
  const result = backtestGrid(bars, { gridSpacing: 0.02, gridVolume: 100 });
  assert.ok(result.buyTrades >= 2);
  assert.ok(result.totalTrades >= 3);
});

test('DEFAULT_GRID_CONFIG 默认值正确', () => {
  assert.equal(DEFAULT_GRID_CONFIG.gridSpacing, 0.02);
  assert.equal(DEFAULT_GRID_CONFIG.maxGridLevels, 5);
  assert.equal(DEFAULT_GRID_CONFIG.trailingStopPct, 0.07);
});

test('createGridState: 初始状态正确', () => {
  const state = createGridState();
  assert.equal(state.currentVolume, 0);
  assert.equal(state.initialized, false);
  assert.equal(state.avgCost, 0);
  assert.equal(state.basePrice, 0);
  assert.equal(state.lastGridIndex, 0);
});
