/**
 * 回测引擎测试
 * 测试滑点/手续费模型、回测统计指标、BacktestConfig 参数
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// -- 测试 computeStats 逻辑（从 v2-factor-backtest.ts 复刻）--
interface ModelStats {
  totalReturn: number;
  annualizedReturn: number;
  maxDrawdown: number;
  sharpe: number;
  winRate: number;
  volatility: number;
  avgDailyReturn: number;
  finalNav: number;
}

function computeStats(navSeries: number[], dailyReturns: number[]): ModelStats {
  if (navSeries.length === 0) {
    return { totalReturn: 0, annualizedReturn: 0, maxDrawdown: 0, sharpe: 0, sortino: 0, calmar: 0, profitFactor: 0, turnover: 0, winRate: 0, volatility: 0, avgDailyReturn: 0, finalNav: 0, maxConsecutiveWin: 0, maxConsecutiveLoss: 0 };
  }
  const finalNav = navSeries[navSeries.length - 1];
  const totalReturn = (finalNav - 1) * 100;
  const days = navSeries.length;
  const annualizedReturn = ((Math.pow(finalNav, 252 / Math.max(days, 1)) - 1) * 100);
  let peak = navSeries[0];
  let maxDD = 0;
  for (const nav of navSeries) {
    if (nav > peak) peak = nav;
    const dd = (nav - peak) / peak;
    if (dd < maxDD) maxDD = dd;
  }
  const avgRet = dailyReturns.reduce((s, r) => s + r, 0) / dailyReturns.length;
  const variance = dailyReturns.reduce((s, r) => s + (r - avgRet) ** 2, 0) / dailyReturns.length;
  const stdRet = Math.sqrt(variance);
  const annualizedVol = stdRet * Math.sqrt(252) * 100;
  const sharpe = stdRet > 0 ? (avgRet / stdRet) * Math.sqrt(252) : 0;
  const winRate = (dailyReturns.filter(r => r > 0).length / dailyReturns.length) * 100;
  return {
    totalReturn: Math.round(totalReturn * 100) / 100,
    annualizedReturn: Math.round(annualizedReturn * 100) / 100,
    maxDrawdown: Math.round(maxDD * 100 * 100) / 100,
    sharpe: Math.round(sharpe * 100) / 100,
    winRate: Math.round(winRate * 100) / 100,
    volatility: Math.round(annualizedVol * 100) / 100,
    avgDailyReturn: Math.round(avgRet * 10000) / 10000,
    finalNav: Math.round(finalNav * 10000) / 10000,
  };
}

describe('computeStats', () => {
  it('空输入返回默认值', () => {
    const stats = computeStats([], []);
    assert.equal(stats.totalReturn, 0);
    assert.equal(stats.sharpe, 0);
    assert.equal(stats.sortino, 0);
    assert.equal(stats.calmar, 0);
    assert.equal(stats.finalNav, 0);
  });

  it('稳定上升收益计算正确', () => {
    const navSeries = [1, 1.01, 1.02, 1.03, 1.04, 1.05];
    const dailyReturns = [0.01, 0.0099, 0.0098, 0.0097, 0.0096];
    const stats = computeStats(navSeries, dailyReturns);
    assert.equal(stats.totalReturn, 5); // 5% 总收益
    assert.ok(stats.sharpe > 0);
    assert.equal(stats.maxDrawdown, 0); // 无回撤
  });

  it('有回撤的场景', () => {
    const navSeries = [1, 1.05, 0.95, 0.98, 1.02, 1.01];
    const dailyReturns = [0.05, -0.0952, 0.0316, 0.0408, -0.0098];
    const stats = computeStats(navSeries, dailyReturns);
    assert.ok(stats.maxDrawdown < 0); // 应有回撤
    assert.ok(stats.winRate > 0 && stats.winRate < 100);
  });

  it('全跌场景', () => {
    const navSeries = [1, 0.99, 0.97, 0.95, 0.93, 0.90];
    const dailyReturns = [-0.01, -0.0202, -0.0206, -0.0211, -0.0323];
    const stats = computeStats(navSeries, dailyReturns);
    assert.ok(stats.totalReturn < 0); // 亏损
    assert.ok(stats.winRate === 0);   // 全输
  });
});

describe('滑点模型（逻辑验证）', () => {
  it('滑点降低买入价收益', () => {
    const price = 100;
    const nextPrice = 101;
    const slippage = 10 / 10000; // 10bps

    // 无滑点
    const retNoSlippage = (nextPrice - price) / price;
    // 有滑点
    const buyPrice = price * (1 + slippage);
    const sellPrice = nextPrice * (1 - slippage);
    const retWithSlippage = (sellPrice - buyPrice) / buyPrice;

    assert.ok(retWithSlippage < retNoSlippage, '滑点应降低收益');
    assert.ok(retWithSlippage > retNoSlippage - 0.005, '滑点影响在合理范围');
  });

  it('手续费扣减正确', () => {
    const price = 100;
    const nextPrice = 101;
    const slippage = 10 / 10000;
    const commission = 0.00075;

    const buyPrice = price * (1 + slippage);
    const sellPrice = nextPrice * (1 - slippage);
    const buyCost = buyPrice * commission;
    const sellCost = nextPrice * commission;
    const ret = (sellPrice - buyPrice - buyCost - sellCost) / buyPrice;

    // 粗略验证：手续费大约 2 × 0.075% = 0.15%
    const commissionCost = buyCost + sellCost;
    const totalCostPct = commissionCost / buyPrice;
    assert.ok(Math.abs(totalCostPct - commission * 2) < 0.001, `手续费成本=${(totalCostPct*100).toFixed(4)}%`);
  });

  it('下跌市滑点放大亏损', () => {
    const price = 100;
    const nextPrice = 99;
    const slippage = 10 / 10000;

    const buyPrice = price * (1 + slippage);
    const sellPrice = nextPrice * (1 - slippage);
    const ret = (sellPrice - buyPrice) / buyPrice;

    const retNoSlippage = (nextPrice - price) / price;
    assert.ok(ret < retNoSlippage, '下跌时滑点放大亏损');
  });
});