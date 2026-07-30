/**
 * AutoBot 选股引擎 — 基于系统现有推荐/分析 API
 *
 * 流水线：候选股获取 → K线数据 → 策略信号 → 评分排序 → 仓位计算
 */

import { shortTermSignal, longTermSignal, type StrategyConfig } from './autobot-engine';

export interface StockCandidate {
  code: string;
  name: string;
  price: number;
  volume: number;
  changePercent: number;
  // 评分
  compositeScore: number;
  // 策略信号
  signals: {
    shortTerm: { signal: string; strength: number; reason: string };
    longTerm: { signal: string; strength: number; reason: string };
  };
  // K线数据摘要
  kline: {
    prices: number[];
    volumes: number[];
    close: number;
  };
  // 买入建议
  recommendation: {
    strategy: 'short_term' | 'long_term';
    score: number;       // 综合评分 (0-100)
    positionSize: number; // 建议买入金额
    reason: string;
  } | null;
}

// ==================== 候选股获取 ====================

async function fetchFromScreener(template: string, limit = 20): Promise<any[]> {
  try {
    const res = await fetch(`http://localhost:3000/api/stock/screener?template=${template}&limit=${limit}`, {
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    if (!json.success) return [];
    return json.data?.results || json.data || [];
  } catch {
    return [];
  }
}

async function fetchKline(code: string, count = 30): Promise<{ prices: number[]; volumes: number[] }> {
  try {
    const res = await fetch(`http://localhost:3000/api/stock/kline?code=${code}&period=day&count=${count}`, {
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return { prices: [], volumes: [] };
    const json = await res.json();
    if (!json.success || !json.data) return { prices: [], volumes: [] };
    const prices = json.data.map((b: any) => b.close);
    const volumes = json.data.map((b: any) => b.volume);
    return { prices, volumes };
  } catch {
    return { prices: [], volumes: [] };
  }
}

// ==================== 候选股筛选 ====================

export async function selectCandidates(
  strategies: StrategyConfig[],
  existingCodes: Set<string>
): Promise<StockCandidate[]> {
  const candidates: StockCandidate[] = [];
  const seenCodes = new Set<string>(existingCodes);

  // 短线候选：KDJ 超卖（均值回归策略）
  const shortTermCandidates = await fetchFromScreener('kdjOversold', 15);
  // 如果没有 KDJ 超卖，尝试布林带下轨
  const bollCandidates = shortTermCandidates.length < 5
    ? await fetchFromScreener('boll_below_lower', 15)
    : [];

  // 长线候选：20日动量（强势动量策略）
  const longTermCandidates = await fetchFromScreener('momentum20Up', 15);
  // 备选：强动量模板
  const strongMomCandidates = longTermCandidates.length < 5
    ? await fetchFromScreener('strongMomentum', 15)
    : [];

  // 去重合并
  const allCandidates = [
    ...shortTermCandidates.map((s: any) => ({ ...s, _source: 'short' })),
    ...bollCandidates.map((s: any) => ({ ...s, _source: 'short' })),
    ...longTermCandidates.map((s: any) => ({ ...s, _source: 'long' })),
    ...strongMomCandidates.map((s: any) => ({ ...s, _source: 'long' })),
  ];

  for (const stock of allCandidates) {
    const code = stock.code;
    if (!code || seenCodes.has(code)) continue;
    seenCodes.add(code);

    // 获取 K 线数据
    const { prices, volumes } = await fetchKline(code, 30);
    if (prices.length < 20) continue;

    const close = prices[prices.length - 1];

    // 策略信号
    const shortSig = shortTermSignal(prices, volumes);
    const longSig = longTermSignal(prices, volumes);

    // 综合评分
    const compositeScore = stock.compositeScore || 50;

    // 买入建议
    let recommendation: StockCandidate['recommendation'] = null;

    // 短线买入信号
    if (shortSig.signal === 'BUY' && shortSig.strength > 0.3) {
      const strategy = strategies.find(s => s.type === 'short_term');
      if (strategy) {
        recommendation = {
          strategy: 'short_term',
          score: Math.round((compositeScore * 0.4 + shortSig.strength * 100 * 0.6) * 100) / 100,
          positionSize: 0, // 由调用方计算
          reason: shortSig.reason,
        };
      }
    }

    // 长线买入信号（优先级更高）
    if (longSig.signal === 'BUY' && longSig.strength > 0.4) {
      const strategy = strategies.find(s => s.type === 'long_term');
      if (strategy) {
        const longScore = Math.round((compositeScore * 0.5 + longSig.strength * 100 * 0.5) * 100) / 100;
        // 长线信号更强时覆盖短线建议
        if (!recommendation || longScore > recommendation.score) {
          recommendation = {
            strategy: 'long_term',
            score: longScore,
            positionSize: 0,
            reason: longSig.reason,
          };
        }
      }
    }

    candidates.push({
      code,
      name: stock.name || code,
      price: close,
      volume: volumes[volumes.length - 1] || 0,
      changePercent: stock.changePercent || 0,
      compositeScore,
      signals: {
        shortTerm: shortSig,
        longTerm: longSig,
      },
      kline: { prices, volumes, close },
      recommendation,
    });
  }

  // 按评分降序排序
  candidates.sort((a, b) => {
    const scoreA = a.recommendation?.score || 0;
    const scoreB = b.recommendation?.score || 0;
    return scoreB - scoreA;
  });

  return candidates;
}

// ==================== 仓位计算 ====================

export function allocatePositions(
  candidates: StockCandidate[],
  availableCash: number,
  strategies: StrategyConfig[]
): StockCandidate[] {
  const result: StockCandidate[] = [];
  let remainingCash = availableCash;

  // 按策略分组
  const shortTermCandidates = candidates.filter(c => c.recommendation?.strategy === 'short_term');
  const longTermCandidates = candidates.filter(c => c.recommendation?.strategy === 'long_term');

  for (const group of [longTermCandidates, shortTermCandidates]) {
    if (group.length === 0) continue;
    const strategy = strategies.find(s => s.type === group[0].recommendation?.strategy);
    if (!strategy) continue;

    // 该策略可用现金 = 总现金 × 权重
    const strategyCash = availableCash * strategy.weight;

    for (const candidate of group) {
      // 单股最大仓位
      const maxPositionCash = Math.min(
        strategyCash * 0.4, // 单只最多占策略资金的 40%
        availableCash * strategy.positionSize // 不超过总现金的单股上限
      );

      // 可买股数（100 股整数倍，最小 100 股）
      const volume = Math.floor(maxPositionCash / candidate.price / 100) * 100;
      const cost = volume * candidate.price;

      if (volume < 100 || cost > remainingCash) {
        candidate.recommendation = null; // 资金不足，不推荐
        continue;
      }

      candidate.recommendation!.positionSize = cost;
      remainingCash -= cost;
      result.push(candidate);
    }
  }

  return result;
}
