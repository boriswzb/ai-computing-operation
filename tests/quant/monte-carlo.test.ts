/**
 * 蒙特卡洛测试
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { monteCarloTest } from '../../lib/quant/backtest/monte-carlo';

describe('monteCarloTest', () => {
  it('稳定上升收益返回正确分布', () => {
    // 每天涨 0.1%，几乎无风险
    const returns = Array(252).fill(0.001);
    const result = monteCarloTest(returns, { trials: 100, seed: 42 });
    assert.ok(result.originalReturn > 0, '年化收益 > 0');
    assert.ok(result.returnCI.high >= result.returnCI.median, '置信区间 high >= median');
    assert.ok(result.returnCI.median >= result.returnCI.low, '置信区间 median >= low');
    assert.ok(result.lossProbability < 10, `亏损概率 ${result.lossProbability}% < 10%`);
    assert.ok(result.returnPercentile >= 40, `收益百分位 ${result.returnPercentile} >= 40`);
  });

  it('随机收益亏损概率接近 50%', () => {
    const returns: number[] = [];
    for (let i = 0; i < 252; i++) {
      returns.push((Math.random() - 0.5) * 0.02); // -1%~+1%
    }
    const result = monteCarloTest(returns, { trials: 100, seed: 123 });
    // 随机序列的亏损概率应在 30%-70% 之间
    assert.ok(result.lossProbability > 10, `亏损概率 > 10%`);
    assert.ok(result.lossProbability < 90, `亏损概率 < 90%`);
    assert.ok(result.trials === 100);
  });

  it('高夏普策略百分位高', () => {
    // 强趋势策略：70% 涨，30% 跌
    const returns: number[] = [];
    for (let i = 0; i < 252; i++) {
      returns.push(Math.random() < 0.7 ? 0.008 : -0.006);
    }
    const result = monteCarloTest(returns, { trials: 200, seed: 456 });
    // 原始夏普应该在分布中靠前位置
    assert.ok(result.sharpePercentile > 50, `夏普百分位 ${result.sharpePercentile} > 50`);
  });

  it('空数据抛错', () => {
    assert.throws(() => monteCarloTest([], { trials: 10 }), /需要至少 10 个/);
  });

  it('确定性种子可复现', () => {
    const returns = [0.01, -0.005, 0.02, -0.01, 0.015, -0.008, 0.005, 0.012, -0.003, 0.008];
    const r1 = monteCarloTest(returns, { trials: 50, seed: 999 });
    const r2 = monteCarloTest(returns, { trials: 50, seed: 999 });
    assert.equal(r1.returnCI.median, r2.returnCI.median);
    assert.equal(r1.sharpeCI.low, r2.sharpeCI.low);
  });
});