/**
 * v2 因子模型回测 API
 *
 * GET /api/stock/backtest?lookbackDays=20&topN=10&poolSize=240&longShort=true
 *
 * 返回：每日净值曲线 + long/long-short/沪深300 的累计收益/最大回撤/Sharpe/胜率
 */
import { NextRequest, NextResponse } from 'next/server';
import { runBacktest, type BacktestConfig } from '@/lib/quant/backtest/v2-factor-backtest';

// 结果缓存（5 分钟）
let resultCache: { data: any; ts: number; key: string } | null = null;
const CACHE_TTL = 5 * 60_000;

export async function GET(request: NextRequest) {
  const t0 = Date.now();
  const { searchParams } = new URL(request.url);
  const lookbackDays = Math.min(Math.max(parseInt(searchParams.get('lookbackDays') || '20'), 5), 120);
  const topN = Math.min(Math.max(parseInt(searchParams.get('topN') || '10'), 3), 30);
  const poolSize = Math.min(Math.max(parseInt(searchParams.get('poolSize') || '240'), 20), 300);
  const longShort = searchParams.get('longShort') !== 'false';

  const config: BacktestConfig = {
    lookbackDays,
    topN,
    rebalanceDays: 1,
    benchmark: '000300.SH',
    poolSize,
    longShort,
  };

  const key = JSON.stringify(config);
  if (resultCache && resultCache.key === key && Date.now() - resultCache.ts < CACHE_TTL) {
    return NextResponse.json({ ...resultCache.data, _cache: 'hit', _ms: Date.now() - t0 });
  }

  try {
    const result = await runBacktest(config);
    resultCache = { data: result, ts: Date.now(), key };
    return NextResponse.json({ ...result, _cache: 'miss', _ms: Date.now() - t0 });
  } catch (e: any) {
    console.error('[Backtest] error:', e);
    return NextResponse.json({ success: false, error: e.message || '回测失败' }, { status: 500 });
  }
}
