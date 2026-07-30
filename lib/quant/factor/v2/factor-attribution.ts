/**
 * Factor Attribution — 实时绩效归因 (N-P0-2)
 *
 * 将每日持仓盈亏按买入时的因子贡献比例拆分到 8 大类因子，
 * 显示在持仓面板中。
 *
 * 算法：
 * 1. 买入时记录 factorContributions（scoreV2 的 contributions 字段）
 * 2. 盘后（15:00 或价格更新时），对每只持仓计算：
 *    - 日盈亏 = (todayClose - yesterdayClose) × volume
 *    - 因子因子盈亏 = 日盈亏 × (factorContribution / totalContribution)
 * 3. 汇总所有持仓得组合级因子归因
 */

import type { Position } from '@/lib/quant/types';

export type FactorPillar =
  | 'valuation' | 'quality' | 'momentum' | 'reversal'
  | 'moneyFlow' | 'technical' | 'turnover' | 'wqAlpha';

export const FACTOR_LABELS: Record<FactorPillar, string> = {
  valuation: '估值',
  quality: '质量',
  momentum: '动量',
  reversal: '反转',
  moneyFlow: '资金流',
  technical: '技术',
  turnover: '换手',
  wqAlpha: 'WQα',
};

export const FACTOR_COLORS: Record<FactorPillar, string> = {
  valuation: 'bg-blue-500',
  quality: 'bg-emerald-500',
  momentum: 'bg-orange-500',
  reversal: 'bg-pink-500',
  moneyFlow: 'bg-yellow-500',
  technical: 'bg-purple-500',
  turnover: 'bg-cyan-500',
  wqAlpha: 'bg-red-500',
};

export interface FactorAttribution {
  /** 因子 */
  pillar: FactorPillar;
  /** 该因子贡献的当日盈亏（元） */
  pnl: number;
  /** 该因子在买入时的贡献权重（%） */
  weight: number;
}

export interface PositionAttribution {
  /** 股票代码 */
  code: string;
  /** 股票名称 */
  name?: string;
  /** 当日盈亏 */
  dayPnl: number;
  /** 因子归因列表 */
  attributions: FactorAttribution[];
  /** 总贡献（用于比例计算） */
  totalContribution: number;
}

export interface PortfolioAttribution {
  /** 汇总：各因子合计贡献 */
  totalByPillar: Record<FactorPillar, number>;
  /** 个股归因 */
  byPosition: PositionAttribution[];
  /** 当日组合总盈亏 */
  totalDayPnl: number;
  /** 归因覆盖比例（有因子贡献的盈亏 / 总盈亏） */
  explanationRatio: number;
  /** 更新时间 */
  timestamp: number;
}

/**
 * 计算单只持仓的因子归因
 */
export function attributePositionPnl(
  position: Position,
  previousClose: number,
  name?: string
): PositionAttribution {
  const { factorContributions } = position;
  const dayPnl = (position.currentPrice - previousClose) * position.volume;

  // 无因子贡献记录 → 全部归"unexplained"
  if (!factorContributions || Object.keys(factorContributions).length === 0) {
    return {
      code: position.code,
      name,
      dayPnl,
      attributions: [],
      totalContribution: 0,
    };
  }

  const total = Object.values(factorContributions).reduce((s, v) => s + v, 0);
  const attributions: FactorAttribution[] = [];

  if (total <= 0) {
    return { code: position.code, name, dayPnl, attributions: [], totalContribution: 0 };
  }

  for (const [pillar, contrib] of Object.entries(factorContributions)) {
    if (contrib <= 0) continue;
    const weight = (contrib / total) * 100;
    attributions.push({
      pillar: pillar as FactorPillar,
      pnl: dayPnl * (contrib / total),
      weight,
    });
  }

  // 按绝对贡献降序排列
  attributions.sort((a, b) => Math.abs(b.pnl) - Math.abs(a.pnl));

  return {
    code: position.code,
    name,
    dayPnl,
    attributions,
    totalContribution: total,
  };
}

/**
 * 汇总组合级因子归因
 */
export function attributePortfolioPnl(
  positions: Position[],
  previousCloseMap: Map<string, number>,
  nameMap?: Map<string, string>
): PortfolioAttribution {
  const totalByPillar: Record<FactorPillar, number> = {
    valuation: 0, quality: 0, momentum: 0, reversal: 0,
    moneyFlow: 0, technical: 0, turnover: 0, wqAlpha: 0,
  };

  const byPosition: PositionAttribution[] = [];
  let totalDayPnl = 0;
  let explainedPnl = 0;

  for (const pos of positions) {
    const prevClose = previousCloseMap.get(pos.code);
    if (prevClose === undefined) {
      // 无昨收 → 无法计算日盈亏
      continue;
    }

    const attr = attributePositionPnl(pos, prevClose, nameMap?.get(pos.code));
    byPosition.push(attr);
    totalDayPnl += attr.dayPnl;

    if (attr.totalContribution > 0) {
      for (const a of attr.attributions) {
        totalByPillar[a.pillar] += a.pnl;
      }
      explainedPnl += attr.dayPnl;
    }
  }

  return {
    totalByPillar,
    byPosition: byPosition.sort((a, b) => Math.abs(b.dayPnl) - Math.abs(a.dayPnl)),
    totalDayPnl,
    explanationRatio: totalDayPnl !== 0 ? explainedPnl / totalDayPnl : 0,
    timestamp: Date.now(),
  };
}

/**
 * 获取昨日收盘价映射
 * 从持仓重建（lastClose = currentPrice 前一交易日的收盘）
 * 实际场景下需要从前一日缓存或 K 线获取
 */
export function buildPreviousCloseMap(
  positions: Position[],
  priceHistory: Map<string, number[]>  // code -> close[] (最近2天)
): Map<string, number> {
  const map = new Map<string, number>();
  for (const pos of positions) {
    const history = priceHistory.get(pos.code);
    if (history && history.length >= 2) {
      map.set(pos.code, history[history.length - 2]); // 前一交易日
    } else {
      // fallback: 用 avgCost 作为估计（不精确但可统计）
      map.set(pos.code, pos.avgCost || pos.currentPrice);
    }
  }
  return map;
}
