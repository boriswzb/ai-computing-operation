/**
 * Factor v2 — IC 动态定权 + 因子失效检测
 *
 * 业界最佳实践：
 * 1. 权重由历史 IC（Information Coefficient）回归动态确定
 * 2. 连续 3 次负 IC → 因子失效，权重自动降为 30%
 * 3. 不可用 IC 数据时，启用 Barra 默认权重
 *
 * IC 计算：
 * - 因子值 f(t) vs 下期收益 r(t+1) 的 Pearson 相关系数
 * - 滚动 60 个交易日窗口
 * - IC_mean > 0 → 正向因子；IC_mean < 0 → 反向因子
 * - IR = IC_mean / IC_std（信息比率，越高越稳定）
 *
 * 权重分配：
 * - 正权重 = max(IC_mean, 0) × IR（只奖励正贡献）
 * - 归一化到总和 100
 *
 * 复用项目内 weight-cache.ts 的 DEGRADATION_CONFIG 和 recordFactorIC
 */

import { recordFactorIC, type FactorWeight } from '@/lib/quant/factor/weight-cache';

// -- 默认权重（Barra 业界标准，11 大类）----------------
/**
 * 8 大类因子（v2 核心评分维度）+ wqAlpha
 * 总和 100
 */
// P0-3: 基本面权重提至 45%（V3 原 32%）— valuation 25% + quality 20%
// A 股长期实证：低PE+高ROE+低负债组合年化超额 3-5%
export const V2_DEFAULT_WEIGHTS: Record<string, number> = {
  valuation: 25,    // Barra Value (PE/PB/PS) — ↑ from 18
  quality: 20,      // Barra Quality (ROE/Margin/Debt/Dividend) — ↑ from 14
  momentum: 10,     // Barra Momentum (20d return)
  reversal: 10,     // WorldQuant Alpha14 (RSI reversal)
  moneyFlow: 10,    // 真实主力净流入
  technical: 8,     // MACD/KDJ/BOLL/ADX
  turnover: 5,      // 换手率活跃度
  wqAlpha: 12,      // 10 个 WorldQuant 101 alpha — shifted from 15
};

/**
 * v1 旧权重（3 pillar）— 用于对比
 */
export const V1_OLD_WEIGHTS = {
  momentum: 0.4,
  moneyFlow: 0.3,
  technical: 0.3,
};

// -- 单因子 IC 计算 ----------------------------------
/**
 * IC = Pearson(因子值序列, 下期收益序列)
 */
export function calcFactorIC(
  factorValues: number[],
  nextReturns: number[]
): { ic: number; pValue: number; n: number } {
  const n = Math.min(factorValues.length, nextReturns.length);
  if (n < 5) return { ic: 0, pValue: 1, n };

  const x = factorValues.slice(0, n);
  const y = nextReturns.slice(0, n);
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    num += dx * dy; dx2 += dx * dx; dy2 += dy * dy;
  }
  const den = Math.sqrt(dx2 * dy2);
  const ic = den === 0 ? 0 : num / den;
  // 简化的 t 检验 p-value
  const t = ic * Math.sqrt(n - 2) / Math.sqrt(Math.max(1 - ic * ic, 1e-9));
  const pValue = 2 * (1 - normalCdf(Math.abs(t)));
  return { ic, pValue, n };
}

// 标准正态 CDF（Abramowitz & Stegun 近似）
function normalCdf(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

// -- Rank IC（非参数 IC）---------------------------
// v3.0.1（2026-06-15）：非参数 IC（业界更稳健）
//   原理：把原始值换成 rank（1..N）后再算 Pearson
//   优势：对非正态分布 / 极端值不敏感（Spearman 1958）
//   业界标准：Barra / WorldQuant 都用 Rank IC 代替 Pearson IC
//   精度：~ 0.95 × Pearson，但更稳
//   用途：作为 IC 派生权重的输入（更可靠的权重估计）
function rankify(values: number[]): number[] {
  // 简单 rank 转换（不支持 tie-break，业界可改用 fractional rank）
  const sorted = values.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const ranks = new Array(values.length);
  for (let i = 0; i < sorted.length; i++) {
    ranks[sorted[i].i] = i + 1;
  }
  return ranks;
}

export function calcRankIC(
  factorValues: number[],
  nextReturns: number[]
): { rankIC: number; pValue: number; n: number } {
  const n = Math.min(factorValues.length, nextReturns.length);
  if (n < 5) return { rankIC: 0, pValue: 1, n };

  const xRanks = rankify(factorValues.slice(0, n));
  const yRanks = rankify(nextReturns.slice(0, n));
  const mx = (n + 1) / 2;
  const my = mx;
  let num = 0, dx2 = 0, dy2 = 0;
  for (let i = 0; i < n; i++) {
    const dx = xRanks[i] - mx, dy = yRanks[i] - my;
    num += dx * dy; dx2 += dx * dx; dy2 += dy * dy;
  }
  const den = Math.sqrt(dx2 * dy2);
  const rankIC = den === 0 ? 0 : num / den;
  // t 检验同 Pearson IC
  const t = rankIC * Math.sqrt(n - 2) / Math.sqrt(Math.max(1 - rankIC * rankIC, 1e-9));
  const pValue = 2 * (1 - normalCdf(Math.abs(t)));
  return { rankIC, pValue, n };
}

// -- 联合 IC（同时返回 Pearson 和 Rank）-------------------
export function calcFactorICBoth(
  factorValues: number[],
  nextReturns: number[]
): { pearson: number; rank: number; pValuePearson: number; pValueRank: number; n: number } {
  const p = calcFactorIC(factorValues, nextReturns);
  const r = calcRankIC(factorValues, nextReturns);
  return { pearson: p.ic, rank: r.rankIC, pValuePearson: p.pValue, pValueRank: r.pValue, n: p.n };
}

// -- IC 滚动序列（用于失效检测）---------------------
/**
 * 滚动窗口 IC 序列
 */
export function rollingIC(
  factorValues: number[],
  nextReturns: number[],
  window = 60
): number[] {
  const n = Math.min(factorValues.length, nextReturns.length);
  if (n < window) return [];
  const out: number[] = [];
  for (let i = window; i <= n; i++) {
    const slice_f = factorValues.slice(i - window, i);
    const slice_r = nextReturns.slice(i - window, i);
    const { ic } = calcFactorIC(slice_f, slice_r);
    out.push(ic);
  }
  return out;
}

// -- 因子失效检测（连续 3 次 IC<0）-------------------
export interface DegradationStatus {
  factorName: string;
  consecutiveNegIC: number;
  degraded: boolean;
  originalWeight: number;
  effectiveWeight: number;
}

const DEGRADED_MULTIPLIER = 0.3;

// -- IC 衰减监测（v3.1 2026-06-24）----------------------
/**
 * IC 衰减状态
 * - active:   IC 稳定，保持权重
 * - decaying: IC 出现衰减趋势，适度降权（×0.7）
 * - decayed:  IC 显著衰减，大幅降权（×0.3）
 */
export type IcDecayStatus = 'active' | 'decaying' | 'decayed';

/**
 * 单因子 IC 衰减分析结果
 */
export interface IcDecayResult {
  factorName: string;
  status: IcDecayStatus;
  recentMean: number;   // 最近 RECENT_WINDOW 天的 IC 均值
  priorMean: number;    // 之前 PRIOR_WINDOW 天的 IC 均值
  ratio: number;        // |recentMean| / |priorMean|（若 priorMean=0 则=1）
  threshold: number;    // 衰减阈值
}

const IC_DECAY_CONFIG = {
  /** 最近窗口（交易日） */
  RECENT_WINDOW: 20,
  /** 之前窗口（交易日） */
  PRIOR_WINDOW: 20,
  /** 判定为 decayed 的阈值：|recentMean| < |priorMean| × DECAYED_THRESHOLD */
  DECAYED_THRESHOLD: 0.7,
  /** 最少需要的样本数（< 此值一律标 active） */
  MIN_SAMPLES: 20,
};

/** decayed 权重乘数 */
const DECAYED_WEIGHT_MULTIPLIER_IC = 0.3;
/** decaying 权重乘数 */
const DECAYING_WEIGHT_MULTIPLIER = 0.7;

/**
 * getIcDecay — 因子 IC 衰减监测
 *
 * 对每个因子，比较最近 RECENT_WINDOW 天 IC 均值与之前 PRIOR_WINDOW 天 IC 均值，
 * 按比率判定衰减状态。
 *
 * @param icHistory  各因子 IC 历史序列 { factorName: number[] }
 * @returns          各因子衰减分析结果 { factorName: IcDecayResult }
 */
export function getIcDecay(
  icHistory: Record<string, number[]>,
): Record<string, IcDecayResult> {
  const results: Record<string, IcDecayResult> = {};
  const { RECENT_WINDOW, PRIOR_WINDOW, DECAYED_THRESHOLD, MIN_SAMPLES } = IC_DECAY_CONFIG;

  for (const [factorName, icSeq] of Object.entries(icHistory)) {
    const totalNeeded = RECENT_WINDOW + PRIOR_WINDOW;

    if (icSeq.length < MIN_SAMPLES || icSeq.length < totalNeeded) {
      // 数据不足，标记为 active
      results[factorName] = {
        factorName,
        status: 'active',
        recentMean: 0,
        priorMean: 0,
        ratio: 1,
        threshold: DECAYED_THRESHOLD,
      };
      continue;
    }

    // 取最近 RECENT_WINDOW 条和之前的 PRIOR_WINDOW 条
    const recent = icSeq.slice(-RECENT_WINDOW);
    const prior = icSeq.slice(-totalNeeded, -RECENT_WINDOW);

    const recentMean = recent.reduce((a, b) => a + b, 0) / recent.length;
    const priorMean = prior.reduce((a, b) => a + b, 0) / prior.length;

    // 用绝对值比较，同时捕获正因子衰减和负因子衰减
    const absPrior = Math.abs(priorMean);
    // 保护：priorMean=0 时 ratio=1，视为无衰减
    const ratio = absPrior > 0.0001 ? Math.abs(recentMean) / absPrior : 1;

    let status: IcDecayStatus;
    if (ratio < DECAYED_THRESHOLD) {
      status = 'decayed';
    } else if (ratio < 1.0) {
      status = 'decaying';
    } else {
      status = 'active';
    }

    results[factorName] = {
      factorName,
      status,
      recentMean: Math.round(recentMean * 10000) / 10000,
      priorMean: Math.round(priorMean * 10000) / 10000,
      ratio: Math.round(ratio * 10000) / 10000,
      threshold: DECAYED_THRESHOLD,
    };
  }

  return results;
}

/**
 * decayWeights — 根据 IC 衰减状态自动降权
 *
 * @param weights      原始权重 { factorName: number }
 * @param decayResults 衰减分析结果 { factorName: IcDecayResult }
 * @returns            降权后的权重（保留原始未出现在 decayResults 中的因子）
 */
export function decayWeights(
  weights: Record<string, number>,
  decayResults: Record<string, IcDecayResult>,
): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [name, w] of Object.entries(weights)) {
    const status = decayResults[name]?.status;
    if (status === 'decayed') {
      result[name] = Math.round(w * DECAYED_WEIGHT_MULTIPLIER_IC * 10) / 10;
    } else if (status === 'decaying') {
      result[name] = Math.round(w * DECAYING_WEIGHT_MULTIPLIER * 10) / 10;
    } else {
      result[name] = w;
    }
  }
  return result;
}

export function checkDegradation(
  factorName: string,
  icHistory: number[]
): DegradationStatus {
  let consecutiveNegIC = 0;
  for (let i = icHistory.length - 1; i >= 0; i--) {
    if (icHistory[i] < 0) consecutiveNegIC++;
    else break;
  }
  const degraded = consecutiveNegIC >= 3;
  return {
    factorName,
    consecutiveNegIC,
    degraded,
    originalWeight: 0,  // 填充用
    effectiveWeight: 0,
  };
}

// -- 从 IC 推导权重 ---------------------------------
/**
 * 输入：各因子的 IC 序列
 * 输出：归一化后的权重（IC 越高权重越大）
 *
 * v2.1（2026-06-15）改进：
 * - 旧版：IC<0 直接给 0（损失反转类因子）
 *       用 ic * ir，但 IR 可能爆顶（噪声）放大权重
 * - 新版：用 |IC| × min(IR, 3) × 信任度
 *       信任度 = tanh(IR)（IR 越高越接近 1，但不爆顶）
 *       样本数不足（n<10）时再打 50% 折扣
 *       IC<0 仍给权重（很多因子是反向的：如 reversal 预期 IC<0）
 */
export function deriveWeightsFromIC(
  factorICs: Record<string, { ic: number; ir: number; n?: number }>
): Record<string, number> {
  const raw: Record<string, number> = {};
  let total = 0;
  for (const [name, stat] of Object.entries(factorICs)) {
    const { ic, ir, n = 0 } = stat;
    // |IC| × 信任度，信任度 tanh(IR) 限制在 0~1
    // IR<0.5 视为噪声，权重打折
    // n<10 视为样本不足，再打 50% 折扣
    const trust = Math.tanh(Math.abs(ir));
    const sampleFactor = n < 10 ? 0.5 : 1.0;
    const w = Math.abs(ic) * trust * sampleFactor;
    raw[name] = w;
    total += w;
  }
  if (total === 0) return { ...V2_DEFAULT_WEIGHTS };
  // 归一化到 100
  const result: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw)) {
    result[k] = Math.round((v / total) * 100 * 10) / 10;
  }
  return result;
}

// -- 主入口：计算并缓存 v2 权重 ---------------------
/**
 * 整合 IC 推导 + 失效检测 + IC 衰减监测 + 缓存写入
 *
 * v3.1（2026-06-24）新增 IC 衰减监测：
 *   - 比较最近 20 天 vs 之前 20 天的 IC 均值绝对值
 *   - ratio < 0.7 → decayed（×0.3），ratio < 1.0 → decaying（×0.7）
 *   - 返回新增 decayStatus 和 decayReport 字段（向后兼容）
 */
export async function computeAndCacheV2Weights(
  factorICs: Record<string, { ic: number; ir: number; n?: number }>,
  icHistories: Record<string, number[]>,
  period: '5d' | '20d',
  regime: string
): Promise<{
  weights: Record<string, number>;
  degradationReport: { factorName: string; reason: string; consecutiveNegIC: number }[];
  source: 'ic' | 'default';
  /** v3.1: IC 衰减状态（每个因子的衰减分析） */
  decayStatus?: Record<string, IcDecayResult>;
  /** v3.1: IC 衰减报告 */
  decayReport?: { factorName: string; status: IcDecayStatus; ratio: number; reason: string }[];
}> {
  const degradationReport: { factorName: string; reason: string; consecutiveNegIC: number }[] = [];
  const decayReport: { factorName: string; status: IcDecayStatus; ratio: number; reason: string }[] = [];

  // 1. 基础权重（IC 派生）
  const baseWeights = deriveWeightsFromIC(factorICs);
  const source: 'ic' | 'default' = Object.keys(factorICs).length >= 3 ? 'ic' : 'default';

  // 2. 失效检测（连续负 IC）
  let weightsAfterDegradation: Record<string, number> = {};
  for (const [name, w] of Object.entries(baseWeights)) {
    const hist = icHistories[name] || [];
    const status = checkDegradation(name, hist);
    if (status.degraded) {
      weightsAfterDegradation[name] = Math.round(w * DEGRADED_MULTIPLIER * 10) / 10;
      degradationReport.push({
        factorName: name,
        consecutiveNegIC: status.consecutiveNegIC,
        reason: `⚠️ ${name} 连续 ${status.consecutiveNegIC} 次 IC<0，权重自动降为 30%`,
      });
    } else {
      weightsAfterDegradation[name] = w;
    }
  }

  // 3. IC 衰减监测（v3.1）
  const decayStatus = getIcDecay(icHistories);
  const weightsAfterDecay = decayWeights(weightsAfterDegradation, decayStatus);

  // 记录衰减报告
  for (const [name, result] of Object.entries(decayStatus)) {
    if (result.status !== 'active') {
      const reason = result.status === 'decayed'
        ? `⚠️ ${name} IC 显著衰减（ratio=${result.ratio}），权重 ×0.3`
        : `📉 ${name} IC 出现衰减趋势（ratio=${result.ratio}），权重 ×0.7`;
      decayReport.push({
        factorName: name,
        status: result.status,
        ratio: result.ratio,
        reason,
      });
    }
  }

  // 4. 写入项目内 weight-cache（兼容现有架构）
  const factorWeights: FactorWeight[] = Object.entries(weightsAfterDecay).map(([name, w]) => ({
    factorName: name,
    ir: factorICs[name]?.ir ?? 0,
    icMean: factorICs[name]?.ic ?? 0,
    weight: w,
    period,
    reason: source === 'ic' ? 'IC 动态' : '默认 Barra',
  }));
  try {
    for (const fw of factorWeights) {
      recordFactorIC(fw.factorName, fw.icMean);
    }
  } catch {
    // 不影响主流程
  }

  return {
    weights: weightsAfterDecay,
    degradationReport,
    source,
    decayStatus,
    decayReport: decayReport.length > 0 ? decayReport : undefined,
  };
}

// -- IC 衰减分析（v3.0.1 2026-06-15）-----------------------
/**
 * 业界 IC 衰减分析（IC Decay Analysis）
 *
 * 目的：看因子在 T+1/T+5/T+10/T+20 等不同持有期的 IC 强度变化
 *
 * 业界标准（Barra / AQR）：
 *   - IC 衰减曲线横轴：持仓期（1/5/10/20/40/60 日）
 *   - 纵轴：该持仓期对应的 IC 值
 *   - 解读：
 *     * IC 平稳：因子适合中长线持仓（推荐 rebalance=20d）
 *     * IC 快速衰减：因子适合短线（推荐 rebalance=5d）
 *     * IC 增强：因子有动量（罕见，可能 overfit）
 *
 * 输入：multi-period 收益矩阵
 *   factorValues: number[] - 因子值（同一时点）
 *   returnsByPeriod: { '1d': [], '5d': [], '20d': [] } - 未来不同期收益
 *
 * 输出：
 *   decay: { period: string, ic: number, rank: number, n: number }[]
 *   bestHoldingPeriod: string - IC 最大的持仓期
 *   decayRate: number - 0=平稳, 1=完全衰减（业界用 tanh 拟合）
 */
export function icDecayAnalysis(
  factorValues: number[],
  returnsByPeriod: Record<string, number[]>
): {
  decay: { period: string; ic: number; rank: number; n: number }[];
  bestHoldingPeriod: string;
  decayRate: number;       // 0~1，越大衰减越快
  recommendation: string;
} {
  const decay: { period: string; ic: number; rank: number; n: number }[] = [];

  for (const [period, returns] of Object.entries(returnsByPeriod)) {
    const p = calcFactorIC(factorValues, returns);
    const r = calcRankIC(factorValues, returns);
    decay.push({ period, ic: p.ic, rank: r.rankIC, n: p.n });
  }

  // 排序：按 period 升序（短→长）
  decay.sort((a, b) => parseInt(a.period) - parseInt(b.period));

  // 找最佳持仓期
  const best = decay.reduce((max, d) => d.rank > max.rank ? d : max, decay[0]);
  const bestHoldingPeriod = best?.period || '5d';

  // 衰减率：取最短 vs 最长 IC 的相对差
  let decayRate = 0;
  if (decay.length >= 2) {
    const shortest = decay[0].rank;
    const longest = decay[decay.length - 1].rank;
    if (Math.abs(shortest) > 0.01) {
      decayRate = Math.max(0, Math.min(1, 1 - longest / shortest));
    }
  }

  // 建议
  let recommendation: string;
  if (Math.abs(best.rank) < 0.02) {
    recommendation = '⚠️ 所有持仓期 IC 都接近 0，该因子可能已失效，建议降权或剔除';
  } else if (decayRate > 0.5) {
    recommendation = `📉 衰减快（rate=${decayRate.toFixed(2)}）→ 因子适合短线，建议 rebalance=${bestHoldingPeriod}`;
  } else if (decayRate < -0.2) {
    recommendation = `📈 增强型（rate=${decayRate.toFixed(2)}）→ 因子有动量效应，建议 rebalance=${decay[decay.length - 1].period}`;
  } else {
    recommendation = `→ 平稳型（rate=${decayRate.toFixed(2)}）→ 因子在多个持仓期都有效，rebalance=${bestHoldingPeriod} 即可`;
  }

  return { decay, bestHoldingPeriod, decayRate, recommendation };
}
