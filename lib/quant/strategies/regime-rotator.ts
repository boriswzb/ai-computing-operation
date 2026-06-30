/**
 * Quant V3 — 市场状态自适应策略轮动 (P2-8)
 *
 * 核心思想：不同市场环境需要不同策略。
 *   - 强牛市 → 动量/MACD 追涨
 *   - 弱牛市 → 高股息 + 动量混合
 *   - 震荡/不确定 → 反转/RSI 低吸高抛
 *   - 弱熊市 → 低波动 + 高股息（防御）
 *   - 强熊市 → 仅低波动（防守），或空仓
 *   - 高波动 → 布林带/均值回归
 *
 * 轮动表来自业界实证（AQR/Research Affiliates 因子择时研究）：
 */

import type { MarketRegime } from '../market/market-regime';
import type { Strategy } from './strategy-engine';

// ==================== 策略类型 ====================

export type StrategyKey =
  | 'macd' | 'kdj' | 'ma' | 'bollinger' | 'rsi'
  | 'williams' | 'bias' | 'mfi' | 'stochastic' | 'volume' | 'composite'
  | 'highdiv' | 'lowvol';

// ==================== 轮动表 ====================

/**
 * 每个市场状态对应的策略权重
 * 权重总和 = 100，引擎按权重分配信号投票权
 */
export const REGIME_STRATEGY_WEIGHTS: Record<MarketRegime, Record<StrategyKey, number>> = {
  // 强牛市：动量策略为主（追涨），反转策略为辅
  strong_uptrend: {
    macd: 20, ma: 20, bollinger: 15,
    volume: 15, kdj: 10, rsi: 5,
    mfi: 5, composite: 10,
    williams: 0, bias: 0, stochastic: 0,
    highdiv: 0, lowvol: 0,
  },

  // 弱牛市：动量 + 高股息各半
  weak_uptrend: {
    macd: 15, ma: 10, highdiv: 20,
    bollinger: 10, kdj: 10, rsi: 10,
    mfi: 5, composite: 10, volume: 5,
    williams: 0, bias: 5, stochastic: 0,
    lowvol: 0,
  },

  // 不确定/震荡：反转策略为主
  uncertain: {
    rsi: 20, williams: 15, bias: 15,
    bollinger: 15, kdj: 10, stochastic: 10,
    mfi: 5, macd: 5, volume: 5,
    ma: 0, composite: 0, highdiv: 0, lowvol: 0,
  },

  // 弱熊市：防御为主，少量反转
  weak_downtrend: {
    highdiv: 30, lowvol: 25,
    bias: 15, rsi: 15, williams: 10,
    stochastic: 5,
    macd: 0, ma: 0, bollinger: 0,
    kdj: 0, mfi: 0, volume: 0, composite: 0,
  },

  // 强熊市：纯防御或空仓（由 CircuitBreaker 控制）
  strong_downtrend: {
    lowvol: 50, highdiv: 50,
    macd: 0, kdj: 0, ma: 0, bollinger: 0, rsi: 0,
    williams: 0, bias: 0, mfi: 0, stochastic: 0,
    volume: 0, composite: 0,
  },

  // 高波动：布林带 + 均值回归
  high_volatility: {
    bollinger: 25, bias: 20, rsi: 15,
    williams: 15, stochastic: 10, lowvol: 10,
    mfi: 5,
    macd: 0, ma: 0, kdj: 0, volume: 0,
    composite: 0, highdiv: 0,
  },

  // 低波动：动量 + 反转混合
  low_volatility: {
    macd: 20, ma: 15, bollinger: 15,
    rsi: 15, kdj: 10, volume: 10,
    mfi: 5, composite: 10,
    williams: 0, bias: 0, stochastic: 0,
    highdiv: 0, lowvol: 0,
  },
};

// ==================== 策略轮动器 ====================

export interface RotationPlan {
  regime: MarketRegime;
  strategies: { key: StrategyKey; weight: number }[];
}

export class StrategyRotator {
  private currentRegime: MarketRegime = 'uncertain';
  private currentPlan: RotationPlan | null = null;

  /**
   * 根据市场状态生成轮动计划
   */
  rotate(regime: MarketRegime): RotationPlan {
    const weights = REGIME_STRATEGY_WEIGHTS[regime];
    if (!weights) {
      // fallback to uncertain
      return this.rotate('uncertain');
    }

    const strategies = Object.entries(weights)
      .filter(([_, w]) => w > 0)
      .map(([key, weight]) => ({ key: key as StrategyKey, weight }))
      .sort((a, b) => b.weight - a.weight);

    this.currentRegime = regime;
    this.currentPlan = { regime, strategies };
    return this.currentPlan;
  }

  /**
   * 获取当前轮动计划
   */
  getCurrentPlan(): RotationPlan | null {
    return this.currentPlan;
  }

  /**
   * 获取当前市场状态
   */
  getCurrentRegime(): MarketRegime {
    return this.currentRegime;
  }

  /**
   * 获取当前状态下的策略推荐（前 N 个）
   */
  getTopStrategies(n: number = 3): StrategyKey[] {
    if (!this.currentPlan) return ['macd', 'ma', 'rsi'];
    return this.currentPlan.strategies.slice(0, n).map(s => s.key);
  }

  /**
   * 判断是否需要切换策略（状态变化时）
   */
  needsRotation(newRegime: MarketRegime): boolean {
    return newRegime !== this.currentRegime;
  }

  /**
   * 生成策略切换日志
   */
  getRotationLog(newRegime: MarketRegime): string {
    const oldPlan = this.currentPlan;
    const newPlan = this.rotate(newRegime);

    if (!oldPlan) {
      return `[Rotation] 初始 ${newRegime} → ${newPlan.strategies.slice(0, 3).map(s => s.key).join('/')}`;
    }

    const oldTop = oldPlan.strategies.slice(0, 3).map(s => s.key);
    const newTop = newPlan.strategies.slice(0, 3).map(s => s.key);
    const changed = oldTop.join('/') !== newTop.join('/');

    if (changed) {
      return `[Rotation] ${oldPlan.regime}→${newRegime}: ${oldTop.join('/')} ⇒ ${newTop.join('/')}`;
    }
    return `[Rotation] ${newRegime} 保持: ${newTop.join('/')}`;
  }
}