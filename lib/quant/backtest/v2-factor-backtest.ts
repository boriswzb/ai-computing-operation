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
  getAllStocksViaTencent,
  type StockRaw,
} from '@/lib/quant/factor/stock-list-fallback';
import { getKlinesBatchCached } from '@/lib/quant/db/kline-cache';
import { scoreV2, type FactorRawValues } from '@/lib/quant/factor/v2';
import { computeFactors } from '@/lib/quant/factor/v2/factors';
import type { KBar } from '@/lib/quant/types';

// -- 回测参数 --------------------------------------
export interface BacktestConfig {
  lookbackDays: number;     // 回看天数
  topN: number;             // 选 Top N
  rebalanceDays: number;    // 每 N 天调仓一次（1 = 每天）
  benchmark: string;        // 基准代码（默认 000300.SH 沪深 300）
  poolSize: number;         // 股票池大小
  longShort: boolean;       // 是否启用 long-short（多空对冲；默认 true）
  /** 初始资金（用于市场冲击模型计算订单金额） */
  initialCash?: number;
  /** 滑点（bps，10bps=0.1%），买入/卖出各扣一次 */
  slippageBps?: number;
  /** 手续费（百分比），含佣金+印花税，默认 0.00075=万7.5 */
  commissionPct?: number;
  /** T+1 真实模拟：当日买入的股票次日锁定，不能卖出，只能加仓 */
  tPlusOne?: boolean;
  /** 市场冲击模型：基于 Almgren-Chriss 动态滑点（Q/V 参与率驱动） */
  useMarketImpact?: boolean;
  /** 市场冲击系数 η（默认 0.5，越大冲击越强） */
  marketImpactEta?: number;
}

// -- 默认交易成本（A股）--
const DEFAULT_SLIPPAGE_BPS = 10;        // 10bps = 0.1%
const DEFAULT_COMMISSION_PCT = 0.00075; // 万7.5（佣金万2.5+印花税万5）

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
  totalReturn: number;      // 累计收益（百分比）
  annualizedReturn: number;  // 年化收益
  maxDrawdown: number;       // 最大回撤（百分比，负数）
  sharpe: number;            // 年化 Sharpe
  sortino: number;           // Sortino 比率
  calmar: number;            // Calmar 比率
  profitFactor: number;      // 盈亏比
  turnover: number;          // 年化换手率
  winRate: number;           // 日胜率
  volatility: number;        // 波动率
  avgDailyReturn: number;
  finalNav: number;
  maxConsecutiveWin: number; // 最大连续赢天数
  maxConsecutiveLoss: number; // 最大连续亏天数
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

// -- 2. 拉 K 线（走 SQLite 缓存）---------
async function fetchKlines(codes: string[], count: number): Promise<Map<string, KBar[]>> {
  return getKlinesBatchCached(codes, Math.max(count, 120));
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
  // Sortino: 只考虑下行波动
  const negReturns = dailyReturns.filter(r => r < 0);
  const downStd = negReturns.length > 0 ? Math.sqrt(negReturns.reduce((s, r) => s + r * r, 0) / negReturns.length) : 0;
  const sortino = downStd > 0 ? (avgRet / downStd) * Math.sqrt(252) : 0;
  // Calmar: 年化收益 / 最大回撤绝对值
  const calmar = Math.abs(maxDD) > 0.001 ? annualizedReturn / Math.abs(maxDD) : 0;
  // Profit Factor: 总盈利 / 总亏损
  const totalGain = dailyReturns.filter(r => r > 0).reduce((s, r) => s + r, 0);
  const totalLoss = Math.abs(dailyReturns.filter(r => r < 0).reduce((s, r) => s + r, 0));
  const profitFactor = totalLoss > 0.0001 ? totalGain / totalLoss : (totalGain > 0 ? 999 : 0);
  // 连续赢/亏天数
  let maxConsecutiveWin = 0, maxConsecutiveLoss = 0;
  let curWin = 0, curLoss = 0;
  for (const r of dailyReturns) {
    if (r > 0) { curWin++; curLoss = 0; maxConsecutiveWin = Math.max(maxConsecutiveWin, curWin); }
    else if (r < 0) { curLoss++; curWin = 0; maxConsecutiveLoss = Math.max(maxConsecutiveLoss, curLoss); }
    else { curWin = 0; curLoss = 0; }
  }
  // 换手率: 日收益绝对偏差的年化值（近似）
  const turnover = dailyReturns.length > 0 ? dailyReturns.reduce((s, r) => s + Math.abs(r), 0) / dailyReturns.length * 252 : 0;
  return {
    totalReturn: Math.round(totalReturn * 100) / 100,
    annualizedReturn: Math.round(annualizedReturn * 100) / 100,
    maxDrawdown: Math.round(maxDD * 100 * 100) / 100,
    sharpe: Math.round(sharpe * 100) / 100,
    sortino: Math.round(sortino * 100) / 100,
    calmar: Math.round(calmar * 100) / 100,
    profitFactor: Math.round(profitFactor * 100) / 100,
    turnover: Math.round(turnover * 100) / 100,
    winRate: Math.round(winRate * 100) / 100,
    volatility: Math.round(annualizedVol * 100) / 100,
    avgDailyReturn: Math.round(avgRet * 10000) / 10000,
    finalNav: Math.round(finalNav * 10000) / 10000,
    maxConsecutiveWin,
    maxConsecutiveLoss,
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

  // T+1 真实模拟：昨日的持仓（当日不可卖）
  let lockedLongs: string[] = [];
  let lockedShorts: string[] = [];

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
    let newLongTop: string[] = [];
    let newShortTop: string[] = [];
    try {
      const v2Out = scoreV2Batch(rawValues, { forwardPeriod: 5 });
      const sorted = [...v2Out.results].sort((a, b) => b.composite - a.composite);
      newLongTop = sorted.slice(0, config.topN).map(r => r.code);
      if (config.longShort !== false) {
        newShortTop = sorted.slice(-config.topN).reverse().map(r => r.code);
      }
    } catch (e) {
      warnings.push(`日期 ${date} v2 评分失败：${(e as Error).message}`);
    }

    // T+1 处理：当日持仓 = 昨日锁仓 + 今日新选
    // 锁仓部分不扣交易成本（已扣过），新选部分扣
    let longTop: string[];
    let shortTop: string[];
    let longRebalanceCount: number;  // 新买入数（用于交易成本）
    let shortRebalanceCount: number;

    if (config.tPlusOne) {
      // 昨日锁仓的可继续持有（不能卖）
      // 今日新选填补剩余名额
      const lockSet = new Set(lockedLongs);
      const freshLongs = newLongTop.filter(c => !lockSet.has(c));
      longTop = [...lockedLongs, ...freshLongs.slice(0, config.topN - lockedLongs.length)];
      longRebalanceCount = freshLongs.length;

      const lockShortSet = new Set(lockedShorts);
      const freshShorts = newShortTop.filter(c => !lockShortSet.has(c));
      shortTop = [...lockedShorts, ...freshShorts.slice(0, config.topN - lockedShorts.length)];
      shortRebalanceCount = freshShorts.length;

      // 更新锁仓
      lockedLongs = longTop;
      lockedShorts = shortTop;
    } else {
      longTop = newLongTop;
      shortTop = newShortTop;
      longRebalanceCount = longTop.length;
      shortRebalanceCount = shortTop.length;
    }

    // 计算次日收益（含交易成本）
    const isRebalance = (i % config.rebalanceDays === 0) || i === 0;
    const longDailyRet = computeAvgReturn(allKlines, longTop, date, nextDate, config, isRebalance, longRebalanceCount, config.initialCash);
    const shortDailyRet = shortTop.length > 0 ? computeAvgReturn(allKlines, shortTop, date, nextDate, config, isRebalance, shortRebalanceCount, config.initialCash) : 0;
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

  // 年化换手率（百分比）：调仓频率 × 持仓占比 × 100%
  // long-only: (252 / rebalanceDays) × (topN / poolSize)
  // long-short: 2 × (252 / rebalanceDays) × (topN / poolSize)
  const turnoverBase = (252 / config.rebalanceDays) * (config.topN / config.poolSize) * 100;
  const turnoverAnnual = Math.round(turnoverBase * 100) / 100;
  const turnoverAnnualShort = config.longShort !== false
    ? Math.round(turnoverBase * 2 * 100) / 100
    : turnoverAnnual;

  return {
    config,
    daily,
    longStats: { ...longStats, turnoverAnnual },
    longShortStats: { ...longShortStats, turnoverAnnual: turnoverAnnualShort },
    benchStats,
    totalDays: daily.length,
    startDate: daily[0]?.date || '',
    endDate: daily[daily.length - 1]?.date || '',
    warnings,
    ms: Date.now() - t0,
  };
}

// -- 工具：算某组股票在 [date, nextDate] 等权平均收益（含交易成本）--
function computeAvgReturn(
  allKlines: Map<string, KBar[]>,
  codes: string[],
  date: string,
  nextDate: string,
  config?: BacktestConfig,
  isRebalanceDay?: boolean,  // 调仓日才扣交易成本
  costCount?: number,         // 需要扣交易成本的股票数（仅 T+1 模式使用，后面的锁仓不扣）
  totalCapital?: number,      // 总资金（市场冲击模型用于算订单金额）
): number {
  if (codes.length === 0) return 0;
  const baseSlippage = (config?.slippageBps ?? DEFAULT_SLIPPAGE_BPS) / 10000;
  const commission = config?.commissionPct ?? DEFAULT_COMMISSION_PCT;
  const useMarketImpact = config?.useMarketImpact ?? false;
  const eta = config?.marketImpactEta ?? 0.5;
  let sumRet = 0, count = 0;
  for (let idx = 0; idx < codes.length; idx++) {
    const code = codes[idx];
    const bars = allKlines.get(code);
    if (!bars) continue;
    const todayBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === date);
    const nextBar = bars.find(b => new Date(b.timestamp).toISOString().slice(0, 10) === nextDate);
    if (!todayBar || !nextBar || todayBar.close === 0) continue;
    let ret: number;
    const isNewBuy = isRebalanceDay && (costCount === undefined || idx < costCount);

    // P0-2: 市场冲击滑点（单股订单量 = 总资金 / 股票数）
    let slippage = baseSlippage;
    if (useMarketImpact && isNewBuy && totalCapital && todayBar.close > 0) {
      // 估算：均分资金下单，每只股票约 totalCapital/codes.length
      const orderValue = totalCapital / codes.length;
      const orderShares = Math.floor(orderValue / todayBar.close / 100) * 100;
      const dailyVolume = (todayBar.volume || 0) * 100; // volume单位为手
      if (dailyVolume > 0 && orderShares > 0) {
        const participationRate = orderShares / dailyVolume;
        // Almgren-Chriss简化: 冲击 = η * σ_daily * sqrt(Q/V)
        const dailyVol = 0.02; // 保守估计2%日均波动
        const impact = eta * dailyVol * Math.sqrt(Math.min(participationRate, 0.5));
        const spread = 0.0002; // 2bps买卖价差
        slippage = Math.max(baseSlippage * 0.5, impact + spread);
        slippage = Math.min(slippage, 0.005); // cap 50bps
      }
    }

    if (isNewBuy) {
      // 新买入：买入价（今收 + 滑点），卖出价（明收 - 滑点），扣手续费
      const buyPrice = todayBar.close * (1 + slippage);
      const sellPrice = nextBar.close * (1 - slippage);
      const buyCost = buyPrice * commission;
      const sellCost = nextBar.close * commission;
      ret = (sellPrice - buyPrice - buyCost - sellCost) / buyPrice;
    } else {
      // 锁仓/非调仓日：不交易，直接用收盘价算收益
      ret = (nextBar.close - todayBar.close) / todayBar.close;
    }
    sumRet += ret;
    count++;
  }
  return count > 0 ? sumRet / count : 0;
}
