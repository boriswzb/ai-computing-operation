/**
 * Factor Crowding Detection — 因子拥挤度监测 (N-P0-1)
 *
 * 业界实践：
 * 1. 横截面相关性因子同质化 → Top N 中某因子贡献 > 40% → 拥挤
 * 2. 同类信号过多（如同一天 RSI<30 占比 > 50%）→ 反转因子拥挤
 * 3. 拥挤时该因子权重下调 50%，重新评分
 *
 * 实现原理：
 * - 输入：scoreV2 输出（已按 composite 排序的 Top N）
 * - 分析：Top N 中每只股票的最大贡献因子分布
 * - 如果某个因子在 >40% 的 Top N 中都是最大贡献 → 该因子拥挤
 * - 拥挤因子权重 × 0.5，重新归一化后重算 composite
 */

import type { V2ScoreResult } from './types';

export type FactorPillar =
  | 'valuation' | 'quality' | 'momentum' | 'reversal'
  | 'moneyFlow' | 'technical' | 'turnover' | 'wqAlpha';

export interface CrowdingResult {
  /** 各因子拥挤次数 */
  pillarDominance: Record<FactorPillar, number>;
  /** 拥挤因子列表 */
  crowdedPillars: FactorPillar[];
  /** 拥挤因子及其权重折扣 */
  crowdingDiscounts: Record<FactorPillar, number>;
  /** 诊断信息 */
  diagnostics: string[];
  /** 是否触发拥挤 */
  isCrowded: boolean;
  /** Top N 数量 */
  topN: number;
}

const CROWDING_THRESHOLD = 0.40;  // 40% 以上同因子主导 = 拥挤
const DISCOUNT_FACTOR = 0.50;     // 拥挤后权重 × 0.5

/**
 * 检测 Top N 中是否有因子拥挤
 */
export function detectCrowding(results: V2ScoreResult[], topN: number = 20): CrowdingResult {
  const picks = results.slice(0, Math.min(topN, results.length));
  const actualN = picks.length;

  const pillars: FactorPillar[] = [
    'valuation', 'quality', 'momentum', 'reversal',
    'moneyFlow', 'technical', 'turnover', 'wqAlpha',
  ];

  const pillarDominance: Record<FactorPillar, number> = {
    valuation: 0, quality: 0, momentum: 0, reversal: 0,
    moneyFlow: 0, technical: 0, turnover: 0, wqAlpha: 0,
  };

  const diagnostics: string[] = [];

  // 统计每只 Top N 股票中最大贡献因子
  for (const pick of picks) {
    const contrib = pick.contributions;
    if (!contrib) continue;

    let maxPillar: FactorPillar | null = null;
    let maxContrib = -Infinity;

    for (const p of pillars) {
      const c = contrib[p] ?? 0;
      if (c > maxContrib) {
        maxContrib = c;
        maxPillar = p;
      }
    }

    if (maxPillar && maxContrib > 0) {
      pillarDominance[maxPillar]++;
    }
  }

  // 检测哪些因子拥挤
  const crowdedPillars: FactorPillar[] = [];
  const crowdingDiscounts: Record<FactorPillar, number> = {
    valuation: 1, quality: 1, momentum: 1, reversal: 1,
    moneyFlow: 1, technical: 1, turnover: 1, wqAlpha: 1,
  };

  for (const p of pillars) {
    const ratio = pillarDominance[p] / actualN;
    if (ratio > CROWDING_THRESHOLD) {
      crowdedPillars.push(p);
      crowdingDiscounts[p] = DISCOUNT_FACTOR;
      diagnostics.push(
        `${p}: ${(ratio * 100).toFixed(0)}% Top${actualN} 主导（阈值 ${(CROWDING_THRESHOLD * 100).toFixed(0)}%），权重 ×${DISCOUNT_FACTOR}`
      );
    }
  }

  if (crowdedPillars.length > 0) {
    diagnostics.unshift(`拥挤检测：${crowdedPillars.length} 个因子拥挤 → 权重下调 ${((1 - DISCOUNT_FACTOR) * 100).toFixed(0)}%`);
  } else {
    diagnostics.push(`拥挤检测：正常（所有因子分布均匀）`);
  }

  return {
    pillarDominance,
    crowdedPillars,
    crowdingDiscounts,
    diagnostics,
    isCrowded: crowdedPillars.length > 0,
    topN: actualN,
  };
}

/**
 * 根据拥挤折扣重算 composite（原地修改）
 */
export function applyCrowdingDiscount(
  results: V2ScoreResult[],
  crowding: CrowdingResult
): V2ScoreResult[] {
  if (!crowding.isCrowded) return results;

  return results.map(r => {
    const contrib = r.contributions;
    if (!contrib) return r;

    // 重算 composite（权重应用拥挤折扣）
    const totalWeight = Object.values(r.weights || {}).reduce((s, v) => s + v, 0) || 100;
    const norm = 100 / totalWeight;

    let newComposite = 0;
    for (const [key, val] of Object.entries(contrib)) {
      const discount = crowding.crowdingDiscounts[key as FactorPillar] ?? 1;
      newComposite += val * discount;
    }

    return {
      ...r,
      composite: Math.round(newComposite * 100) / 100,
    };
  });
}
