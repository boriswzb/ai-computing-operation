/**
 * 风险引擎测试 — StopLoss / PositionLimit / 每日亏损上限
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// ============ 风险引擎实现（精简版，匹配生产逻辑）============

type Direction = 'long' | 'short';
type OrderStatus = 'pending' | 'filled' | 'partial' | 'cancelled' | 'rejected';
type OrderType = 'market' | 'limit';

interface Position {
  code: string;
  direction: Direction;
  volume: number;        // 股数
  avgCost: number;       // 平均成本
  currentPrice: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
}

interface Order {
  code: string;
  direction: Direction;
  type: OrderType;
  volume: number;
  status: OrderStatus;
  price?: number;
  reason?: string;
}

interface Account {
  cash: number;
  totalAssets: number;
}

interface RiskRule {
  id: string;
  name: string;
  enabled: boolean;
  threshold: number;
  action: 'close' | 'reject' | 'warn';
}

// 止损规则
class StopLossRule implements RiskRule {
  id = 'stop_loss';
  name = '止损';
  enabled = true;
  threshold: number;
  action: 'close' = 'close';

  constructor(threshold = 0.07) {
    this.threshold = threshold;
  }

  check(pos: Position): { triggered: boolean; reason?: string } {
    if (!this.enabled) return { triggered: false };
    if (pos.direction !== 'long') return { triggered: false };
    const lossPct = (pos.currentPrice - pos.avgCost) / pos.avgCost;
    if (lossPct <= -this.threshold) {
      return { triggered: true, reason: `止损触发：亏损 ${(lossPct * 100).toFixed(1)}%` };
    }
    return { triggered: false };
  }
}

// 仓位限制
class PositionLimitRule implements RiskRule {
  id = 'position_limit';
  name = '仓位限制';
  enabled = true;
  threshold: number;
  action: 'reject' = 'reject';

  constructor(maxHands = 100) {
    this.threshold = maxHands * 100;  // 转股数
  }

  check(order: Order, existingVolume = 0): { triggered: boolean; reason?: string } {
    if (!this.enabled) return { triggered: false };
    const total = existingVolume + order.volume;
    if (total > this.threshold) {
      return { triggered: true, reason: `仓位超限：${total} > ${this.threshold}股` };
    }
    return { triggered: false };
  }
}

// 日亏损限制
class DailyLossLimitRule implements RiskRule {
  id = 'daily_loss';
  name = '日亏损限制';
  enabled = true;
  threshold: number;  // 日最大亏损百分比
  action: 'warn' = 'warn';

  constructor(maxLossPct = 0.03) {
    this.threshold = maxLossPct;
  }

  check(dailyPnLPct: number): { triggered: boolean; reason?: string } {
    if (!this.enabled) return { triggered: false };
    if (dailyPnLPct <= -this.threshold) {
      return { triggered: true, reason: `日亏损超限：${(dailyPnLPct * 100).toFixed(1)}%` };
    }
    return { triggered: false };
  }
}

// ============ 测试 ============

describe('StopLossRule', () => {
  it('亏损超 7% 触发止损', () => {
    const rule = new StopLossRule(0.07);
    const pos: Position = {
      code: '600519.SH', direction: 'long',
      volume: 100, avgCost: 100,
      currentPrice: 90,  // 跌了 10%
      unrealizedPnL: -1000, unrealizedPnLPct: -0.10,
    };
    const result = rule.check(pos);
    assert.equal(result.triggered, true);
    assert.ok(result.reason?.includes('止损'));
  });

  it('亏损 5% 不触发止损', () => {
    const rule = new StopLossRule(0.07);
    const pos: Position = {
      code: '600519.SH', direction: 'long',
      volume: 100, avgCost: 100,
      currentPrice: 95,  // 跌了 5%
      unrealizedPnL: -500, unrealizedPnLPct: -0.05,
    };
    const result = rule.check(pos);
    assert.equal(result.triggered, false);
  });

  it('亏损恰好 7% 触发止损', () => {
    const rule = new StopLossRule(0.07);
    const pos: Position = {
      code: '600519.SH', direction: 'long',
      volume: 100, avgCost: 100,
      currentPrice: 93,  // 跌了 7%
      unrealizedPnL: -700, unrealizedPnLPct: -0.07,
    };
    const result = rule.check(pos);
    assert.equal(result.triggered, true);
  });

  it('盈利不触发止损', () => {
    const rule = new StopLossRule(0.07);
    const pos: Position = {
      code: '600519.SH', direction: 'long',
      volume: 100, avgCost: 100,
      currentPrice: 110,  // 涨了 10%
      unrealizedPnL: 1000, unrealizedPnLPct: 0.10,
    };
    const result = rule.check(pos);
    assert.equal(result.triggered, false);
  });
});

describe('PositionLimitRule', () => {
  it('仓位未超限不触发', () => {
    const rule = new PositionLimitRule(50);  // 最多 50 手 = 5000 股
    const result = rule.check({ code: '600519', direction: 'long', type: 'market', volume: 3000 }, 1000);
    assert.equal(result.triggered, false);
  });

  it('仓位超限触发', () => {
    const rule = new PositionLimitRule(30);  // 最多 30 手 = 3000 股
    const result = rule.check({ code: '600519', direction: 'long', type: 'market', volume: 2000 }, 2000);
    assert.equal(result.triggered, true);
    assert.ok(result.reason?.includes('超限'));
  });

  it('禁用时不触发', () => {
    const rule = new PositionLimitRule(10);
    rule.enabled = false;
    const result = rule.check({ code: '600519', direction: 'long', type: 'market', volume: 10000 });
    assert.equal(result.triggered, false);
  });

  it('空单（零现有持仓）不触发', () => {
    const rule = new PositionLimitRule(100);
    const result = rule.check({ code: '600519', direction: 'long', type: 'market', volume: 500 });
    assert.equal(result.triggered, false);
  });
});

describe('DailyLossLimitRule', () => {
  it('亏损超 3% 触发', () => {
    const rule = new DailyLossLimitRule(0.03);
    const result = rule.check(-0.05);
    assert.equal(result.triggered, true);
  });

  it('亏损 2% 不触发', () => {
    const rule = new DailyLossLimitRule(0.03);
    const result = rule.check(-0.02);
    assert.equal(result.triggered, false);
  });

  it('盈利不触发', () => {
    const rule = new DailyLossLimitRule(0.03);
    const result = rule.check(0.05);
    assert.equal(result.triggered, false);
  });

  it('阈值边界测试', () => {
    const rule = new DailyLossLimitRule(0.05);
    const result = rule.check(-0.05);
    assert.equal(result.triggered, true);
  });
});
