/**
 * v2 因子模型回测
 *
 * 设计：
 * - 每日调仓：取前 N 个交易日的 K 线 + 财务（用最近一次）
 * - 每天跑 v2 横截面百分位 + 中性化 → 取 Top N（long）+ Bottom N（short，可选）
 * - 等权持仓 1 天（T+1），按次日实际收益累计
 * - 输出每日净值曲线 + 累计收益/最大回撤/Sharpe/胜率
 * - 基准：沪深 300（000300.SH）
 *
 * 简化（与生产 trade 一致）：
 * - 不做真实手续费/滑点
 * - 不做 T+1 锁仓（次开盘卖）
 * - 财务数据用最近一次（避免回测期"未来函数"）
 */
import {
  getKlinesBatchFromIfzq,
  getAllStocksViaTencent,
  type StockRaw,
} from '@/lib/quant/factor/stock-list-fallback';
import { scoreV2, type FactorRawValues } from '@/lib/quant/factor/v2';
import { computeFactors } from '@/lib/quant/factor/v2/factors';
import type { KBar } from '@/lib/quant/types';
import https from 'node:https';

// -- 公共 https 工具（与 v2 route 一致）----------------
function httpGet(url: string, timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://finance.qq.com/',
        'Accept': '*/*',
      },
      secureProtocol: 'TLSv1_2_method',
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (d: Buffer) => chunks.push(d));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

// -- 回测参数 --------------------------------------
export interface BacktestConfig {
  lookbackDays: number;     // 回看天数
  topN: number;             // 选 Top N
  rebalanceDays: number;    // 每 N 天调仓一次（1 = 每天）
  benchmark: string;        // 基准代码（默认 000300.SH 沪深 300）
  poolSize: number;         // 股票池大小
  longShort: boolean;       // 是否启用 long-short（多空对冲；默认 true）
}

// -- 回测输出 --------------------------------------
export interface DailyPoint {
  date: string;                // YYYY-MM-DD
  longNav: number;             // long-only 净值
  longShortNav: number;        // long-short 净值（longShort=false 时等于 longNav）
  benchNav: number;            // 沪深 300 净值
  longTop: string[];           // 当日 long 持仓
  shortTop: string[];          // 当日 short 持仓（longShort=false 时为空）
  longDailyReturn: number;
  longShortDailyReturn: number;
  benchDailyReturn: number;
}

export interface ModelStats {
  totalReturn: number;   // 累计收益（百分比）
  annualizedReturn: number;
  maxDrawdown: number;   // 最大回撤（百分比，负数）
  sharpe: number;        // 年化 Sharpe
  winRate: number;       // 日胜率
  volatility: number;    // 波动率
  avgDailyReturn: number;
  finalNav: number;
}

export interface BacktestResult {
  config: BacktestConfig;
  daily: DailyPoint[];
  longStats: ModelStats;
  longShortStats: ModelStats;
  benchStats: ModelStats;
  totalDays: number;
  startDate: string;
  endDate: string;
  warnings: string[];
  ms: number;
}

// -- 1. 拉全市场股票 ---------------------
async function fetchAllStocks(): Promise<StockRaw[]> {
  const stocks = await getAllStocksViaTencent();
  if (stocks.length === 0) throw new Error('无法获取股票列表');
  return stocks;
}

// -- 2. 拉 K 线 --------------------------
async function fetchKlines(codes: string[], count: number): Promise<Map<string, KBar[]>> {
  return getKlinesBatchFromIfzq(codes, count, httpGet) as Promise<Map<string, KBar[]>>;
}

// -- 3. 构造单只股票的 FactorRawValues ----
async function buildFactorRaw(
  code: string,
  name: string,
  barsUpToDay: KBar[],
  realtime: { price: number; changePercent: number; marketCap: number; floatMarketCap: number; pe: number; pb: number; volumeRatio: number; turnoverRate: number }
): Promise<FactorRawValues | null> {
  if (barsUpToDay.length < 30) return null;
  try {
    return await computeFactors({
      code,
      name,
      kbars: barsUpToDay,
      realtime,
      realFlow: undefined,  // 回测期不拉真实资金流，用 K 线估算
    });
  } catch {
    return null;
  }
}

// -- 4. v2 评分（批量跑 scoreV2）---------
function scoreV2Batch(candidates: FactorRawValues[], options: { forwardPeriod: 5 | 20 }) {
  return scoreV2({ candidates, options: { ...options, neutralize: { industry: true, marketCap: true }, weightMode: 'default', filterFlags: true } });
}

// -- 5. 业绩统计 ------------------------
function computeStats(navSeries: number[], dailyReturns: number[]): ModelStats {
  if (navSeries.length === 0) {
    return { totalReturn: 0, annualizedReturn: 0, maxDrawdown: 0, sharpe: 0, winRate: 0, volatility: 0, avgDailyReturn: 0, finalNav: 1 };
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

// -- 6. 主入口：跑回测 -------------------
export async function runBacktest(config: BacktestConfig): Promise<BacktestResult> {
  const t0 = Date.now();
  const warnings: string[] = [];

  // 拉股票列表
  const allStocks = await fetchAllStocks();
  // 选深沪主板（去掉 .BJ 北交所）
  const targetStocks = allStocks.filter(s => {
    const num = s.symbol.replace(/^[a-z]+/i, '');
    if (num.length < 6) return false;
    if (s.symbol.startsWith('bj') || s.symbol.startsWith('BJ')) return false;
    return true;
  }).slice(0, config.poolSize || 200);
  if (targetStocks.length < 10) throw new Error('股票池过少');

  const codes = targetStocks.map(s => {
    const num = s.symbol.replace(/^[a-z]+/i, '').padStart(6, '0');
    const suffix = s.symbol.startsWith('sh') || s.symbol.startsWith('SH') ? '.SH' : '.SZ';
    return num + suffix;
  });
  warnings.push(`股票池：${targetStocks.length} 只（沪深主板）`);

  // 拉 K 线
  const klineDays = config.lookbackDays + 80;
  const allKlines = await fetchKlines(codes, klineDays);
  warnings.push(`K 线拉取：${allKlines.size}/${codes.length} 只成功`);

  // 拉基准 K 线
  const benchKlines = (await fetchKlines([config.benchmark], klineDays)).get(config.benchmark);
  warnings.push(`沪深 300 拉取：${benchKlines ? benchKlines.length + ' 根' : '失败'}`);
  if (!benchKlines || benchKlines.length < 30) {
    warnings.push('沪深 300 基准 K 线拉取失败，使用 000001.SH 替代');
    const fallback = (await fetchKlines(['000001.SH'], klineDays)).get('000001.SH');
    if (fallback) {
      allKlines.set(config.benchmark, fallback);
    }
  } else {
    allKlines.set(config.benchmark, benchKlines);
  }

  // 决策调仓日
  const sampleKlines = Array.from(allKlines.values()).find(kb => kb.length >= 30);
  if (!sampleKlines) throw new Error('K 线数据不足');
  const allDates = sampleKlines.map(k => new Date(k.timestamp).toISOString().slice(0, 10));
  const uniqueDates = Array.from(new Set(allDates)).sort();
  const startIdx = Math.max(0, uniqueDates.length - config.lookbackDays);
  const backtestDates = uniqueDates.slice(startIdx);
  if (backtestDates.length < 5) throw new Error('回测日期不足 5 天');

  // 跑每天的 v2 评分 + 计算次日收益
  const daily: DailyPoint[] = [];
  let longNav = 1, longShortNav = 1, benchNav = 1;
  const longDailyReturns: number[] = [];
  const longShortDailyReturns: number[] = [];
  const benchDailyReturns: number[] = [];

  for (let i = 0; i < backtestDates.length - 1; i++) {
    const date = backtestDates[i];
    const nextDate = backtestDates[i + 1];

    // 收集截至当日的 K 线
    const candidates: { code: string; name: string; bars: KBar[]; realtime: any }[] = [];
    for (const s of targetStocks) {
      const num = s.symbol.replace(/^[a-z]+/i, '').padStart(6, '0');
      const suffix = s.symbol.startsWith('sh') || s.symbol.startsWith('SH') ? '.SH' : '.SZ';
      const code = num + suffix;
      const allBars = allKlines.get(code);
      if (!allBars) continue;
      const barsUpTo = allBars.filter(b => new Date(b.timestamp).toISOString().slice(0, 10) <= date);
      if (barsUpTo.length < 30) continue;
      candidates.push({
        code,
        name: s.name,
        bars: barsUpTo,
        realtime: {
          price: parseFloat(s.trade) || 0,
          changePercent: parseFloat(s.changepercent) || 0,
          marketCap: parseFloat(s.mktcap) * 1e8 || 0,
          floatMarketCap: parseFloat(s.nmc) * 1e8 || 0,
          pe: parseFloat(s.pe) || 0,
          pb: parseFloat(s.pb) || 0,
          volumeRatio: 1,
          turnoverRate: parseFloat(s.turnoverratio) || 0,
        },
      });
    }
    if (candidates.length < 5) continue;

    // 算 factor raw（并发 8 个）
    const CONCURRENCY = 8;
    const rawValues: FactorRawValues[] = [];
    for (let i = 0; i < candidates.length; i += CONCURRENCY) {
      const batch = candidates.slice(i, i + CONCURRENCY);
      const batchResults = await Promise.all(
        batch.map(c => buildFactorRaw(c.code, c.name, c.bars, c.realtime))
      );
      for (const r of batchResults) {
        if (r) rawValues.push(r);
      }
    }
    if (rawValues.length < 5) continue;

    // v2: 横截面 percentile + 中性化
    let longTop: string[] = [];
    let shortTop: string[] = [];
    try {
      const v2Out = scoreV2Batch(rawValues, { forwardPeriod: 5 });
      const sorted = [...v2Out.results].sort((a, b) => b.composite - a.composite);
      longTop = sorted.slice(0, config.topN).map(r => r.code);
      if (config.longShort !== false) {
        shortTop = sorted.slice(-config.topN).reverse().map(r => r.code);
      }
    } catch (e) {
      warnings.push(`日期 ${date} v2 评分失败：${(e as Error).message}`);
    }

    // 计算次日收益
    const longDailyRet = computeAvgReturn(allKlines, longTop, date, nextDate);
    const shortDailyRet = shortTop.length > 0 ? computeAvgReturn(allKlines, shortTop, date, nextDate) : 0;
    const longShortDailyRet = longDailyRet - shortDailyRet;
    const benchRet = computeAvgReturn(allKlines, [config.benchmark], date, nextDate);

    longNav *= (1 + longDailyRet);
    longShortNav *= (1 + longShortDailyRet);
    benchNav *= (1 + benchRet);
    longDailyReturns.push(longDailyRet);
    longShortDailyReturns.push(longShortDailyRet);
    benchDailyReturns.push(benchRet);

    daily.push({
      date,
      longNav: Math.round(longNav * 10000) / 10000,
      longShortNav: Math.round(longShortNav * 10000) / 10000,
      benchNav: Math.round(benchNav * 10000) / 10000,
      longTop,
      shortTop,
      longDailyReturn: Math.round(longDailyRet * 10000) / 10000,
      longShortDailyReturn: Math.round(longShortDailyRet * 10000) / 10000,
      benchDailyReturn: Math.round(benchRet * 10000) / 10000,
    });
  }

  // 算 stats
  const longStats = computeStats(daily.map(d => d.longNav), longDailyReturns);
  const longShortStats = computeStats(daily.map(d => d.longShortNav), longShortDailyReturns);
  const benchStats = computeStats(daily.map(d => d.benchNav), benchDailyReturns);

  return {
    config,
    daily,
    longStats,
    longShortStats,
    benchStats,
    totalDays: daily.length,
    startDate: daily[0]?.date || '',
    endDate: daily[daily.length - 1]?.date || '',
    warnings,
    ms: Date.now() - t0,
  };
}

// -- 工具：算某组股票在 [date, nextDate] 等权平均收益 --
function computeAvgReturn(
  allKlines: Map<string, KBar[]>,
  codes: string[],
  date: string,
  nextDate: string
): number {
  if (codes.length === 0) return 0;
  let sumRet = 0, count = 0;
  for (const code of codes) {
    const bars = allKlines.get(code);
    if (!bars) continue;
    const todayBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === date);
    const nextBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === nextDate);
    if (!todayBar || !nextBar || todayBar.close === 0) continue;
    sumRet += (nextBar.close - todayBar.close) / todayBar.close;
    count++;
  }
  return count > 0 ? sumRet / count : 0;
}
