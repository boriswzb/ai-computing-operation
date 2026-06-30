/**
 * Quant V3 — 熊市熔断机制（P0-2 新增）
 *
 * 三层熔断，优先级：回撤 > 日亏损 > 市场状态
 *
 * 1. 市场状态熔断：strong_downtrend → 自动禁止开新仓，总仓位 ≤ bearMaxPosition
 * 2. 日亏损熔断：当日亏损 ≥ dailyLossLimit → 停止开新仓
 * 3. 回撤熔断：总回撤 ≥ maxDrawdown → 强制清仓
 *
 * 熔断状态会恢复：市场恢复 → 解除
 */

import type { MarketRegime } from '../market/market-regime';
import type { Account } from '../types';

export type CircuitBreakerState = 'normal' | 'bear_defense' | 'daily_loss' | 'max_drawdown';

export interface CircuitBreakerResult {
  state: CircuitBreakerState;
  allowNewPositions: boolean;
  allowAddPositions: boolean;
  maxPositionRatio: number;
  maxTotalPositionRatio: number;
  triggerLiquidation: boolean;
  diagnosis: string;
  /** 是否有新事件（用于持久化日志） */
  event?: { type: string; reason: string };
}

export interface RiskConfig {
  stopLossPct: number;
  stopProfitPct: number;
  dailyLossLimitPct: number;
  maxDrawdownPct: number;
  maxPositionRatio: number;
  maxTotalPositionRatio: number;
  maxPositions: number;
  bearMarketAutoDefense: boolean;
  bearMarketMaxPositionRatio: number;
}

export const DEFAULT_RISK_CONFIG: RiskConfig = {
  stopLossPct: 0.07,
  stopProfitPct: 0.15,
  dailyLossLimitPct: 0.05,
  maxDrawdownPct: 0.20,
  maxPositionRatio: 0.15,
  maxTotalPositionRatio: 0.80,
  maxPositions: 8,
  bearMarketAutoDefense: true,
  bearMarketMaxPositionRatio: 0.30,
};

export class CircuitBreaker {
  private config: RiskConfig;
  private previousRegime: MarketRegime = 'uncertain';
  private dailyStartEquity = 0;
  private dailyStartDate = '';
  private peakEquity = 0;
  private state: CircuitBreakerState = 'normal';

  constructor(config: Partial<RiskConfig> = {}) {
    this.config = { ...DEFAULT_RISK_CONFIG, ...config };
  }

  /** 每日重置 */
  resetDaily(equity: number, date: string): void {
    if (date !== this.dailyStartDate) {
      this.dailyStartEquity = equity;
      this.dailyStartDate = date;
    }
    this.peakEquity = Math.max(this.peakEquity, equity);
  }

  /**
   * 主检测
   * @param regime 当前市场状态
   * @param totalAssets 账户总资产
   */
  check(regime: MarketRegime, totalAssets: number): CircuitBreakerResult {
    const diagnosis: string[] = [];
    let state: CircuitBreakerState = 'normal';
    let allowNew = true;
    let allowAdd = true;
    let maxPosRatio = this.config.maxPositionRatio;
    let maxTotalRatio = this.config.maxTotalPositionRatio;
    let triggerLiquidation = false;
    let event: { type: string; reason: string } | undefined;

    // === 第三层：回撤熔断 ===
    const currentDrawdown = this.peakEquity > 0
      ? (this.peakEquity - totalAssets) / this.peakEquity
      : 0;

    if (currentDrawdown >= this.config.maxDrawdownPct) {
      state = 'max_drawdown';
      allowNew = false;
      allowAdd = false;
      maxPosRatio = 0;
      maxTotalRatio = 0;
      triggerLiquidation = true;
      if (this.state !== 'max_drawdown') {
        diagnosis.push(
          `🚨 回撤熔断 ${(currentDrawdown * 100).toFixed(1)}% ≥ ${(this.config.maxDrawdownPct * 100).toFixed(0)}%`
        );
        this.state = 'max_drawdown';
        event = { type: 'max_drawdown', reason: diagnosis[0] };
      }
      return { state, allowNewPositions: allowNew, allowAddPositions: allowAdd, maxPositionRatio: maxPosRatio, maxTotalPositionRatio: maxTotalRatio, triggerLiquidation, diagnosis: diagnosis.join(' | ') || '回撤熔断持续中', event };
    }

    // === 第二层：日亏损熔断 ===
    if (this.dailyStartEquity > 0) {
      const dailyLoss = this.dailyStartEquity - totalAssets;
      const dailyLossPct = dailyLoss / this.dailyStartEquity;
      if (dailyLossPct >= this.config.dailyLossLimitPct) {
        state = 'daily_loss';
        allowNew = false;
        allowAdd = false;
        diagnosis.push(`⚠️ 日亏损 ${(dailyLossPct * 100).toFixed(1)}% ≥ ${(this.config.dailyLossLimitPct * 100).toFixed(0)}%，停开新仓`);
        if (currentDrawdown >= this.config.maxDrawdownPct * 0.8) {
          maxTotalRatio = Math.min(maxTotalRatio, 0.20);
          diagnosis.push('回撤接近上限 → 仓位 ≤ 20%');
        }
      }
    }

    // === 第一层：熊市防御 ===
    if (this.config.bearMarketAutoDefense && state === 'normal') {
      const wasInBear = this.previousRegime === 'strong_downtrend';

      // 从熊市恢复
      if (wasInBear && regime !== 'strong_downtrend' && regime !== 'weak_downtrend') {
        diagnosis.push(`✅ 熊市防御解除 → ${regime}`);
        this.state = 'normal';
        this.previousRegime = regime;
        return {
          state: 'normal', allowNewPositions: true, allowAddPositions: true,
          maxPositionRatio: this.config.maxPositionRatio,
          maxTotalPositionRatio: this.config.maxTotalPositionRatio,
          triggerLiquidation: false, diagnosis: diagnosis.join(' | '),
          event: { type: 'bear_exit', reason: `市场从强下跌恢复至 ${regime}` },
        };
      }

      if (regime === 'strong_downtrend') {
        state = 'bear_defense';
        allowNew = false;
        allowAdd = false;
        maxPosRatio = Math.min(maxPosRatio, this.config.bearMarketMaxPositionRatio / 8);
        maxTotalRatio = this.config.bearMarketMaxPositionRatio;
        if (!wasInBear) {
          diagnosis.push(`🐻 进入熊市防御！总仓位 ≤ ${(maxTotalRatio * 100).toFixed(0)}%，禁止开新仓`);
          this.previousRegime = regime;
          this.state = 'bear_defense';
          event = { type: 'bear_enter', reason: `市场进入强下跌 (${regime})` };
          return { state, allowNewPositions: allowNew, allowAddPositions: allowAdd, maxPositionRatio: maxPosRatio, maxTotalPositionRatio: maxTotalRatio, triggerLiquidation: false, diagnosis: diagnosis.join(' | '), event };
        }
      } else if (regime === 'weak_downtrend') {
        state = 'bear_defense';
        allowNew = false;
        allowAdd = false;
        maxTotalRatio = Math.min(maxTotalRatio, 0.50);
        diagnosis.push(`🐻 弱熊市防御，总仓位 ≤ 50%`);
      }
    }

    this.previousRegime = regime;
    this.state = state;

    return {
      state, allowNewPositions: allowNew, allowAddPositions: allowAdd,
      maxPositionRatio: maxPosRatio, maxTotalPositionRatio: maxTotalRatio,
      triggerLiquidation, diagnosis: diagnosis.join(' | ') || '正常交易', event,
    };
  }

  getState(): CircuitBreakerState { return this.state; }

  getCurrentDrawdown(): number {
    return this.peakEquity > 0 ? (this.peakEquity - this.dailyStartEquity) / this.peakEquity : 0;
  }

  /** 手动重置（清仓后调用） */
  resetPeak(equity: number): void {
    this.peakEquity = equity;
    this.state = 'normal';
  }
}