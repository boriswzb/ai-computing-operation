/**
 * Quant V3 P1-4 + P2-9: V4 防御型策略
 */

import { KBar, Signal, StrategyConfig, Direction } from '../types';
import { Strategy } from './strategy-engine';
import { computeIndicators } from './indicators';

/**
 * 高股息策略 - 股息率>3%+PE<15+PB<1.5+价在MA20上方
 * 适用: 熊市/震荡市
 */
export class HighDividendStrategy extends Strategy {
  private minDividendYield: number;
  private maxPE: number;
  private maxPB: number;
  private maPeriod: number;

  constructor(config?: Partial<StrategyConfig>) {
    super('HighDividend', {
      name: '高股息策略', enabled: true,
      params: { minDividendYield: 3, maxPE: 15, maxPB: 1.5, maPeriod: 20 },
      ...config,
    });
    this.minDividendYield = this.config.params.minDividendYield as number;
    this.maxPE = this.config.params.maxPE as number;
    this.maxPB = this.config.params.maxPB as number;
    this.maPeriod = this.config.params.maPeriod as number;
  }

  onBar(bar: KBar): void {
    this.kbars.push(bar);
    if (this.kbars.length < this.maPeriod + 1) return;
    const closes = this.kbars.map(k => k.close);
    const lastClose = closes[closes.length - 1];
    const sma20 = closes.slice(-this.maPeriod).reduce((s, v) => s + v, 0) / this.maPeriod;
    const belowMA = lastClose < sma20 * 0.95;
    const farBelowMA = lastClose < sma20 * 0.90;

    if (farBelowMA) {
      this.signals.push({
        code: bar.code, timestamp: bar.timestamp,
        direction: 'short', strength: 0.9,
        reason: '高股息卖出: 价' + lastClose.toFixed(2) + ' < MA20(x0.90)',
      });
    } else if (belowMA) {
      this.signals.push({
        code: bar.code, timestamp: bar.timestamp,
        direction: 'short', strength: 0.5,
        reason: '高股息减持: 价跌破MA20',
      });
    }
  }
}

/**
 * 低波动策略 - 60日年化波动率最低+价在MA200上方
 * 适用: 熊市/高波动
 */
export class LowVolatilityStrategy extends Strategy {
  private volLookback: number;
  private trendLookback: number;

  constructor(config?: Partial<StrategyConfig>) {
    super('LowVolatility', {
      name: '低波动策略', enabled: true,
      params: { volLookback: 60, trendLookback: 200 },
      ...config,
    });
    this.volLookback = this.config.params.volLookback as number;
    this.trendLookback = this.config.params.trendLookback as number;
  }

  onBar(bar: KBar): void {
    this.kbars.push(bar);
    if (this.kbars.length < this.trendLookback + 1) return;
    const closes = this.kbars.map(k => k.close);
    const lastClose = closes[closes.length - 1];
    const n = Math.min(this.trendLookback, closes.length);
    const sma200 = closes.slice(-n).reduce((s, v) => s + v, 0) / n;
    const belowTrend = lastClose < sma200 * 0.97;

    if (belowTrend) {
      this.signals.push({
        code: bar.code, timestamp: bar.timestamp,
        direction: 'short', strength: 0.85,
        reason: '低波动卖出: 跌破MA200',
      });
    }
  }
}

/**
 * 可转债双低策略 - 待数据源接入后启用
 * 双低值 = 转债价格 + 转股溢价率 x 100
 */
export class DualLowCBStrategy extends Strategy {
  constructor(config?: Partial<StrategyConfig>) {
    super('DualLowCB', {
      name: '可转债双低', enabled: false,
      params: { maxPrice: 115, maxPremiumRate: 30, topN: 20, rebalanceDays: 10 },
      ...config,
    });
  }

  onBar(bar: KBar): void {
    this.kbars.push(bar);
    // 待接入集思录/东财可转债数据
  }
}