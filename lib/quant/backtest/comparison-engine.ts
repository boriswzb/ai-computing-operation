/**
 * Quant V3 — 回测对比引擎 (P2-10)
 *
 * 多策略 / 多参数回测结果同屏对比：
 * 1. 标准化指标对比表（收益/回撤/夏普/胜率）
 * 2. 相对排名（在某指标上的排名）
 * 3. 策略间净值曲线相关性
 * 4. 综合评分（加权汇总各指标）
 */

// ==================== 类型 ====================

export interface BacktestMetrics {
  /** 策略名称 */
  name: string;
  /** 累计收益率 (%) */
  totalReturnPct: number;
  /** 年化夏普 */
  sharpe: number;
  /** 最大回撤 (%) */
  maxDrawdownPct: number;
  /** 胜率 (0-1) */
  winRate: number;
  /** 交易次数 */
  tradeCount: number;
  /** 盈亏比 */
  profitFactor: number;
  /** 净值曲线（用于计算相关性） */
  equityCurve?: number[];
}

export interface ComparisonRow {
  name: string;
  totalReturnPct: number;
  sharpe: number;
  maxDrawdownPct: number;
  winRate: number;
  tradeCount: number;
  profitFactor: number;
  /** 综合得分（越高越好） */
  compositeScore: number;
  /** 排名 */
  rank: number;
}

export interface ComparisonReport {
  /** 对比行（已排序） */
  rows: ComparisonRow[];
  /** 各指标最优 */
  best: {
    totalReturn: string;
    sharpe: string;
    maxDrawdown: string;
    winRate: string;
    composite: string;
  };
  /** 策略间相关性矩阵（如果有净值曲线） */
  correlations?: Record<string, Record<string, number>>;
}

// ==================== 配置 ====================

export interface ComparisonWeights {
  totalReturn: number;
  sharpe: number;
  maxDrawdown: number;
  winRate: number;
  profitFactor: number;
}

export const DEFAULT_COMPARISON_WEIGHTS: ComparisonWeights = {
  totalReturn: 0.3,
  sharpe: 0.25,
  maxDrawdown: 0.2,
  winRate: 0.15,
  profitFactor: 0.1,
};

// ==================== 核心逻辑 ====================

/**
 * 计算综合得分（加权）
 * 各指标归一化到 [0, 1] 后加权求和
 */
export function computeCompositeScore(
  metrics: BacktestMetrics,
  allMetrics: BacktestMetrics[],
  weights: ComparisonWeights = DEFAULT_COMPARISON_WEIGHTS
): number {
  // 归一化：找出每个指标的 min/max 进行 min-max scaling
  const returns = allMetrics.map(m => m.totalReturnPct);
  const sharpes = allMetrics.map(m => m.sharpe);
  const drawdowns = allMetrics.map(m => m.maxDrawdownPct);
  const winRates = allMetrics.map(m => m.winRate);
  const pfs = allMetrics.map(m => m.profitFactor);

  const returnNorm = minMaxNorm(metrics.totalReturnPct, Math.min(...returns), Math.max(...returns));
  const sharpeNorm = minMaxNorm(metrics.sharpe, Math.min(...sharpes), Math.max(...sharpes));
  // 回撤：越小越好，翻转
  const drawdownNorm = 1 - minMaxNorm(metrics.maxDrawdownPct, Math.min(...drawdowns), Math.max(...drawdowns));
  const winRateNorm = minMaxNorm(metrics.winRate, Math.min(...winRates), Math.max(...winRates));
  const pfNorm = minMaxNorm(metrics.profitFactor, Math.min(...pfs), Math.max(...pfs));

  return (
    returnNorm * weights.totalReturn +
    sharpeNorm * weights.sharpe +
    drawdownNorm * weights.maxDrawdown +
    winRateNorm * weights.winRate +
    pfNorm * weights.profitFactor
  );
}

/**
 * 对比多个策略
 */
export function compareStrategies(
  strategies: BacktestMetrics[],
  weights: ComparisonWeights = DEFAULT_COMPARISON_WEIGHTS,
  computeCorrelation: boolean = false
): ComparisonReport {
  if (strategies.length === 0) {
    return {
      rows: [],
      best: { totalReturn: '', sharpe: '', maxDrawdown: '', winRate: '', composite: '' },
    };
  }

  // 计算综合得分
  const scored = strategies.map(s => ({
    ...s,
    compositeScore: computeCompositeScore(s, strategies, weights),
  }));

  // 按综合得分降序排列
  scored.sort((a, b) => b.compositeScore - a.compositeScore);

  const rows: ComparisonRow[] = scored.map((s, i) => ({
    name: s.name,
    totalReturnPct: s.totalReturnPct,
    sharpe: s.sharpe,
    maxDrawdownPct: s.maxDrawdownPct,
    winRate: s.winRate,
    tradeCount: s.tradeCount,
    profitFactor: s.profitFactor,
    compositeScore: s.compositeScore,
    rank: i + 1,
  }));

  // 各指标最优
  const bestReturn = strategies.reduce((best, s) => s.totalReturnPct > best.totalReturnPct ? s : best);
  const bestSharpe = strategies.reduce((best, s) => s.sharpe > best.sharpe ? s : best);
  const bestDD = strategies.reduce((best, s) => s.maxDrawdownPct > best.maxDrawdownPct ? s : best);
  const bestWR = strategies.reduce((best, s) => s.winRate > best.winRate ? s : best);
  const bestComposite = rows[0];

  // 相关性矩阵
  let correlations: Record<string, Record<string, number>> | undefined;
  if (computeCorrelation) {
    const strategiesWithCurve = strategies.filter(s => s.equityCurve && s.equityCurve.length > 1);
    if (strategiesWithCurve.length >= 2) {
      correlations = {};
      for (const s1 of strategiesWithCurve) {
        correlations[s1.name] = {};
        for (const s2 of strategiesWithCurve) {
          correlations[s1.name][s2.name] = computeCorrelationCoeff(s1.equityCurve!, s2.equityCurve!);
        }
      }
    }
  }

  return {
    rows,
    best: {
      totalReturn: bestReturn.name,
      sharpe: bestSharpe.name,
      maxDrawdown: bestDD.name,
      winRate: bestWR.name,
      composite: bestComposite.name,
    },
    correlations,
  };
}

// ==================== 工具函数 ====================

function minMaxNorm(value: number, min: number, max: number): number {
  if (max - min === 0) return 0.5;
  return (value - min) / (max - min);
}

/**
 * 皮尔逊相关系数
 */
export function computeCorrelationCoeff(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 2) return 0;

  const sliceX = x.slice(0, n);
  const sliceY = y.slice(0, n);

  const meanX = sliceX.reduce((s, v) => s + v, 0) / n;
  const meanY = sliceY.reduce((s, v) => s + v, 0) / n;

  let sumXY = 0, sumX2 = 0, sumY2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = sliceX[i] - meanX;
    const dy = sliceY[i] - meanY;
    sumXY += dx * dy;
    sumX2 += dx * dx;
    sumY2 += dy * dy;
  }

  const denom = Math.sqrt(sumX2 * sumY2);
  if (denom === 0) return 0;
  return sumXY / denom;
}
