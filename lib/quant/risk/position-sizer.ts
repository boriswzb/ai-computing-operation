/**
 * Quant V3 — 高级仓位管理器 v2
 *
 * P0-1 重写：Kelly Criterion 作为主仓位算法。
 *
 * 业界标准（Kelly 1956 / Thorp 1969 / Rotando & Thorp 1992）：
 *   f* = (p * b - q) / b
 *   p = 胜率, b = 盈亏比 = avgWin / avgLoss, q = 1 - p
 *
 * V3 改进（vs 旧版后置修正）：
 *   1. Kelly 计算最优仓位比例 → 推导 shares（而非先算 shares 再调）
 *   2. 半 Kelly 保守化（×0.5，业界标准）
 *   3. 仓位上限 25%（单只不超过总资产 1/4）
 *   4. 连续亏损折扣：连亏 3+ 次 → ×0.7 → ×0.49 → ...
 *   5. 回撤预算限制：当前回撤达到 maxDrawdown 的 80% → 强制降到 floor
 *   6. 近期表现加权：最近 20 笔权重 40%，全局 60%
 *   7. 当前持仓数感知：不再硬编码 estimatedPositions=1
 */

import { KBar } from '../types';
import { ATR } from '../strategies/indicators';

// ==================== 配置 ====================

export interface PositionSizingConfig {
  /** 账户总资金 */
  accountBalance: number;
  /** 单笔最大风险比例（Kelly 模式下降级为 floor，默认 2%） */
  riskPerTrade?: number;
  /** 单只最大仓位比例（默认 25%） */
  maxPositionRatio?: number;
  /** 最大持仓股票数 */
  maxPositions?: number;
  /** 半 Kelly 系数（默认 0.5，即实际用 Kelly 值的 50%） */
  halfKelly?: number;
  /** Kelly 仓位上限（默认 0.25 = 25%） */
  kellyCeiling?: number;
  /** Kelly 仓位下限（默认 0.02 = 2%） */
  kellyFloor?: number;
  /** 最少交易笔数才启用 Kelly（默认 10） */
  minTradesForKelly?: number;
  /** 最大可接受回撤（默认 20%，用于回撤预算限制） */
  maxDrawdown?: number;
  /** 连续亏损折扣系数（默认 0.7） */
  consecutiveLossDiscount?: number;
  /** 近期窗口大小（默认 20） */
  recentWindow?: number;
  /** 是否启用波动率调整（默认 true） */
  useVolatilityAdjust?: boolean;
  /** 目标波动率（年化，默认 15%） */
  targetVolatility?: number;
  /** ATR 计算周期 */
  atrPeriod?: number;
  /** ATR 止损倍数 */
  atrStopMultiplier?: number;
}

export interface SizeResult {
  /** 建议买入股数（整手） */
  shares: number;
  /** 买入金额 */
  amount: number;
  /** 风险金额 */
  riskAmount: number;
  /** 仓位比例 */
  positionRatio: number;
  /** 使用方法 */
  method: 'kelly' | 'fixed' | 'volatility';
  /** 信号强度调整后的股数 */
  strengthAdjustedShares: number;
  /** Kelly 原始比例（诊断用） */
  kellyFraction?: number;
  /** 诊断信息 */
  diagnosis?: string;
  /** 警告 */
  warning?: string;
}

export interface HistoricalStats {
  totalTrades: number;
  winRate: number;          // 0-1
  avgWin: number;           // 平均盈利 %
  avgLoss: number;          // 平均亏损 %
  profitLossRatio: number;  // 盈亏比
  maxConsecutiveLoss: number;
  recentWinRate: number;     // 最近 N 笔胜率
  recentTrades: number;
  currentConsecutiveLoss: number;
  currentDrawdown: number;   // 0-1
}

// ==================== 核心仓位管理器 ====================

export class PositionSizer {
  private config: Required<PositionSizingConfig>;
  private stats: HistoricalStats = {
    totalTrades: 0, winRate: 0.5, avgWin: 0, avgLoss: 0,
    profitLossRatio: 1, maxConsecutiveLoss: 0,
    recentWinRate: 0.5, recentTrades: 0,
    currentConsecutiveLoss: 0, currentDrawdown: 0,
  };
  /** 外部传入的当前持仓数量（live-simulator 更新） */
  private _currentPositionCount = 0;

  constructor(config: PositionSizingConfig) {
    this.config = {
      accountBalance: config.accountBalance,
      riskPerTrade: config.riskPerTrade ?? 0.02,
      maxPositionRatio: config.maxPositionRatio ?? 0.25,
      maxPositions: config.maxPositions ?? 8,
      halfKelly: config.halfKelly ?? 0.5,
      kellyCeiling: config.kellyCeiling ?? 0.25,
      kellyFloor: config.kellyFloor ?? 0.02,
      minTradesForKelly: config.minTradesForKelly ?? 10,
      maxDrawdown: config.maxDrawdown ?? 0.20,
      consecutiveLossDiscount: config.consecutiveLossDiscount ?? 0.7,
      recentWindow: config.recentWindow ?? 20,
      useVolatilityAdjust: config.useVolatilityAdjust ?? true,
      targetVolatility: config.targetVolatility ?? 0.15,
      atrPeriod: config.atrPeriod ?? 14,
      atrStopMultiplier: config.atrStopMultiplier ?? 2.0,
    };
  }

  /** 更新账户余额 */
  updateBalance(balance: number): void {
    this.config.accountBalance = balance;
  }

  /** 更新历史统计（每次交易后调用） */
  updateHistoricalStats(stats: Partial<HistoricalStats>): void {
    this.stats = { ...this.stats, ...stats };
    if (this.stats.avgWin > 0 && this.stats.avgLoss > 0) {
      this.stats.profitLossRatio = this.stats.avgWin / this.stats.avgLoss;
    }
  }

  /** 设置当前持仓数（live-simulator 每次 tick 调用） */
  setCurrentPositionCount(count: number): void {
    this._currentPositionCount = count;
  }

  // ==================== 主计算 ====================

  /**
   * 计算建议仓位
   *
   * 新流程（P0-1）：
   *   Kelly f* → 半 Kelly → ceiling/floor → 连续亏损折扣 → 回撤预算限制
   *   → 波动率调整 → 信号强度调整 → 上限检查 → shares
   *
   * @param entryPrice 进场价格
   * @param atr ATR值（用于波动率调整和止损距离）
   * @param signalStrength 信号强度 0-1
   * @param stopLossPrice 止损价（可选）
   */
  calculate(
    entryPrice: number,
    atr?: number,
    signalStrength: number = 1.0,
    stopLossPrice?: number,
  ): SizeResult {
    const cfg = this.config;
    const diagnosis: string[] = [];

    // --- 0. 止损距离 ---
    let stopDistance: number;
    if (stopLossPrice && stopLossPrice > 0) {
      stopDistance = Math.abs(entryPrice - stopLossPrice);
    } else if (atr && atr > 0) {
      stopDistance = atr * cfg.atrStopMultiplier;
    } else {
      stopDistance = entryPrice * 0.05; // 默认 5%
    }

    if (stopDistance <= 0 || entryPrice <= 0) {
      return {
        shares: 0, amount: 0, riskAmount: 0, positionRatio: 0,
        method: 'fixed', strengthAdjustedShares: 0,
        warning: '止损距离或价格为 0', diagnosis: '无法计算',
      };
    }

    const riskAmount = cfg.accountBalance * cfg.riskPerTrade;

    // === 1. Kelly 最优比例 ===
    let fraction: number;
    let method: 'kelly' | 'fixed' | 'volatility' = 'kelly';
    let kellyFraction = 0;

    if (this.stats.totalTrades >= cfg.minTradesForKelly && this.stats.profitLossRatio > 0) {
      // --- 加权胜率（近期权重 40%） ---
      const blendedWinRate = this.stats.recentTrades >= 10
        ? this.stats.winRate * 0.6 + this.stats.recentWinRate * 0.4
        : this.stats.winRate;

      const p = blendedWinRate;
      const b = this.stats.profitLossRatio;
      const q = 1 - p;

      // Kelly 公式: f* = (p*b - q) / b
      kellyFraction = b > 0 ? (p * b - q) / b : 0;
      diagnosis.push(`Kelly f*=${(kellyFraction * 100).toFixed(1)}% (p=${(p * 100).toFixed(0)}% b=${b.toFixed(2)})`);

      // 半 Kelly
      fraction = kellyFraction * cfg.halfKelly;

      // ceiling / floor
      fraction = Math.max(cfg.kellyFloor, Math.min(fraction, cfg.kellyCeiling));
      diagnosis.push(`半Kelly=${(fraction * 100).toFixed(1)}%`);

      // --- 连续亏损折扣 ---
      if (this.stats.currentConsecutiveLoss >= 3) {
        const extra = this.stats.currentConsecutiveLoss - 2; // 从第 3 次开始打折
        const discount = Math.pow(cfg.consecutiveLossDiscount, extra);
        fraction *= discount;
        diagnosis.push(`连亏${this.stats.currentConsecutiveLoss}次 ×${discount.toFixed(2)}`);
      }

      // --- 回撤预算限制 ---
      const drawdownBudgetUsed = cfg.maxDrawdown > 0
        ? this.stats.currentDrawdown / cfg.maxDrawdown
        : 0;

      if (drawdownBudgetUsed > 0.8) {
        fraction = cfg.kellyFloor;
        diagnosis.push(`回撤已达上限${(drawdownBudgetUsed * 100).toFixed(0)}%，强制降至${(cfg.kellyFloor * 100).toFixed(0)}%`);
      } else if (drawdownBudgetUsed > 0.5) {
        const scale = 1 - (drawdownBudgetUsed - 0.5) * 2;
        fraction *= Math.max(0.3, scale);
        diagnosis.push(`回撤${(drawdownBudgetUsed * 100).toFixed(0)}% ×${scale.toFixed(2)}`);
      }

      fraction = Math.max(cfg.kellyFloor, fraction);
    } else {
      // 数据不足 → 固定比例
      fraction = cfg.riskPerTrade;
      method = 'fixed';
      diagnosis.push(`交易不足${cfg.minTradesForKelly}笔（${this.stats.totalTrades}），用固定${(fraction * 100).toFixed(0)}%`);
    }

    // === 2. 波动率调整 ===
    if (cfg.useVolatilityAdjust && atr && atr > 0) {
      const currentVol = (atr / entryPrice) * Math.sqrt(252);
      const volRatio = cfg.targetVolatility / Math.max(currentVol, 0.01);
      const volFactor = Math.min(1.5, Math.max(0.5, volRatio));
      fraction *= volFactor;
      diagnosis.push(`波动率调整 ×${volFactor.toFixed(2)}`);
      method = 'volatility';
    }

    // === 3. 信号强度调整 ===
    const strengthFactor = Math.min(1, Math.max(0.3, signalStrength));
    fraction *= strengthFactor;

    // === 4. 计算股数 ===
    const amount = cfg.accountBalance * fraction;
    let shares = Math.floor(amount / entryPrice / 100) * 100;

    // === 5. 单只上限 ===
    const maxSharesPerStock = Math.floor(
      (cfg.accountBalance * cfg.maxPositionRatio) / entryPrice / 100
    ) * 100;
    shares = Math.min(shares, maxSharesPerStock);

    // === 6. 持仓数量感知（不再硬编码 1） ===
    if (this._currentPositionCount >= cfg.maxPositions) {
      diagnosis.push(`已达最大持仓数${cfg.maxPositions}`);
      shares = 0; // 不推荐加仓，但不强制拒绝（由引擎层决定）
    }

    // === 7. 最低 1 手 ===
    if (shares > 0 && shares < 100) {
      diagnosis.push('不足1手，调整为100股');
      shares = 100;
    }

    const finalAmount = shares * entryPrice;
    const positionRatio = finalAmount / cfg.accountBalance;

    return {
      shares,
      amount: finalAmount,
      riskAmount,
      positionRatio,
      method,
      strengthAdjustedShares: shares,
      kellyFraction: method === 'kelly' ? kellyFraction : undefined,
      diagnosis: diagnosis.join(' → '),
      warning: positionRatio > 0.20 ? '⚠️ 仓位超过 20%' : undefined,
    };
  }

  // ==================== ATR / 波动率工具 ====================

  /** 从 K 线计算 ATR */
  static computeATR(kbars: KBar[], period: number = 14): number {
    if (kbars.length < period + 1) return 0;
    const highs = kbars.map(k => k.high);
    const lows = kbars.map(k => k.low);
    const closes = kbars.map(k => k.close);
    const atrValues = ATR(highs, lows, closes, period);
    return atrValues[atrValues.length - 1] ?? 0;
  }

  /** 计算历史波动率（年化） */
  static computeHistoricalVolatility(kbars: KBar[], period: number = 20): number {
    if (kbars.length < period + 1) return 0.15;
    const closes = kbars.map(k => k.close);
    const returns: number[] = [];
    for (let i = 1; i < closes.length; i++) {
      returns.push((closes[i] - closes[i - 1]) / closes[i - 1]);
    }
    const recent = returns.slice(-period);
    const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
    const variance = recent.reduce((sum, r) => sum + (r - mean) ** 2, 0) / recent.length;
    return Math.sqrt(variance) * Math.sqrt(252);
  }
}