/**
 * 蒙特卡洛模拟 — 回测稳健性检验
 *
 * 对回测的日收益率序列做 1000 次有放回重采样（bootstrap），
 * 模拟策略在不同市场环境下的可能表现分布。
 *
 * 输出：
 *   - 95% 置信区间的关键指标（年化收益、夏普、最大回撤）
 *   - 亏损概率（收益 < 0 的模拟比例）
 *   - 原始回测结果在分布中的百分位（检验是否显著好于随机）
 */

export interface MonteCarloResult {
  /** 模拟次数 */
  trials: number;
  /** 原始回测的年化收益 */
  originalReturn: number;
  /** 原始回测的夏普比率 */
  originalSharpe: number;
  /** 原始回测的最大回撤 */
  originalMaxDD: number;

  /** 年化收益 95% 置信区间 */
  returnCI: { low: number; high: number; median: number };
  /** 夏普 95% 置信区间 */
  sharpeCI: { low: number; high: number; median: number };
  /** 最大回撤 95% 置信区间 */
  maxDDCI: { low: number; high: number; median: number };

  /** 模拟中收益为负的比例（亏损概率） */
  lossProbability: number;
  /** 原始回测收益在模拟分布中的百分位（>95% ≈ 策略显著有效） */
  returnPercentile: number;
  /** 原始夏普在模拟分布中的百分位 */
  sharpePercentile: number;

  /** 全部模拟的收益分布（用于绘图） */
  returnDistribution: number[];
  /** 全部模拟的夏普分布 */
  sharpeDistribution: number[];
  /** 全部模拟的最大回撤分布 */
  maxDDDistribution: number[];
}

/**
 * 对回测日收益率进行蒙特卡洛模拟
 *
 * @param dailyReturns 回测每日收益率数组（小数，如 0.01 = 1%）
 * @param options 配置
 * @returns MonteCarloResult
 */
export function monteCarloTest(
  dailyReturns: number[],
  options: {
    trials?: number;
    seed?: number;
  } = {},
): MonteCarloResult {
  const TRIALS = options.trials ?? 1000;
  const n = dailyReturns.length;

  if (n < 10) {
    throw new Error(`蒙特卡洛需要至少 10 个收益数据，当前 ${n} 个`);
  }

  // 原始回测指标
  const finalNav = dailyReturns.reduce((nav, r) => nav * (1 + r), 1);
  const originalReturn = ((Math.pow(finalNav, 252 / n) - 1) * 100);
  const originalMaxDD = computeMaxDD(dailyReturns);
  const originalSharpe = computeSharpe(dailyReturns);

  const returnDist: number[] = [];
  const sharpeDist: number[] = [];
  const maxDDDist: number[] = [];

  // 有放回重采样
  const rand = createRng(options.seed ?? 42);
  for (let t = 0; t < TRIALS; t++) {
    const sampled: number[] = [];
    for (let i = 0; i < n; i++) {
      sampled.push(dailyReturns[Math.floor(rand() * n)]);
    }

    const nav = sampled.reduce((v, r) => v * (1 + r), 1);
    returnDist.push((Math.pow(nav, 252 / n) - 1) * 100);
    sharpeDist.push(computeSharpe(sampled));
    maxDDDist.push(computeMaxDD(sampled));
  }

  // 排序分布
  returnDist.sort((a, b) => a - b);
  sharpeDist.sort((a, b) => a - b);
  maxDDDist.sort((a, b) => a - b);

  // 95% 置信区间
  const lowIdx = Math.floor(TRIALS * 0.025);
  const highIdx = Math.floor(TRIALS * 0.975);
  const midIdx = Math.floor(TRIALS * 0.5);

  // 亏损概率
  const lossProbability = returnDist.filter(r => r < 0).length / TRIALS;

  // 原始值在分布中的百分位
  const returnPercentile = percentile(originalReturn, returnDist);
  const sharpePercentile = percentile(originalSharpe, sharpeDist);

  return {
    trials: TRIALS,
    originalReturn: round2(originalReturn),
    originalSharpe: round2(originalSharpe),
    originalMaxDD: round2(originalMaxDD),
    returnCI: {
      low: round2(returnDist[lowIdx]),
      high: round2(returnDist[highIdx]),
      median: round2(returnDist[midIdx]),
    },
    sharpeCI: {
      low: round2(sharpeDist[lowIdx]),
      high: round2(sharpeDist[highIdx]),
      median: round2(sharpeDist[midIdx]),
    },
    maxDDCI: {
      low: round2(maxDDDist[lowIdx]),
      high: round2(maxDDDist[highIdx]),
      median: round2(maxDDDist[midIdx]),
    },
    lossProbability: round2(lossProbability * 100),
    returnPercentile: round2(returnPercentile * 100),
    sharpePercentile: round2(sharpePercentile * 100),
    returnDistribution: returnDist,
    sharpeDistribution: sharpeDist,
    maxDDDistribution: maxDDDist,
  };
}

// -- 内部工具 --------------------------------

function computeSharpe(dailyReturns: number[]): number {
  const n = dailyReturns.length;
  if (n < 2) return 0;
  const avg = dailyReturns.reduce((s, r) => s + r, 0) / n;
  const variance = dailyReturns.reduce((s, r) => s + (r - avg) ** 2, 0) / n;
  const std = Math.sqrt(variance);
  return std > 0 ? (avg / std) * Math.sqrt(252) : 0;
}

function computeMaxDD(dailyReturns: number[]): number {
  let nav = 1, peak = 1, maxDD = 0;
  for (const r of dailyReturns) {
    nav *= (1 + r);
    if (nav > peak) peak = nav;
    const dd = (peak - nav) / peak;
    if (dd > maxDD) maxDD = dd;
  }
  return -maxDD * 100; // 负数百分比
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** 线性同余伪随机数生成器（确定性的种子，可复现） */
function createRng(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** 值在已排序数组中的百分位 */
function percentile(value: number, sortedArr: number[]): number {
  if (sortedArr.length === 0) return 0.5;
  let count = 0;
  for (const v of sortedArr) {
    if (v <= value) count++;
  }
  return count / sortedArr.length;
}