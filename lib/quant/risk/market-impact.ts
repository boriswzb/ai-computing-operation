/**
 * Quant V3 — 市场冲击模型（P0-2 新增）
 *
 * 替代固定滑点 bps 模型，引入：
 * 1. Almgren-Chriss 市场冲击 — 基于订单量 / 成交量比例
 * 2. 波动率调整 — 高波动日滑点自然更大
 * 3. 买卖价差估计
 * 4. VWAP/TWAP 拆单算法
 *
 * 冲击 = η * σ * sqrt(Q/V) * sign(direction)
 *   η: 冲击系数 (默认 0.5)
 *   σ: 股票日波动率 (年化 / sqrt(252))
 *   Q: 本次订单股数
 *   V: 当日已成交量
 */

import type { KBar } from '../types';

// ==================== 类型定义 ====================

export interface MarketImpactConfig {
  eta: number;                // 冲击系数 (默认0.5，股票约0.3-0.8)
  permanentImpactRatio: number; // 永久冲击 / 暂时冲击比 (默认0.3)
  spreadBps: number;          // 基础买卖价差 bps (默认2bps)
  minSlippageBps: number;     // 最小滑点 (默认1bps)
  maxSlippageBps: number;     // 最大滑点 (默认50bps)
  volatilityWindow: number;   // 波动率计算窗口 (交易日)
}

export const DEFAULT_MARKET_IMPACT_CONFIG: MarketImpactConfig = {
  eta: 0.5,
  permanentImpactRatio: 0.3,
  spreadBps: 2,
  minSlippageBps: 1,
  maxSlippageBps: 50,
  volatilityWindow: 20,
};

export interface MarketImpactResult {
  temporaryImpact: number;    // 暂时冲击 (bps)
  permanentImpact: number;    // 永久冲击 (bps)
  totalImpact: number;        // 总冲击 (bps)
  spread: number;             // 买卖价差 (bps)
  effectiveSlippage: number;  // 有效滑点 (bps)
  participationRate: number;  // 订单占成交量比例 Q/V
  isLiquid: boolean;          // 是否足够流动性
}

export interface OrderSlice {
  volume: number;             // 本次执行股数
  price: number;              // 预期成交价
  expectedImpact: number;     // 冲击 (bps)
  timestamp: number;          // 预期执行时间戳
  sliceIndex: number;         // 第几片
  totalSlices: number;        // 总共几片
}

// ==================== 核心冲击模型 ====================

/**
 * 计算单笔订单的市场冲击
 *
 * @param orderVolume  订单股数
 * @param price        当前价格
 * @param dailyVolume  当日成交量 (手 × 100 或直接用股数)
 * @param annualizedVol 年化波动率 (如 0.35 表示 35%)
 * @param direction    方向 'long'=买入, 'short'=卖出
 * @param config       冲击系数配置
 */
export function computeMarketImpact(
  orderVolume: number,
  price: number,
  dailyVolume: number,
  annualizedVol: number,
  direction: 'long' | 'short',
  config: MarketImpactConfig = DEFAULT_MARKET_IMPACT_CONFIG,
): MarketImpactResult {
  // 参与率 Q/V（注意：dailyVolume 可能是手，需要统一单位）
  const participationRate = dailyVolume > 0 ? orderVolume / dailyVolume : 1;

  // 日波动率
  const dailyVol = annualizedVol / Math.sqrt(252);

  // Almgren-Chriss: 冲击 = η * σ_daily * sqrt(Q/V)
  let temporaryImpact: number;
  if (participationRate > 0 && dailyVol > 0) {
    temporaryImpact = config.eta * dailyVol * Math.sqrt(Math.min(participationRate, 1));
  } else {
    temporaryImpact = config.minSlippageBps / 10000;
  }

  // 永久冲击
  const permanentImpact = temporaryImpact * config.permanentImpactRatio;

  // 总冲击 (暂时 + 永久)
  const totalImpact = temporaryImpact + permanentImpact;

  // 买卖价差成本
  const spread = config.spreadBps / 10000;

  // 有效滑点 = 总冲击 + 买卖价差，限制在 [min, max]
  let effectiveSlippage = totalImpact + spread;
  effectiveSlippage = Math.max(config.minSlippageBps / 10000, effectiveSlippage);
  effectiveSlippage = Math.min(config.maxSlippageBps / 10000, effectiveSlippage);

  // 流动性判断：参与率 > 20% 视为流动性不足
  const isLiquid = participationRate < 0.2;

  return {
    temporaryImpact: temporaryImpact * 10000, // 转 bps
    permanentImpact: permanentImpact * 10000,
    totalImpact: totalImpact * 10000,
    spread: spread * 10000,
    effectiveSlippage: effectiveSlippage * 10000,
    participationRate,
    isLiquid,
  };
}

/**
 * 从K线计算历史波动率
 */
export function computeHistoricalVolatility(
  bars: KBar[],
  window: number = 20,
): number {
  if (bars.length < 2) return 0.3; // 默认30%年化

  const recent = bars.slice(-Math.min(window + 1, bars.length));
  const returns: number[] = [];

  for (let i = 1; i < recent.length; i++) {
    if (recent[i - 1].close > 0) {
      const ret = Math.log(recent[i].close / recent[i - 1].close);
      if (isFinite(ret)) returns.push(ret);
    }
  }

  if (returns.length < 2) return 0.3;

  const mean = returns.reduce((s, r) => s + r, 0) / returns.length;
  const variance = returns.reduce((s, r) => s + (r - mean) ** 2, 0) / (returns.length - 1);
  const dailyStd = Math.sqrt(variance);

  // 年化
  return dailyStd * Math.sqrt(252);
}

/**
 * 计算基于 K 线的当日成交量（手转股）
 */
export function estimateDailyVolume(bars: KBar[], multiplier: number = 100): number {
  if (bars.length === 0) return 0;
  const latest = bars[bars.length - 1];
  // volume 在 KBar 一般是手，乘100转股
  return (latest.volume || 0) * multiplier;
}

// ==================== 拆单算法 ====================

/**
 * VWAP 拆单：按历史成交量分布比例拆分大单
 *
 * @param totalVolume  总股数
 * @param prices       各时段的预计价格（如日内的5分钟K线）
 * @param volumes      各时段的成交量
 * @param currentPrice 当前价格
 * @param annualizedVol 年化波动率
 * @param config       冲击配置
 */
export function generateVWAPSlices(
  totalVolume: number,
  prices: number[],
  volumes: number[],
  currentPrice: number,
  annualizedVol: number,
  config: MarketImpactConfig = DEFAULT_MARKET_IMPACT_CONFIG,
): OrderSlice[] {
  const totalVol = volumes.reduce((s, v) => s + v, 0);
  const numSlices = prices.length;

  if (totalVol <= 0 || numSlices === 0) {
    return [{
      volume: totalVolume,
      price: currentPrice,
      expectedImpact: config.minSlippageBps,
      timestamp: Date.now(),
      sliceIndex: 0,
      totalSlices: 1,
    }];
  }

  const slices: OrderSlice[] = [];
  let remaining = totalVolume;
  const baseTimestamp = Date.now();
  const sliceIntervalMs = 5 * 60 * 1000; // 5分钟一片

  for (let i = 0; i < numSlices && remaining > 0; i++) {
    const sliceVolume = Math.min(
      Math.floor((volumes[i] / totalVol) * totalVolume / 100) * 100,
      remaining
    );
    if (sliceVolume < 100) continue;

    const impact = computeMarketImpact(
      sliceVolume, prices[i], volumes[i],
      annualizedVol, 'long', config
    );

    slices.push({
      volume: sliceVolume,
      price: prices[i] * (1 + impact.effectiveSlippage / 10000),
      expectedImpact: impact.effectiveSlippage,
      timestamp: baseTimestamp + i * sliceIntervalMs,
      sliceIndex: i,
      totalSlices: numSlices,
    });

    remaining -= sliceVolume;
  }

  // 残余
  if (remaining >= 100 && slices.length > 0) {
    slices[slices.length - 1].volume += Math.floor(remaining / 100) * 100;
  }

  return slices;
}

/**
 * TWAP 拆单：等时间间隔均匀拆分
 *
 * @param totalVolume   总股数
 * @param numSlices     分几片（默认根据单笔最大量计算）
 * @param maxSliceRate  单片最大占日均量比例 (默认5%)
 * @param dailyVolume   日均成交量(股)
 * @param currentPrice  当前价格
 * @param annualizedVol 年化波动率
 * @param direction     方向
 * @param config        冲击配置
 */
export function generateTWAPSlices(
  totalVolume: number,
  numSlices: number | undefined,
  maxSliceRate: number,
  dailyVolume: number,
  currentPrice: number,
  annualizedVol: number,
  direction: 'long' | 'short',
  config: MarketImpactConfig = DEFAULT_MARKET_IMPACT_CONFIG,
): OrderSlice[] {
  // 自动计算片数：确保单片不超 maxSliceRate 的日均量
  const maxSliceVolume = Math.floor(dailyVolume * maxSliceRate / 100) * 100;
  const autoSlices = maxSliceVolume > 0
    ? Math.ceil(totalVolume / maxSliceVolume)
    : 5;
  const slices = numSlices || Math.max(3, Math.min(autoSlices, 20));

  const perSlice = Math.floor(totalVolume / slices / 100) * 100;
  const result: OrderSlice[] = [];
  const baseTimestamp = Date.now();
  const sliceIntervalMs = 10 * 60 * 1000; // 10分钟一片

  let remaining = totalVolume;

  for (let i = 0; i < slices && remaining >= 100; i++) {
    const sliceVolume = Math.min(perSlice, Math.floor(remaining / 100) * 100);

    const impact = computeMarketImpact(
      sliceVolume, currentPrice,
      dailyVolume / slices, // 每片预期的成交量
      annualizedVol, direction, config
    );

    const sign = direction === 'long' ? 1 : -1;
    result.push({
      volume: sliceVolume,
      price: currentPrice * (1 + sign * impact.effectiveSlippage / 10000),
      expectedImpact: impact.effectiveSlippage,
      timestamp: baseTimestamp + i * sliceIntervalMs,
      sliceIndex: i,
      totalSlices: slices,
    });

    remaining -= sliceVolume;
  }

  // 残余
  if (remaining >= 100 && result.length > 0) {
    result[result.length - 1].volume += Math.floor(remaining / 100) * 100;
  }

  return result;
}

/**
 * 智能判断是否需要拆单
 */
export function shouldSliceOrder(
  orderVolume: number,
  dailyVolume: number,
  participationThreshold: number = 0.05,
): boolean {
  if (dailyVolume <= 0) return false;
  return (orderVolume / dailyVolume) > participationThreshold;
}

/**
 * 便利函数：从订单信息一步计算有效滑点
 */
export function getEffectiveSlippage(
  orderVolume: number,
  price: number,
  bars: KBar[],
  direction: 'long' | 'short',
  config: MarketImpactConfig = DEFAULT_MARKET_IMPACT_CONFIG,
): { slippageBps: number; impact: MarketImpactResult } {
  const dailyVolume = estimateDailyVolume(bars);
  const vol = computeHistoricalVolatility(bars, config.volatilityWindow);
  const impact = computeMarketImpact(orderVolume, price, dailyVolume, vol, direction, config);
  return { slippageBps: impact.effectiveSlippage, impact };
}
