/**
 * 策略组合引擎 (Strategy Ensemble)
 *
 * 支持4种组合模式：
 *
 * 1. voting    - 并联投票：多个策略各投一票，少数服从多数
 *                买入条件：>= confirmThreshold 个策略发出做多信号
 *
 * 2. filter    - 串联过滤：主策略产生信号，副策略负责确认或否决
 *                只有主策略信号通过副策略过滤才执行
 *
 * 3. dynamic   - 动态切换：根据市场状态（波动率/趋势强度）在多个策略间自动切换
 *                波动率高 → 布林带；趋势强 → MACD；横盘 → RSI
 *
 * 4. weighted  - 加权融合：各策略按权重投票，累加分数超过阈值执行
 *                longScore = Σ(weight_i * signal_i)   (signal_i: -1/0/+1)
 *
 * 信号流向：
 *   子策略 → EnsembleSignal → 合成信号 → LiveSimulator 执行
 */

import { KBar, Signal, Direction } from '../types';
import { Strategy, MACDStrategy, KDJStrategy, RSIStrategy, MAStrategy, BollingerStrategy } from './strategy-engine';

// ==================== 滚动表现跟踪器 ====================
// 业界标准：IC/IR 动态权重，淘汰近期表现差的策略

interface PredictionRecord {
  date: string;       // YYYY-MM-DD
  direction: Direction | 'neutral';
  strength: number;
  barClose: number;   // 产生信号时的收盘价
}

interface PerformanceRecord {
  date: string;
  correct: boolean;
}

class RollingPerformanceTracker {
  private predictions = new Map<string, PredictionRecord[]>();
  private performances = new Map<string, PerformanceRecord[]>();
  private signalHistory = new Map<string, number[]>();  // strategyName → [+1/0/-1] daily votes
  private readonly windowDays = 20;

  /** 记录策略在 bar 上的信号 */
  recordPrediction(strategyName: string, dir: Direction | 'neutral', strength: number, close: number, date: string): void {
    const list = this.predictions.get(strategyName) || [];
    list.push({ date, direction: dir, strength, barClose: close });
    if (list.length > this.windowDays + 5) list.splice(0, list.length - (this.windowDays + 5));
    this.predictions.set(strategyName, list);

    // 记录信号方向历史（用于相关性计算）
    const votes = this.signalHistory.get(strategyName) || [];
    const vote = dir === 'long' ? 1 : dir === 'short' ? -1 : 0;
    votes.push(vote);
    if (votes.length > this.windowDays + 5) votes.splice(0, votes.length - (this.windowDays + 5));
    this.signalHistory.set(strategyName, votes);
  }

  /** 在上一个 bar 的信号后，用当前 bar 的实际涨跌评估正确性 */
  evaluatePreviousPrediction(strategyName: string, prevClose: number, curClose: number, date: string): void {
    const list = this.predictions.get(strategyName);
    if (!list || list.length === 0) return;
    const last = list[list.length - 1];
    if (this.performances.get(strategyName)?.some(p => p.date === date)) return;

    const actualReturn = (curClose - prevClose) / prevClose;
    let correct = false;
    if (last.direction === 'long' && actualReturn > 0) correct = true;
    else if (last.direction === 'short' && actualReturn < 0) correct = true;
    else if (last.direction === 'neutral') correct = true;

    const perfList = this.performances.get(strategyName) || [];
    perfList.push({ date, correct });
    if (perfList.length > this.windowDays + 5) perfList.splice(0, perfList.length - (this.windowDays + 5));
    this.performances.set(strategyName, perfList);
  }

  getWinRate(strategyName: string): number {
    const recent = this.performances.get(strategyName);
    if (!recent || recent.length === 0) return 0.5;
    const windowed = recent.slice(-this.windowDays);
    const wins = windowed.filter(p => p.correct).length;
    return wins / windowed.length;
  }

  getIC(strategyName: string): number {
    return (this.getWinRate(strategyName) - 0.5) * 2;
  }

  // ================ P1：市场状态检测 ================
  /**
   * 从 K 线序列检测当前市场状态
   * trending  → 趋势明显（ADX-like 方向一致性 > 40%）
   * ranging   → 震荡（方向一致性低）
   * volatile  → 高波动（ATR/price > 3%）
   */
  detectRegime(bars: KBar[]): 'trending' | 'ranging' | 'volatile' {
    if (bars.length < 20) return 'ranging';
    const recent = bars.slice(-20);
    const closes = recent.map(b => b.close);
    const avgPrice = closes.reduce((s, v) => s + v, 0) / closes.length;

    // ATR（平均真实波幅 / 价格）
    const trs: number[] = [];
    for (let i = 1; i < recent.length; i++) {
      trs.push(Math.max(
        recent[i].high - recent[i].low,
        Math.abs(recent[i].high - recent[i - 1].close),
        Math.abs(recent[i].low - recent[i - 1].close)
      ));
    }
    const atr = trs.reduce((s, v) => s + v, 0) / trs.length;
    const volatility = atr / avgPrice;

    if (volatility > 0.03) return 'volatile';

    // 趋势强度：连续同向日的比例
    const upDays = closes.slice(1).filter((c, i) => c > closes[i]).length;
    const downDays = closes.slice(1).filter((c, i) => c < closes[i]).length;
    const trendStrength = Math.max(upDays, downDays) / Math.max(1, upDays + downDays);

    if (trendStrength > 0.6) return 'trending';
    return 'ranging';
  }

  /**
   * P1：市场状态条件权重倍增
   * trending  → trend-following 策略权重 ×2
   * ranging   → mean-reversion 策略权重 ×2
   * volatile  → volatility 策略权重 ×2
   */
  getRegimeFactor(strategyName: string, regime: 'trending' | 'ranging' | 'volatile'): number {
    // 趋势跟踪型
    const trendFollowing = ['MACD', 'MA', 'ADX', 'OBV', 'VolumeBreakout'];
    // 均值回归型
    const meanReversion = ['RSI', 'KDJ', 'BollingerBands', 'CCI', 'WilliamsR', 'Bias', 'MFI', 'Stochastic'];
    // 波动率敏感型
    const volatilitySensitive = ['BollingerBands', 'ATR'];

    if (regime === 'trending' && trendFollowing.includes(strategyName)) return 2.0;
    if (regime === 'ranging' && meanReversion.includes(strategyName)) return 2.0;
    if (regime === 'volatile' && volatilitySensitive.includes(strategyName)) return 2.0;
    // 不匹配的策略：降权 50%
    if (regime === 'trending' && meanReversion.includes(strategyName)) return 0.5;
    if (regime === 'ranging' && trendFollowing.includes(strategyName)) return 0.5;
    return 1.0;
  }

  // ================ P2：相关性惩罚 ================
  /**
   * 计算两个策略的信号方向相关系数（Pearson 简化版）
   * 值域 [-1, 1]，>0.7 表示高度相关（冗余信号）
   */
  computeCorrelation(nameA: string, nameB: string): number {
    const a = this.signalHistory.get(nameA);
    const b = this.signalHistory.get(nameB);
    if (!a || !b || a.length < 5 || b.length < 5) return 0;
    const n = Math.min(a.length, b.length);
    const aSlice = a.slice(-n);
    const bSlice = b.slice(-n);
    const meanA = aSlice.reduce((s, v) => s + v, 0) / n;
    const meanB = bSlice.reduce((s, v) => s + v, 0) / n;
    let num = 0, denA = 0, denB = 0;
    for (let i = 0; i < n; i++) {
      const da = aSlice[i] - meanA;
      const db = bSlice[i] - meanB;
      num += da * db;
      denA += da * da;
      denB += db * db;
    }
    const den = Math.sqrt(denA * denB);
    return den === 0 ? 0 : num / den;
  }

  /**
   * P2：相关性惩罚 — 高度相关的策略合并权重折半
   * 如果两个策略的相关系数 > 0.7，各减 25% 权重（总和不变）
   */
  applyCorrelationPenalty(weights: number[], names: string[]): number[] {
    const result = [...weights];
    for (let i = 0; i < names.length; i++) {
      for (let j = i + 1; j < names.length; j++) {
        const corr = this.computeCorrelation(names[i], names[j]);
        if (corr > 0.7) {
          // 各减 25%，总和不变
          const shrink = 0.25;
          const deltaI = result[i] * shrink;
          const deltaJ = result[j] * shrink;
          result[i] -= deltaI;
          result[j] -= deltaJ;
          // 把减掉的权重重新分配给其他策略
          const otherCount = names.length - 2;
          if (otherCount > 0) {
            const boost = (deltaI + deltaJ) / otherCount;
            for (let k = 0; k < names.length; k++) {
              if (k !== i && k !== j) result[k] += boost;
            }
          }
        }
      }
    }
    return result;
  }

  /**
   * 最终权重计算链路：
   * IC 权重 → 市场状态条件倍增 → 相关性惩罚 → 归一化
   */
  computeWeights(strategyNames: string[], regime?: 'trending' | 'ranging' | 'volatile'): number[] {
    // 1. IC 权重（仅保留正 IC）
    const ics = strategyNames.map(n => this.getIC(n));
    const positives = ics.map(ic => Math.max(0.01, ic));  // 最低 0.01 避免归零
    let weights = [...positives];

    // 2. 市场状态条件倍增（P1）
    if (regime) {
      weights = weights.map((w, i) => w * this.getRegimeFactor(strategyNames[i], regime));
    }

    // 3. 相关性惩罚（P2）
    weights = this.applyCorrelationPenalty(weights, strategyNames);

    // 4. 归一化
    const total = weights.reduce((s, v) => s + v, 0);
    if (total === 0) return strategyNames.map(() => 1 / strategyNames.length);
    return weights.map(v => v / total);
  }

  cleanup(): void {
    for (const [name, list] of this.performances) {
      if (list.length > this.windowDays) {
        this.performances.set(name, list.slice(-this.windowDays));
      }
    }
    for (const [name, list] of this.signalHistory) {
      if (list.length > this.windowDays) {
        this.signalHistory.set(name, list.slice(-this.windowDays));
      }
    }
  }
}

// ==================== 组合模式 ====================

export type EnsembleMode = 'voting' | 'filter' | 'dynamic' | 'weighted';

export interface EnsembleConfig {
  mode: EnsembleMode;
  /** 组合内的策略列表 */
  strategies: Strategy[];
  /** 投票/加权阈值 (0-1)，超过此比例才执行 */
  confirmThreshold?: number;
  /** 各策略权重（加权模式必须，等权模式忽略） */
  weights?: number[];
  /** 各策略角色（过滤模式：'main' | 'filter'） */
  roles?: ('main' | 'filter')[];
  /** 动态切换的波动率阈值（%） */
  volatilityThreshold?: number;
  /** 动态切换的趋势强度阈值（均线斜率） */
  trendThreshold?: number;
  /** 动态模式使用的K线根数 */
  lookbackBars?: number;
}

export interface EnsembleSignal {
  code: string;
  timestamp: number;
  direction: Direction | 'neutral';
  /** 0-1，信号强度（加权模式 = 归一化分数，投票模式 = 同意比例） */
  strength: number;
  /** 组合模式 */
  mode: EnsembleMode;
  /** 各子策略的信号详情 */
  subSignals: SubSignalInfo[];
  reason: string;
}

export interface SubSignalInfo {
  strategyName: string;
  direction: Direction | 'neutral';
  strength: number;
  vote: number; // +1 / 0 / -1
  weight: number;
  passed: boolean; // 过滤模式下是否通过
}

export class StrategyEnsemble {
  name: string;
  private config: EnsembleConfig;
  private currentBar: KBar | null = null;
  private lastEnsembleSignal: EnsembleSignal | null = null;
  private prevBarClose: number | null = null;
  private prevBarDate: string | null = null;
  private barHistory: KBar[] = [];

  // IC 滚动权重跟踪器 + P1/P2
  private perfTracker = new RollingPerformanceTracker();

  // 权重计算缓存：同一 bar 内避免重复 computeWeights
  private weightsCache: { barTimestamp: number; weights: number[] } | null = null;

  constructor(name: string, config: EnsembleConfig) {
    this.name = name;
    this.config = config;

    // 默认等权
    if (!this.config.weights) {
      const n = config.strategies.length;
      this.config.weights = config.strategies.map(() => 1 / n);
    }
    if (!this.config.confirmThreshold) {
      this.config.confirmThreshold = config.mode === 'voting' ? 0.5 : 0.3;
    }
    if (!this.config.roles) {
      this.config.roles = config.strategies.map((_, i) => i === 0 ? 'main' : 'filter');
    }
    if (!this.config.lookbackBars) {
      this.config.lookbackBars = 20;
    }
  }

  // ==================== 事件驱动 ====================

  onBar(bar: KBar): void {
    this.currentBar = bar;

    // 保存 K 线历史（用于市场状态检测）
    this.barHistory.push(bar);
    if (this.barHistory.length > 120) this.barHistory.splice(0, this.barHistory.length - 120);

    const barDate = new Date(bar.timestamp).toISOString().slice(0, 10);

    // 如果有上一个 bar 的数据，评估每个子策略的预测
    if (this.prevBarClose !== null && this.prevBarDate !== null && this.prevBarDate !== barDate) {
      for (const strategy of this.config.strategies) {
        this.perfTracker.evaluatePreviousPrediction(
          strategy.name, this.prevBarClose, bar.close, barDate
        );
      }
    }

    // 记录当前 bar 的收盘价供下次比较
    this.prevBarClose = bar.close;
    this.prevBarDate = barDate;

    // 1. 驱动所有子策略
    for (const strategy of this.config.strategies) {
      strategy.onBar(bar);
    }

    // 2. 根据模式合成信号，并记录每个子策略的当前预测
    const ensembleSignal = this.computeEnsembleSignal(bar);

    this.lastEnsembleSignal = ensembleSignal;

    // 3. 记录每个子策略的预测（用于下次评估）
    for (const sub of ensembleSignal.subSignals) {
      this.perfTracker.recordPrediction(sub.strategyName, sub.direction, sub.strength, bar.close, barDate);
    }
  }

  updateBars(bars: KBar[]): void {
    for (const strategy of this.config.strategies) {
      strategy.updateBars(bars);
    }
    if (bars.length > 0) {
      this.currentBar = bars[bars.length - 1];
    }
  }

  getSignal(): EnsembleSignal | null {
    return this.lastEnsembleSignal;
  }

  getSubStrategies(): Strategy[] {
    return [...this.config.strategies];
  }

  /** 获取当前 IC 滚动权重（用于日志/前端展示） */
  getDynamicWeights(): { name: string; winRate: number; ic: number; weight: number }[] {
    const names = this.config.strategies.map(s => s.name);
    const barTimestamp = this.currentBar?.timestamp ?? 0;

    // 同一 bar 内缓存命中，避免重复计算
    if (this.weightsCache && this.weightsCache.barTimestamp === barTimestamp) {
      return names.map((name, i) => ({
        name,
        winRate: this.perfTracker.getWinRate(name),
        ic: this.perfTracker.getIC(name),
        weight: this.weightsCache!.weights[i],
      }));
    }

    const regime = this.barHistory.length >= 20
      ? this.perfTracker.detectRegime(this.barHistory.slice(-20))
      : undefined;
    const weights = this.perfTracker.computeWeights(names, regime);

    // 写入缓存
    this.weightsCache = { barTimestamp, weights };

    return names.map((name, i) => ({
      name,
      winRate: this.perfTracker.getWinRate(name),
      ic: this.perfTracker.getIC(name),
      weight: weights[i],
    }));
  }

  // ==================== 核心：合成信号 ====================

  private computeEnsembleSignal(bar: KBar): EnsembleSignal {
    switch (this.config.mode) {
      case 'voting':    return this.votingSignal(bar);
      case 'filter':    return this.filterSignal(bar);
      case 'dynamic':   return this.dynamicSignal(bar);
      case 'weighted':  return this.weightedSignal(bar);
      default:          return this.votingSignal(bar);
    }
  }

  /**
   * 模式一：并联投票
   * 逻辑：各策略各自判断方向，少数服从多数
   * 买入 = long票数 > short票数 且 超过阈值
   * 卖出 = short票数 > long票数 且 超过阈值
   */
  private votingSignal(bar: KBar): EnsembleSignal {
    const subSignals = this.collectSubSignals(bar);

    // 按近期胜率加权投票（业界：IC 权重投票，比等权更准）
    const strategyNames = this.config.strategies.map(s => s.name);
    const winRates = strategyNames.map(n => this.perfTracker.getWinRate(n));
    const totalWinRate = winRates.reduce((s, v) => s + v, 0);

    let longWeight = 0, shortWeight = 0, neutralWeight = 0;
    for (let i = 0; i < subSignals.length; i++) {
      const weight = totalWinRate > 0 ? winRates[i] / totalWinRate : 1 / subSignals.length;
      if (subSignals[i].direction === 'long')       longWeight += weight;
      else if (subSignals[i].direction === 'short')  shortWeight += weight;
      else                                            neutralWeight += weight;
    }

    const threshold = this.config.confirmThreshold || 0.5;

    let direction: Direction | 'neutral' = 'neutral';
    let reason = '';

    if (longWeight > shortWeight && longWeight >= threshold) {
      direction = 'long';
      reason = `IC加权投票：long=${(longWeight*100).toFixed(1)}% > 阈值${(threshold*100).toFixed(0)}%（共${subSignals.length}策略）`;
    } else if (shortWeight > longWeight && shortWeight >= threshold) {
      direction = 'short';
      reason = `IC加权投票：short=${(shortWeight*100).toFixed(1)}% > 阈值${(threshold*100).toFixed(0)}%（共${subSignals.length}策略）`;
    } else {
      reason = `投票未通过：long=${(longWeight*100).toFixed(1)}% short=${(shortWeight*100).toFixed(1)}% neutral=${(neutralWeight*100).toFixed(1)}%（需${(threshold*100).toFixed(0)}%）`;
    }

    const strength = Math.max(longWeight, shortWeight);

    return { code: bar.code, timestamp: bar.timestamp, direction, strength, mode: 'voting', subSignals, reason };
  }

  /**
   * 模式二：串联过滤
   * 逻辑：主策略产生信号，过滤策略有权否决
   * 主策略买入 → 所有过滤策略必须没有发出相反信号才能执行
   */
  private filterSignal(bar: KBar): EnsembleSignal {
    const subSignals = this.collectSubSignals(bar);

    const mainIdx = this.config.roles!.indexOf('main');
    const mainSignal = subSignals[mainIdx >= 0 ? mainIdx : 0];

    // 检查每个过滤策略是否通过
    let allPassed = true;
    let vetoReason = '';

    for (let i = 0; i < subSignals.length; i++) {
      if (this.config.roles![i] === 'filter') {
        const passed = this.checkFilterPass(mainSignal.direction, subSignals[i]);
        subSignals[i].passed = passed;
        if (!passed) {
          allPassed = false;
          vetoReason = `${subSignals[i].strategyName} 否决（${subSignals[i].direction}）`;
        }
      }
    }

    let direction: Direction | 'neutral' = 'neutral';
    let reason = '';

    if (mainSignal.direction === 'long' && allPassed) {
      direction = 'long';
      reason = `主策略 ${mainSignal.strategyName} 买入信号，过滤器全部通过`;
    } else if (mainSignal.direction === 'short' && allPassed) {
      direction = 'short';
      reason = `主策略 ${mainSignal.strategyName} 卖出信号，过滤器全部通过`;
    } else if (!allPassed) {
      direction = 'neutral';
      reason = `主信号被拦截：${vetoReason}`;
    } else {
      reason = `主策略 ${mainSignal.strategyName} 无信号`;
    }

    return {
      code: bar.code, timestamp: bar.timestamp, direction,
      strength: mainSignal.strength, mode: 'filter',
      subSignals, reason
    };
  }

  /** 过滤策略通过条件：不能发出与主策略相反的信号 */
  private checkFilterPass(mainDir: Direction | 'neutral', filterSignal: SubSignalInfo): boolean {
    if (mainDir === 'neutral') return true;
    if (filterSignal.direction === 'neutral') return true;
    if (mainDir === 'long'  && filterSignal.direction === 'short') return false;
    if (mainDir === 'short' && filterSignal.direction === 'long')  return false;
    return true;
  }

  /**
   * 模式三：动态切换
   * 逻辑：根据市场状态自动选择最佳策略
   * 高波动 → 布林带（均值回归）
   * 趋势强 → MACD（趋势跟随）
   * 横盘   → RSI（超买超卖）
   */
  private dynamicSignal(bar: KBar): EnsembleSignal {
    const subSignals = this.collectSubSignals(bar);
    const lookback = this.config.lookbackBars!;

    // 计算市场状态指标
    const { volatility, trendStrength } = this.computeMarketRegime(bar);

    const volThresh  = this.config.volatilityThreshold ?? 0.02; // 2%日波幅阈值
    const trendThresh = this.config.trendThreshold ?? 0.01;      // 1%均线斜率阈值

    let selectedIdx = 0;
    let reason = '';

    if (volatility > volThresh) {
      // 高波动 → 布林带
      selectedIdx = subSignals.findIndex(s => s.strategyName.includes('Bollinger') || s.strategyName.includes('布林'));
      reason = `高波动市场（波动率${(volatility*100).toFixed(2)}% > 阈值${(volThresh*100).toFixed(1)}%）→ 布林带策略`;
    } else if (trendStrength > trendThresh) {
      // 强趋势 → MACD
      selectedIdx = subSignals.findIndex(s => s.strategyName.includes('MACD'));
      reason = `趋势市场（趋势强度${(trendStrength*100).toFixed(2)}% > 阈值${(trendThresh*100).toFixed(1)}%）→ MACD策略`;
    } else {
      // 横盘 → RSI
      selectedIdx = subSignals.findIndex(s => s.strategyName.includes('RSI'));
      reason = `横盘市场（波动率${(volatility*100).toFixed(2)}%，趋势${(trendStrength*100).toFixed(2)}%）→ RSI策略`;
    }

    if (selectedIdx < 0) selectedIdx = 0;
    const selectedSignal = subSignals[selectedIdx];

    // 未被选中的策略标记为未通过
    for (let i = 0; i < subSignals.length; i++) {
      subSignals[i].passed = (i === selectedIdx);
    }

    return {
      code: bar.code, timestamp: bar.timestamp,
      direction: selectedSignal.direction,
      strength: selectedSignal.strength * 1.2, // 动态切换给一个加成
      mode: 'dynamic',
      subSignals,
      reason: `[${selectedSignal.strategyName}] ${reason}`
    };
  }

  /** 计算市场状态：波动率 + 趋势强度 */
  private computeMarketRegime(bar: KBar): { volatility: number; trendStrength: number } {
    // 用最近N根K线计算
    const bars = this.currentBar ? [this.currentBar] : [];
    // 简单用当日涨跌幅作为波动率代理
    const volatility = Math.abs(bar.close - bar.open) / bar.open;

    // 趋势强度：用收盘价相对均线的偏离
    let trendStrength = 0;
    if (this.currentBar && this.currentBar.close > 0) {
      const ma5 = this.computeSimpleMA(bars, 5);
      trendStrength = ma5 > 0 ? Math.abs(this.currentBar.close - ma5) / this.currentBar.close : 0;
    }

    return { volatility, trendStrength };
  }

  private computeSimpleMA(bars: KBar[], period: number): number {
    if (bars.length < period) return bars[bars.length - 1]?.close ?? 0;
    const slice = bars.slice(-period);
    return slice.reduce((sum, b) => sum + b.close, 0) / slice.length;
  }

  /**
   * 模式四：加权融合
   * 逻辑：每个策略的信号强度 × 权重 = 加权分数
   * longScore  >  threshold → 买入
   * shortScore < -threshold → 卖出
   */
  private weightedSignal(bar: KBar): EnsembleSignal {
    const subSignals = this.collectSubSignals(bar);

    // 市场状态检测（P1）
    const strategyNames = this.config.strategies.map(s => s.name);
    const regime = this.barHistory.length >= 20
      ? this.perfTracker.detectRegime(this.barHistory.slice(-20))
      : undefined;

    // IC 滚动权重 + 市场状态倍增 + 相关性惩罚
    const dynamicWeights = this.perfTracker.computeWeights(strategyNames, regime);

    let longScore = 0, shortScore = 0;
    let totalLongWeight = 0, totalShortWeight = 0;

    for (let i = 0; i < subSignals.length; i++) {
      const s = subSignals[i];
      const w = dynamicWeights[i];
      const vote = s.direction === 'long' ? 1 : s.direction === 'short' ? -1 : 0;
      const contribution = w * s.strength * vote;
      if (vote > 0) { longScore += contribution; totalLongWeight += w; }
      else if (vote < 0) { shortScore += contribution; totalShortWeight += w; }
    }

    // 归一化：除以总有效权重（避免权重分散导致分数偏低）
    const totalWeight = totalLongWeight + totalShortWeight || 1;
    const netScore = (longScore - shortScore) / totalWeight; // 净值在 [-1, 1]
    const threshold = this.config.confirmThreshold || 0.3;

    let direction: Direction | 'neutral' = 'neutral';
    let reason = '';

    if (netScore > threshold) {
      direction = 'long';
      const details = subSignals.map((s, i) => `${s.strategyName}=${dynamicWeights[i].toFixed(2)}`).join(', ');
      reason = `IC加权融合：净值${netScore.toFixed(3)} > ${threshold}，看多 [${details}]`;
    } else if (netScore < -threshold) {
      direction = 'short';
      const details = subSignals.map((s, i) => `${s.strategyName}=${dynamicWeights[i].toFixed(2)}`).join(', ');
      reason = `IC加权融合：净值${netScore.toFixed(3)} < ${-threshold}，看空 [${details}]`;
    } else {
      reason = `IC加权融合：净值${netScore.toFixed(3)}，未达阈值${threshold}`;
    }

    return {
      code: bar.code, timestamp: bar.timestamp,
      direction, strength: Math.abs(netScore),
      mode: 'weighted',
      subSignals, reason
    };
  }

  // ==================== 工具 ====================

  private collectSubSignals(bar: KBar): SubSignalInfo[] {
    return this.config.strategies.map((strategy, i) => {
      const sig = strategy.getSignal();
      const dir: Direction | 'neutral' = sig?.direction ?? 'neutral';
      const strength = sig?.strength ?? 0;
      const vote = dir === 'long' ? 1 : dir === 'short' ? -1 : 0;

      return {
        strategyName: strategy.name,
        direction: dir,
        strength,
        vote,
        weight: this.config.weights![i],
        passed: true, // 默认通过，过滤模式下会被改写
      };
    });
  }
}

// ==================== 工厂函数 ====================

/** 创建投票组合策略（MACD + KDJ + RSI 三投票） */
export function createVotingEnsemble(): StrategyEnsemble {
  return new StrategyEnsemble('投票组合(MACD+KDJ+RSI)', {
    mode: 'voting',
    strategies: [new MACDStrategy(), new KDJStrategy(), new RSIStrategy()],
    confirmThreshold: 0.5,
  });
}

/** 创建过滤组合策略（MACD主策略 + RSI过滤） */
export function createFilterEnsemble(): StrategyEnsemble {
  return new StrategyEnsemble('过滤组合(MACD+RSI)', {
    mode: 'filter',
    strategies: [new MACDStrategy(), new RSIStrategy()],
    roles: ['main', 'filter'],
    confirmThreshold: 0.3,
  });
}

/** 创建加权组合策略（全5策略加权融合） */
export function createWeightedEnsemble(): StrategyEnsemble {
  return new StrategyEnsemble('加权融合(5策略)', {
    mode: 'weighted',
    strategies: [
      new MACDStrategy(),
      new KDJStrategy(),
      new MAStrategy(),
      new BollingerStrategy(),
      new RSIStrategy(),
    ],
    weights: [0.30, 0.20, 0.20, 0.15, 0.15], // MACD权重最高
    confirmThreshold: 0.25,
  });
}

/** 创建动态切换组合策略（全5策略自适应） */
export function createDynamicEnsemble(): StrategyEnsemble {
  return new StrategyEnsemble('动态切换(自适应)', {
    mode: 'dynamic',
    strategies: [
      new MACDStrategy(),
      new KDJStrategy(),
      new MAStrategy(),
      new BollingerStrategy(),
      new RSIStrategy(),
    ],
    volatilityThreshold: 0.015,
    trendThreshold: 0.008,
    lookbackBars: 20,
  });
}
