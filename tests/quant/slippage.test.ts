/**
 * 滑点+手续费模型测试
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

interface KBar {
  code: string;
  timestamp: number;
  open: number; high: number; low: number; close: number;
  volume: number; amount: number;
}

interface BacktestConfig {
  lookbackDays: number; topN: number; rebalanceDays: number;
  benchmark: string; poolSize: number; longShort: boolean;
  slippageBps?: number; commissionPct?: number;
}

const DEFAULT_SLIPPAGE_BPS = 10;
const DEFAULT_COMMISSION_PCT = 0.00075;

function computeAvgReturn(
  allKlines: Map<string, KBar[]>,
  codes: string[],
  date: string,
  nextDate: string,
  config?: BacktestConfig,
  isRebalanceDay?: boolean
): number {
  if (codes.length === 0) return 0;
  const slippage = (config?.slippageBps ?? DEFAULT_SLIPPAGE_BPS) / 10000;
  const commission = config?.commissionPct ?? DEFAULT_COMMISSION_PCT;
  let sumRet = 0, count = 0;
  for (const code of codes) {
    const bars = allKlines.get(code);
    if (!bars) continue;
    const todayBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === date);
    const nextBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === nextDate);
    if (!todayBar || !nextBar || todayBar.close === 0) continue;
    let ret: number;
    if (isRebalanceDay) {
      const buyPrice = todayBar.close * (1 + slippage);
      const sellPrice = nextBar.close * (1 - slippage);
      const buyCost = buyPrice * commission;
      const sellCost = nextBar.close * commission;
      ret = (sellPrice - buyPrice - buyCost - sellCost) / buyPrice;
    } else {
      ret = (nextBar.close - todayBar.close) / todayBar.close;
    }
    sumRet += ret;
    count++;
  }
  return count > 0 ? sumRet / count : 0;
}

function makeDate(d: string) {
  return Date.parse(d + 'T00:00:00Z');
}

function makeBars(closePrices: number[]): KBar[] {
  return closePrices.map((c, i) => ({
    code: 'test.SH',
    timestamp: makeDate(`2026-01-${String(i + 1).padStart(2, '0')}`),
    open: c, high: c + 1, low: c - 1, close: c,
    volume: 1000000, amount: c * 1000000,
  }));
}

describe('computeAvgReturn', () => {
  it('无滑点手续费时返回原始收益', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 105]));
    const ret = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 0, commissionPct: 0 } as any, true);
    assert.equal(ret, 0.05);
  });

  it('默认滑点扣减收益', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 105]));
    const ret = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 10, commissionPct: 0.00075 } as any, true);
    assert.ok(ret < 0.05, `ret=${ret} < 0.05`);
    assert.ok(ret > 0.03, `ret=${ret} > 0.03`);
  });

  it('下跌时滑点放大亏损', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 95]));
    // 调仓日有成本
    const costRet = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 10, commissionPct: 0.00075 } as any, true);
    assert.ok(costRet < -0.05, `costRet=${costRet} < -0.05`);
  });

  it('非调仓日不扣交易成本', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 105]));
    const ret = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 10, commissionPct: 0.00075 } as any, false);
    assert.equal(ret, 0.05);
  });

  it('零成本调仓日与非调仓日一致', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 105]));
    const r1 = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 0, commissionPct: 0 } as any, true);
    const r2 = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', {}, false);
    assert.equal(r1, r2);
  });

  it('空列表返回 0', () => {
    const ret = computeAvgReturn(new Map(), [], '2026-01-01', '2026-01-02');
    assert.equal(ret, 0);
  });

  it('高滑点大幅扣减收益', () => {
    const map = new Map<string, KBar[]>();
    map.set('test.SH', makeBars([100, 108]));
    const rawRet = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', {}, false);
    assert.equal(rawRet, 0.08);
    const costRet = computeAvgReturn(map, ['test.SH'], '2026-01-01', '2026-01-02', { slippageBps: 50, commissionPct: 0.001 } as any, true);
    assert.ok(costRet < 0.07, `costRet=${costRet} < 0.07 (50bps滑点+0.1%手续费)`);
  });

  it('多只股票等权平均（浮点精度）', () => {
    const map = new Map<string, KBar[]>();
    map.set('A.SH', makeBars([100, 110]));
    map.set('B.SH', makeBars([100, 105]));
    const ret = computeAvgReturn(map, ['A.SH', 'B.SH'], '2026-01-01', '2026-01-02');
    assert.ok(Math.abs(ret - 0.075) < 0.00001, `ret=${ret} ≈ 0.075`);
  });

  it('多只股票含滑点平均', () => {
    const map = new Map<string, KBar[]>();
    map.set('A.SH', makeBars([100, 110]));
    map.set('B.SH', makeBars([100, 105]));
    const ret = computeAvgReturn(map, ['A.SH', 'B.SH'], '2026-01-01', '2026-01-02', { slippageBps: 10, commissionPct: 0.00075 } as any, true);
    assert.ok(ret < 0.075, `ret=${ret} < 0.075`);
  });
});
