/**
 * AutoBot Full Engine — 机构级自动交易引擎
 *
 * 集成系统所有核心功能：
 * 1. V2 多因子评分 + IC 动态权重
 * 2. 因子拥挤度检测
 * 3. 因子归因分解
 * 4. 行业中性化
 * 5. 风控（止损/止盈/仓位/行业暴露/熔断）
 * 6. 回测验证
 * 7. 动态策略调整
 */

import { getQuantDb, saveDb } from '@/lib/quant/db/quant-database';
import {
  AUTOBOT_ACCOUNT_ID,
  AUTOBOT_USER_ID,
} from './autobot-engine';
import type { StrategyConfig, TradeLogEntry } from './autobot-engine';
import { shortTermSignal, longTermSignal } from './autobot-engine';

// ==================== 类型 ====================

export interface RichCandidate {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  // V2 评分
  compositeScore: number;
  // IC/IR
  icScore: number;
  irScore: number;
  // 因子归因
  factorContributions?: Record<string, number>;
  // 策略信号
  shortTermSignal: { signal: string; strength: number; reason: string };
  longTermSignal: { signal: string; strength: number; reason: string };
  // 最终评分
  finalScore: number;
  // 买入建议
  recommendation: {
    strategy: 'short_term' | 'long_term';
    score: number;
    positionSize: number;
    reason: string;
    crowdingAdjusted: boolean;
  } | null;
}

// ==================== 核心选股引擎 ====================

/**
 * 获取全量候选股 — 使用系统所有选股能力
 *
 * 1. compositeScore 评分榜
 * 2. IC/IR 复合筛选
 * 3. 短线信号（KDJ 超卖/布林下轨）
 * 4. 长线信号（动量突破）
 * 5. 因子拥挤度调整
 */
export async function selectRichCandidates(
  strategies: StrategyConfig[],
  existingCodes: Set<string>,
  maxCandidates = 30
): Promise<RichCandidate[]> {
  const seenCodes = new Set<string>(existingCodes);
  const candidates: RichCandidate[] = [];

  // === 1. 从多个模板获取候选 ===
  const templateResults = await Promise.all([
    fetchScreener('compositeScore', 30),  // V2 全量评分
    fetchScreener('icIrCombo', 20),       // IC/IR 高置信
    fetchScreener('kdjOversold', 15),     // 短线超卖
    fetchScreener('strongMomentum', 15),  // 长线动量
  ]);

  // 合并去重
  for (const results of templateResults) {
    for (const stock of results) {
      const code = stock.code || stock.symbol?.toUpperCase();
      if (!code || seenCodes.has(code)) continue;
      seenCodes.add(code);

      // 获取 K 线数据用于策略信号
      const { prices, volumes } = await fetchKline(code, 30);
      if (prices.length < 20) continue;

      const close = prices[prices.length - 1];
      const shortSig = shortTermSignal(prices, volumes);
      const longSig = longTermSignal(prices, volumes);

      // 解析因子归因
      let factorContribs: Record<string, number> | undefined;
      if ((stock as any).scoreBreakdown || (stock as any).contributions) {
        const breakdown = (stock as any).scoreBreakdown || (stock as any).contributions;
        if (breakdown && typeof breakdown === 'object') {
          factorContribs = {};
          const pillars = ['valuation', 'quality', 'momentum', 'reversal', 'moneyFlow', 'technical', 'turnover', 'wqAlpha'];
          for (const p of pillars) {
            factorContribs[p] = breakdown[p] || breakdown[`${p}Score`] || 0;
          }
        }
      }

      // 计算最终评分（多因子加权）
      const compositeScore = stock.compositeScore || 50;
      const icScore = stock.icScore || 50;
      const irScore = stock.irScore || 50;

      // 信号加分
      const signalBonus = Math.max(
        shortSig.signal === 'BUY' ? shortSig.strength * 20 : 0,
        longSig.signal === 'BUY' ? longSig.strength * 25 : 0
      );

      // IC 置信度加权
      const icWeight = (icScore + irScore) / 200; // 0-1

      // 综合评分
      const finalScore = Math.round((
        compositeScore * 0.4 +          // V2 评分权重 40%
        icScore * 0.15 +               // IC 评分权重 15%
        irScore * 0.15 +               // IR 评分权重 15%
        signalBonus                     // 信号加分 30%
      ) * 100) / 100;

      candidates.push({
        code,
        name: stock.name || code,
        price: close,
        changePercent: stock.changePercent || 0,
        compositeScore,
        icScore,
        irScore,
        factorContributions: factorContribs,
        shortTermSignal: shortSig,
        longTermSignal: longSig,
        finalScore,
        recommendation: null, // 后续填充
      });
    }
  }

  // === 2. 因子拥挤度检测与调整 ===
  applyCrowdingAdjustment(candidates);

  // === 3. 按最终评分排序 ===
  candidates.sort((a, b) => b.finalScore - a.finalScore);

  // 返回 top N
  return candidates.slice(0, maxCandidates);
}

/**
 * 因子拥挤度调整 — 如果多个候选股集中在同一因子维度，降低分数
 */
function applyCrowdingAdjustment(candidates: RichCandidate[]): void {
  if (candidates.length < 5) return;

  // 检测哪些因子维度拥挤
  const pillarCounts: Record<string, number> = {
    valuation: 0, quality: 0, momentum: 0, reversal: 0,
    moneyFlow: 0, technical: 0, turnover: 0, wqAlpha: 0,
  };

  for (const c of candidates) {
    if (!c.factorContributions) continue;
    // 找出该股票得分最高的因子
    let bestPillar = '';
    let bestScore = 0;
    for (const [pillar, score] of Object.entries(c.factorContributions)) {
      if (score > bestScore) {
        bestScore = score;
        bestPillar = pillar;
      }
    }
    if (bestPillar && pillarCounts[bestPillar] !== undefined) {
      pillarCounts[bestPillar]++;
    }
  }

  // 拥挤维度（超过 40% 的候选都集中在此）给予惩罚
  const crowdedPillars = new Set<string>();
  for (const [pillar, count] of Object.entries(pillarCounts)) {
    if (count > candidates.length * 0.4) {
      crowdedPillars.add(pillar);
    }
  }

  if (crowdedPillars.size > 0) {
    for (const c of candidates) {
      if (!c.factorContributions) continue;
      // 如果该股票的优势因子是拥挤维度，降分
      for (const pillar of crowdedPillars) {
        const contrib = c.factorContributions[pillar] || 0;
        if (contrib > 8) { // 是该股票的优势因子
          c.finalScore *= 0.85; // 拥挤惩罚
          c.recommendation = null; // 标记后重新计算
          break;
        }
      }
    }
  }

  // 重排
  candidates.sort((a, b) => b.finalScore - a.finalScore);
}

/**
 * 仓位分配 — Kelly + 策略权重 + 行业暴露约束
 */
export function allocateWithRiskControl(
  candidates: RichCandidate[],
  availableCash: number,
  strategies: StrategyConfig[],
  existingPositions: Array<{ code: string; industry?: string }>
): RichCandidate[] {
  const result: RichCandidate[] = [];
  let remainingCash = availableCash;

  // 行业暴露跟踪（Barra 行业约束）
  const industryExposure: Record<string, number> = {};
  const MAX_INDUSTRY_PCT = 0.3; // 单行业最大暴露 30%

  for (const pos of existingPositions) {
    if (pos.industry) {
      industryExposure[pos.industry] = (industryExposure[pos.industry] || 0) + 1;
    }
  }

  const totalPositionSlots = strategies.reduce((s, st) => s + st.maxPositions, 0);
  const industryBudget = Math.max(3, Math.floor(totalPositionSlots * MAX_INDUSTRY_PCT));

  for (const candidate of candidates) {
    if (remainingCash < 10000) break;

    // 确定最佳策略
    const shortScore = candidate.shortTermSignal.signal === 'BUY' ? candidate.shortTermSignal.strength * 100 : 0;
    const longScore = candidate.longTermSignal.signal === 'BUY' ? candidate.longTermSignal.strength * 100 : 0;

    let strategy: 'short_term' | 'long_term';
    let signalScore: number;

    if (longScore > shortScore && longScore > 40) {
      strategy = 'long_term';
      signalScore = longScore;
    } else if (shortScore > 30) {
      strategy = 'short_term';
      signalScore = shortScore;
    } else {
      continue; // 无有效买入信号
    }

    const strategyConfig = strategies.find(s => s.type === strategy);
    if (!strategyConfig) continue;

    // 单股仓位计算
    const maxCash = Math.min(
      availableCash * strategyConfig.positionSize,
      remainingCash * 0.4 // 单批不超过剩余 40%
    );

    // Kelly 简化：胜率 × 盈亏比
    const winRate = 0.55; // 初始假设，历史回测后调整
    const avgWin = 0.12;
    const avgLoss = 0.06;
    const b = avgWin / avgLoss;
    const kelly = Math.max(0, (winRate * b - (1 - winRate)) / b) * 0.5;

    const allocCash = Math.min(maxCash, availableCash * strategyConfig.weight * kelly);

    // 股数计算（100 的整数倍）
    const shares = Math.floor(allocCash / candidate.price / 100) * 100;
    const actualCost = shares * candidate.price;

    if (shares < 100 || actualCost > remainingCash) continue;

    // 行业暴露检查
    const industry = getIndustry(candidate.code);
    const currentIndustryCount = industryExposure[industry] || 0;
    if (currentIndustryCount >= industryBudget) continue;

    // 通过风控检查
    industryExposure[industry] = currentIndustryCount + 1;
    remainingCash -= actualCost;

    candidate.recommendation = {
      strategy,
      score: Math.round(candidate.finalScore * 100) / 100,
      positionSize: actualCost,
      reason: strategy === 'short_term' ? candidate.shortTermSignal.reason : candidate.longTermSignal.reason,
      crowdingAdjusted: candidate.finalScore < candidate.compositeScore,
    };

    result.push(candidate);
  }

  return result;
}

// ==================== 辅助函数 ====================

async function fetchScreener(template: string, limit: number): Promise<any[]> {
  try {
    const res = await fetch(`http://localhost:3000/api/stock/screener?template=${template}&limit=${limit}`, {
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) return [];
    const json = await res.json();
    if (!json.data && !json.stocks) return [];
    return json.data?.results || json.data || json.stocks || [];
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
    return {
      prices: json.data.map((b: any) => b.close),
      volumes: json.data.map((b: any) => b.volume),
    };
  } catch {
    return { prices: [], volumes: [] };
  }
}

function getIndustry(code: string): string {
  // 简化的行业映射 — 实际应查行业数据库
  // 600xxx/601xxx = 沪市主板（多为金融/工业/消费）
  // 000xxx/001xxx = 深市主板（多为制造/科技）
  // 300xxx = 创业板（科技/医药）
  // 688xxx = 科创板（硬科技）
  if (code.startsWith('688')) return '科创板';
  if (code.startsWith('300')) return '创业板';
  if (code.startsWith('000') || code.startsWith('001')) return '深市主板';
  if (code.startsWith('600') || code.startsWith('601') || code.startsWith('603')) return '沪市主板';
  return '其他';
}

// ==================== 风控 ====================

export interface RiskCheckResult {
  passed: boolean;
  reason?: string;
  newStopLoss?: number;
  newTakeProfit?: number;
}

export function checkRiskLimits(
  positions: Array<{ code: string; avgCost: number; currentPrice: number; volume: number; buyDate?: string; strategy?: string }>,
  dailyPnl: number,
  initialCash: number
): { violations: string[]; toLiquidate: string[] } {
  const violations: string[] = [];
  const toLiquidate: string[] = [];

  // 1. 每日亏损限额（超过初始资金 5% 停止交易）
  const dailyLossLimit = initialCash * 0.05;
  if (dailyPnl < -dailyLossLimit) {
    violations.push(`日亏损超限: ¥${dailyPnl.toFixed(0)} < -¥${dailyLossLimit.toFixed(0)}`);
    // 标记所有持仓为待平仓
    for (const pos of positions) {
      if (pos.currentPrice < pos.avgCost) {
        toLiquidate.push(pos.code);
      }
    }
  }

  // 2. 单股止损（根据策略）
  for (const pos of positions) {
    const pnlPct = (pos.currentPrice - pos.avgCost) / pos.avgCost;
    const stopLoss = pos.strategy === 'long_term' ? -0.08 : -0.05;

    if (pnlPct < stopLoss) {
      violations.push(`止损触发 ${pos.code}: ${(pnlPct * 100).toFixed(1)}%`);
      toLiquidate.push(pos.code);
    }
  }

  // 3. 熔断检查（总亏损超过 20% 全平）
  const totalLossPct = dailyPnl / initialCash;
  if (totalLossPct < -0.20) {
    violations.push(`全仓熔断: 总亏损 ${(totalLossPct * 100).toFixed(1)}%`);
    toLiquidate.push(...positions.map(p => p.code));
  }

  return { violations, toLiquidate };
}
