/**
 * Quant V3 — 网格交易策略 (P1-6)
 *
 * 经典均值回归策略，适合震荡市场：
 * 1. 网格交易：围绕基准价（N日均线）设置等间距买卖档位
 *    价格每下跌 X% → 买入一份；每上涨 X% → 卖出一份
 * 2. 金字塔加仓：首次建仓仅投入部分资金，后续逐步加仓（倒金字塔）
 *
 * 与策略轮动器联动：震荡市场状态 → 自动启用网格策略
 */

import type { KBar, Signal, Direction } from '@/lib/quant/types';

// ==================== 配置 ====================

export interface GridStrategyConfig {
  /** 基准价计算周期（日线，默认 20） */
  pivotPeriod: number;
  /** 网格间距（百分比，默认 0.02 = 2%） */
  gridSpacing: number;
  /** 最大网格层数（默认 5 = 上下各5档） */
  maxGridLevels: number;
  /** 每格买卖数量（股数，默认 100） */
  gridVolume: number;
  /** 金字塔加仓倍数（每层比上一层增加的比例，默认 0 = 等量加减仓） */
  pyramidMultiplier: number;
  /** 最大持仓量（超过后不再加仓，默认 5000） */
  maxPositionVolume: number;
  /** 止损比例（从最高价回撤，默认 0.07 = 7%） */
  trailingStopPct: number;
  /** 最小K线数量启动（默认 pivotPeriod + 5） */
  minBars: number;
}

export const DEFAULT_GRID_CONFIG: GridStrategyConfig = {
  pivotPeriod: 20,
  gridSpacing: 0.02,
  maxGridLevels: 5,
  gridVolume: 100,
  pyramidMultiplier: 0,
  maxPositionVolume: 5000,
  trailingStopPct: 0.07,
  minBars: 25,
};

// ==================== 状态 ====================

export interface GridStrategyState {
  /** 当前持仓量 */
  currentVolume: number;
  /** 当前均价 */
  avgCost: number;
  /** 基准价（K线首次收盘价，网格层级固定参考） */
  basePrice: number;
  /** 上次触发的网格层级（防止重复触发同一层） */
  lastGridIndex: number;
  /** 历史最高价（用于移动止损） */
  highestPrice: number;
  /** 上次触发价格（避免重复信号） */
  lastTriggerPrice: number;
  /** 各层网格触发计数 */
  levelTriggerCount: number[];
  /** 成交量序列（用于计算均价） */
  costBasis: number[];
  /** 持有量序列 */
  volumeBasis: number[];
  /** 激活 */
  initialized: boolean;
}

export function createGridState(): GridStrategyState {
  return {
    currentVolume: 0,
    avgCost: 0,
    basePrice: 0,
    lastGridIndex: 0,
    highestPrice: 0,
    lastTriggerPrice: 0,
    levelTriggerCount: new Array(20).fill(0),
    costBasis: [],
    volumeBasis: [],
    initialized: false,
  };
}

// ==================== 核心策略 ====================

export class GridStrategy {
  private config: GridStrategyConfig;
  private state: GridStrategyState;

  constructor(config: Partial<GridStrategyConfig> = {}) {
    this.config = { ...DEFAULT_GRID_CONFIG, ...config };
    this.state = createGridState();
  }

  /** 获取当前状态 */
  getState(): Readonly<GridStrategyState> {
    return this.state;
  }

  /** 重置状态 */
  reset(): void {
    this.state = createGridState();
  }

  /**
   * 处理新K线，产生信号
   * @returns Signal or null
   */
  onBar(bar: KBar): Signal | null {
    // 数据不足
    if (!bar.close || bar.close <= 0) return null;

    const code = bar.code;
    const ts = bar.timestamp;

    // 初始化
    if (!this.state.initialized) {
      this.state.avgCost = bar.close;
      this.state.highestPrice = bar.close;
      this.state.basePrice = bar.close; // P1-6: 基准价固定（用于网格层级计算）
      this.state.initialized = true;
      return null;
    }

    const price = bar.close;
    const cfg = this.config;
    const basePrice = this.state.basePrice;

    // 更新最高价（移动止损）
    if (price > this.state.highestPrice) {
      this.state.highestPrice = price;
    }

    // 检查移动止损（持仓时）
    if (this.state.currentVolume > 0) {
      const stopFromHigh = this.state.highestPrice;
      const trailingStopPrice = stopFromHigh * (1 - cfg.trailingStopPct);
      if (price <= trailingStopPrice && this.state.lastTriggerPrice !== price) {
        const highPrice = this.state.highestPrice;
        this.state.lastTriggerPrice = price;
        // 止损清仓：更新内部状态
        this.state.currentVolume = 0;
        this.state.avgCost = 0;
        this.state.highestPrice = 0;
        this.state.lastGridIndex = 0;
        return {
          code,
          timestamp: ts,
          direction: 'short',
          strength: 1.0,
          reason: `网格止损: 从高点${highPrice.toFixed(2)}回撤${((1 - price / highPrice) * 100).toFixed(1)}%`,
        };
      }
    }

    // 网格层级计算（基于固定基准价 basePrice）
    const deviation = (price - basePrice) / basePrice;
    const gridIndex = Math.floor(Math.abs(deviation) / cfg.gridSpacing);
    const lastGridIndex = this.state.lastGridIndex;

    if (gridIndex >= 0 && gridIndex <= cfg.maxGridLevels && gridIndex !== lastGridIndex) {
      if (deviation < 0 && gridIndex > lastGridIndex) {
        // 价格低于基准 → 买入进入新层级
        const buyVolume = this.computePyramidVolume(gridIndex, true);
        if (buyVolume > 0 && this.state.currentVolume + buyVolume <= cfg.maxPositionVolume) {
          this.state.lastGridIndex = gridIndex;
          this.state.lastTriggerPrice = price;
          this.state.levelTriggerCount[gridIndex]++;

          // 更新均价
          const totalCost = this.state.avgCost * this.state.currentVolume + price * buyVolume;
          this.state.currentVolume += buyVolume;
          this.state.avgCost = totalCost / this.state.currentVolume;

          return {
            code,
            timestamp: ts,
            direction: 'long',
            strength: 0.7,
            reason: `网格买入: 价格${price.toFixed(2)}低于基准${(gridIndex * cfg.gridSpacing * 100).toFixed(1)}%`,
          };
        }
      } else if (deviation > 0 && this.state.currentVolume > 0 && gridIndex < lastGridIndex) {
        // 价格高于基准（从下方反弹到上一层的卖出点）
        const sellVolume = this.computePyramidVolume(lastGridIndex, false);
        const actualSell = Math.min(sellVolume, this.state.currentVolume);
        if (actualSell > 0) {
          this.state.lastGridIndex = gridIndex;
          this.state.lastTriggerPrice = price;
          this.state.currentVolume -= actualSell;

          // 清仓时重置
          if (this.state.currentVolume === 0) {
            this.state.avgCost = 0;
            this.state.highestPrice = 0;
            this.state.lastGridIndex = 0;
          }

          return {
            code,
            timestamp: ts,
            direction: 'short',
            strength: 0.7,
            reason: `网格卖出: 价格${price.toFixed(2)}高于基准${(gridIndex * cfg.gridSpacing * 100).toFixed(1)}%`,
          };
        }
      }
    }

    return null;
  }

  /**
   * 计算金字塔仓位量
   * @param level 网格层级
   * @param isBuy 是否买入
   */
  private computePyramidVolume(level: number, isBuy: boolean): number {
    if (this.config.pyramidMultiplier === 0) {
      return this.config.gridVolume;
    }

    // 买入金字塔：越跌买越多（倒金字塔）
    if (isBuy) {
      return Math.floor(
        this.config.gridVolume * Math.pow(1 + this.config.pyramidMultiplier, level - 1)
      );
    }

    // 卖出金字塔：等量卖出
    return this.config.gridVolume;
  }

  /**
   * 获取当前盈亏比例
   */
  getUnrealizedPnLPct(currentPrice: number): number {
    if (this.state.currentVolume === 0 || this.state.avgCost === 0) return 0;
    return (currentPrice - this.state.avgCost) / this.state.avgCost;
  }

  /**
   * 获取浮动盈亏金额
   */
  getUnrealizedPnL(currentPrice: number): number {
    if (this.state.currentVolume === 0 || this.state.avgCost === 0) return 0;
    return (currentPrice - this.state.avgCost) * this.state.currentVolume;
  }
}

// ==================== 批量回测辅助 ====================

export interface GridBacktestResult {
  totalTrades: number;
  buyTrades: number;
  sellTrades: number;
  finalVolume: number;
  avgCost: number;
  totalProfit: number;
}

/**
 * 用K线序列快速回测网格策略
 */
export function backtestGrid(
  bars: KBar[],
  config: Partial<GridStrategyConfig> = {}
): GridBacktestResult {
  const strategy = new GridStrategy(config);
  let totalProfit = 0;
  let buyTrades = 0;
  let sellTrades = 0;

  for (const bar of bars) {
    const signal = strategy.onBar(bar);
    if (!signal) continue;

    if (signal.direction === 'long') {
      buyTrades++;
    } else if (signal.direction === 'short') {
      const state = strategy.getState();
      // 计算这部分的盈利（简化：按均价 vs 当前价）
      const sellVolume = config.gridVolume || DEFAULT_GRID_CONFIG.gridVolume;
      totalProfit += (bar.close - state.avgCost) * Math.min(sellVolume, state.currentVolume + sellVolume);
      sellTrades++;
    }
  }

  const state = strategy.getState();
  return {
    totalTrades: buyTrades + sellTrades,
    buyTrades,
    sellTrades,
    finalVolume: state.currentVolume,
    avgCost: state.avgCost,
    totalProfit,
  };
}
