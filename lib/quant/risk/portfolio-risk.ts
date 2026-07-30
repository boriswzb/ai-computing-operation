/**
 * Quant V3 — 组合级风险模型（P0-1 新增）
 *
 * 个股风控之外的全局风险评估，包含：
 * 1. 相关性矩阵 — 检测持仓过度相关导致的隐性集中
 * 2. CVaR（条件风险价值）— 极端行情下的期望损失
 * 3. 压力测试 — 模拟极端情景对组合的冲击
 * 4. 集中度风险 — 行业/市值/个股的集中暴露
 *
 * 输出单一风险评分（0-100），用于门控新开仓决策。
 */

import type { Position } from '../types';

// ==================== 类型定义 ====================

export interface CorrelationMatrix {
  codes: string[];          // 股票代码列表，行列顺序一致
  matrix: number[][];       // 相关系数矩阵 [-1, 1]
}

export interface CVaRResult {
  confidence: number;       // 置信水平 (0.95 / 0.99)
  var95: number;            // 95% VaR（金额）
  var99: number;            // 99% VaR
  cvar95: number;           // 95% CVaR（尾部期望损失）
  cvar99: number;           // 99% CVaR
  worstCases: number[];     // 最差 N 个日收益
}

export interface StressScenario {
  name: string;             // 情景名称
  description: string;
  shocks: Record<string, number>;  // 代码 -> 收益率冲击（-0.1 = 跌10%）
}

export interface StressTestResult {
  scenario: string;
  portfolioLoss: number;    // 组合亏损金额
  portfolioLossPct: number; // 组合亏损百分比
  positionLosses: { code: string; loss: number; lossPct: number }[];
}

export interface ConcentrationRisk {
  singleStock: {           // 单股集中度
    code: string;
    weight: number;
    warning: boolean;       // 超过阈值
  }[];
  industry: {              // 行业集中度
    industry: string;
    weight: number;
    members: string[];
    warning: boolean;
  }[];
  maxSingleWeight: number;
  maxIndustryWeight: number;
  hhi: number;             // 赫芬达尔指数（越高越集中）
}

export interface PortfolioRiskReport {
  score: number;            // 0-100，越高越危险
  level: 'low' | 'medium' | 'high' | 'critical';
  correlation: {
    avgCorrelation: number;
    maxCorrelation: number;
    highlyCorrelatedPairs: { a: string; b: string; corr: number }[];
  };
  cvar: CVaRResult;
  stressTest: StressTestResult[];
  concentration: ConcentrationRisk;
  recommendations: string[];
}

// ==================== 相关性矩阵 ====================

/**
 * 计算持仓股票的历史收益率相关系数矩阵
 * 输入：每只股票的近期日收益率序列
 */
export function computeCorrelationMatrix(
  returnsByCode: Record<string, number[]>
): CorrelationMatrix {
  const codes = Object.keys(returnsByCode);
  const n = codes.length;

  if (n === 0) return { codes: [], matrix: [] };
  if (n === 1) return { codes, matrix: [[1]] };

  const matrix: number[][] = Array.from({ length: n }, () => Array(n).fill(0));

  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      if (i === j) {
        matrix[i][j] = 1;
      } else {
        const corr = pearsonCorrelation(
          returnsByCode[codes[i]] || [],
          returnsByCode[codes[j]] || []
        );
        matrix[i][j] = corr;
        matrix[j][i] = corr;
      }
    }
  }

  return { codes, matrix };
}

/**
 * 皮尔逊相关系数
 */
export function pearsonCorrelation(x: number[], y: number[]): number {
  const n = Math.min(x.length, y.length);
  if (n < 3) return 0;

  let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0, sumY2 = 0;
  let count = 0;

  for (let i = 0; i < n; i++) {
    if (!isFinite(x[i]) || !isFinite(y[i])) continue;
    sumX += x[i];
    sumY += y[i];
    sumXY += x[i] * y[i];
    sumX2 += x[i] * x[i];
    sumY2 += y[i] * y[i];
    count++;
  }

  if (count < 3) return 0;

  const numerator = count * sumXY - sumX * sumY;
  const denomX = count * sumX2 - sumX * sumX;
  const denomY = count * sumY2 - sumY * sumY;
  const denominator = Math.sqrt(denomX * denomY);

  if (denominator < 1e-10) return 0;

  return Math.max(-1, Math.min(1, numerator / denominator));
}

// ==================== CVaR 计算 ====================

/**
 * 计算组合的 VaR 和 CVaR
 * 基于组合的历史日收益率
 */
export function computeCVaR(
  portfolioReturns: number[],
  confidence: number = 0.95
): CVaRResult {
  if (portfolioReturns.length < 5) {
    return { confidence, var95: 0, var99: 0, cvar95: 0, cvar99: 0, worstCases: [] };
  }

  const sorted = [...portfolioReturns].sort((a, b) => a - b);
  const n = sorted.length;

  const varIndex95 = Math.max(0, Math.floor(n * (1 - 0.95)) - 1);
  const varIndex99 = Math.max(0, Math.floor(n * (1 - 0.99)) - 1);

  const var95 = sorted[varIndex95] || 0;
  const var99 = sorted[varIndex99] || 0;

  // CVaR = 最坏 (1-confidence) 个收益的平均值
  const tail95 = sorted.slice(0, varIndex95 + 1);
  const tail99 = sorted.slice(0, varIndex99 + 1);

  const cvar95 = tail95.length > 0 ? mean(tail95) : var95;
  const cvar99 = tail99.length > 0 ? mean(tail99) : var99;

  return {
    confidence,
    var95: Math.abs(var95),
    var99: Math.abs(var99),
    cvar95: Math.abs(cvar95),
    cvar99: Math.abs(cvar99),
    worstCases: tail99.length > 0 ? tail99.slice(0, 5) : [],
  };
}

// ==================== 压力测试 ====================

/**
 * 预定义压力情景
 */
export const STRESS_SCENARIOS: StressScenario[] = [
  {
    name: 'market_crash_08',
    description: '2008年式股灾（市场-30%）',
    shocks: { __market__: -0.30 },
  },
  {
    name: 'market_crash_15',
    description: '2015年股灾（市场-40%）',
    shocks: { __market__: -0.40 },
  },
  {
    name: 'correlation_spike',
    description: '相关性飙升（所有相关性→1）',
    shocks: { __correlation_spike__: -0.15 },
  },
  {
    name: 'volatility_doubling',
    description: '波动率翻倍冲击',
    shocks: { __volatility_x2__: -0.10 },
  },
  {
    name: 'sector_rotation',
    description: '科技股崩盘（成长→价值轮动）',
    shocks: { __tech_sector__: -0.25, __value_sector__: 0.05 },
  },
];

/**
 * 执行压力测试
 * positions: 当前持仓
 * getIndustryFn: 获取股票行业的函数
 * getMarketCapFn: 获取市值的函数
 */
export function runStressTest(
  positions: Position[],
  totalAssets: number,
  getIndustryFn?: (code: string) => string,
  getMarketCapFn?: (code: string) => number
): StressTestResult[] {
  if (positions.length === 0) return [];
  const totalMktVal = positions.reduce((s, p) => s + p.marketValue, 0);
  if (totalMktVal <= 0) return [];

  return STRESS_SCENARIOS.map((scenario) => {
    let portfolioLoss = 0;
    const positionLosses: { code: string; loss: number; lossPct: number }[] = [];

    for (const pos of positions) {
      const weight = pos.marketValue / totalMktVal;
      let shock = scenario.shocks['__market__'] || 0;

      // 行业特定冲击
      if (scenario.shocks['__tech_sector__'] && getIndustryFn) {
        const ind = getIndustryFn(pos.code) || '';
        if (ind.includes('电子') || ind.includes('计算机') || ind.includes('通信') || ind.includes('半导体')) {
          shock = scenario.shocks['__tech_sector__'];
        } else if (ind.includes('银行') || ind.includes('保险') || ind.includes('公用事业')) {
          shock = scenario.shocks['__value_sector__'] || shock;
        }
      }

      // 小盘股额外脆弱（波动率冲击时）
      if (scenario.shocks['__volatility_x2__'] && getMarketCapFn) {
        const cap = getMarketCapFn(pos.code) || 0;
        if (cap < 50) shock *= 1.3; // 小盘多跌30%
        else if (cap < 200) shock *= 1.1;
      }

      const loss = pos.marketValue * shock;
      portfolioLoss += loss;
      positionLosses.push({ code: pos.code, loss, lossPct: shock });
    }

    return {
      scenario: scenario.name,
      portfolioLoss,
      portfolioLossPct: totalAssets > 0 ? portfolioLoss / totalAssets * 100 : 0,
      positionLosses: positionLosses.sort((a, b) => a.loss - b.loss),
    };
  });
}

// ==================== 集中度分析 ====================

/**
 * 分析组合的集中度风险
 */
export function analyzeConcentration(
  positions: Position[],
  totalAssets: number,
  getIndustryFn?: (code: string) => string
): ConcentrationRisk {
  if (positions.length === 0) {
    return {
      singleStock: [],
      industry: [],
      maxSingleWeight: 0,
      maxIndustryWeight: 0,
      hhi: 0,
    };
  }

  const totalMktVal = positions.reduce((s, p) => s + p.marketValue, 0);
  if (totalMktVal <= 0) {
    return {
      singleStock: [],
      industry: [],
      maxSingleWeight: 0,
      maxIndustryWeight: 0,
      hhi: 0,
    };
  }

  // 个股集中度
  const singleStock = positions.map((p) => {
    const weight = p.marketValue / totalMktVal;
    return {
      code: p.code,
      weight,
      warning: weight > 0.25, // 单股超25%预警
    };
  }).sort((a, b) => b.weight - a.weight);

  // 行业集中度
  const industryMap = new Map<string, { weight: number; members: string[] }>();
  for (const p of positions) {
    const weight = p.marketValue / totalMktVal;
    const ind = getIndustryFn ? (getIndustryFn(p.code) || '未分类') : '未分类';
    const existing = industryMap.get(ind) || { weight: 0, members: [] };
    existing.weight += weight;
    existing.members.push(p.code);
    industryMap.set(ind, existing);
  }

  const industry = Array.from(industryMap.entries())
    .map(([industryName, data]) => ({
      industry: industryName,
      weight: data.weight,
      members: data.members,
      warning: data.weight > 0.40, // 行业超40%预警
    }))
    .sort((a, b) => b.weight - a.weight);

  // HHI指数（权重平方和，0-1，越高越集中）
  const hhi = singleStock.reduce((sum, s) => sum + s.weight * s.weight, 0);

  return {
    singleStock,
    industry,
    maxSingleWeight: singleStock[0]?.weight || 0,
    maxIndustryWeight: industry[0]?.weight || 0,
    hhi,
  };
}

// ==================== 综合风险评分 ====================

/**
 * 生成完整的组合风险报告
 */
export function generatePortfolioRiskReport(
  positions: Position[],
  totalAssets: number,
  portfolioReturns: number[],
  returnsByCode: Record<string, number[]>,
  getIndustryFn?: (code: string) => string,
  getMarketCapFn?: (code: string) => number
): PortfolioRiskReport {
  // 1. 相关性
  const corr = computeCorrelationMatrix(returnsByCode);
  const highlyCorrelated: { a: string; b: string; corr: number }[] = [];
  let corrSum = 0, corrCount = 0, maxCorr = 0;
  if (corr.codes.length > 1) {
    for (let i = 0; i < corr.codes.length; i++) {
      for (let j = i + 1; j < corr.codes.length; j++) {
        const c = corr.matrix[i][j];
        corrSum += c;
        corrCount++;
        if (c > maxCorr) maxCorr = c;
        if (c > 0.7) {
          highlyCorrelated.push({ a: corr.codes[i], b: corr.codes[j], corr: c });
        }
      }
    }
  }
  const avgCorr = corrCount > 0 ? corrSum / corrCount : 0;

  // 2. CVaR
  const cvar = computeCVaR(portfolioReturns);

  // 3. 压力测试
  const stressTest = runStressTest(positions, totalAssets, getIndustryFn, getMarketCapFn);

  // 4. 集中度
  const concentration = analyzeConcentration(positions, totalAssets, getIndustryFn);

  // 综合评分（0-100）
  let score = 0;
  const recommendations: string[] = [];

  // 相关性贡献（0-25分）
  const corrScore = Math.min(25, avgCorr * 25 + highlyCorrelated.length * 5);
  score += corrScore;
  if (highlyCorrelated.length > 0) {
    recommendations.push(`高相关持仓对 ${highlyCorrelated.length} 对（相关系数>0.7），建议分散`);
  }

  // CVaR贡献（0-25分）
  const cvarPct = totalAssets > 0 ? cvar.cvar95 / totalAssets : 0;
  const cvarScore = Math.min(25, cvarPct * 250);
  score += cvarScore;
  if (cvarPct > 0.02) {
    recommendations.push(`95% CVaR=${(cvarPct * 100).toFixed(1)}%，极端风险偏高`);
  }

  // 压力测试贡献（0-25分）
  const worstStress = stressTest.reduce((worst, r) =>
    Math.min(worst, r.portfolioLossPct), 0);
  const stressScore = Math.min(25, Math.abs(worstStress) * 2);
  score += stressScore;
  if (worstStress < -15) {
    recommendations.push(`极端情景下最大亏损 ${worstStress.toFixed(1)}%，需关注尾部风险`);
  }

  // 集中度贡献（0-25分）
  let concScore = 0;
  if (concentration.maxSingleWeight > 0.25) concScore += 10;
  if (concentration.maxSingleWeight > 0.33) concScore += 5;
  if (concentration.maxIndustryWeight > 0.40) concScore += 10;
  if (concentration.hhi > 0.15) concScore += 5;
  score += concScore;
  if (concentration.maxSingleWeight > 0.25) {
    recommendations.push(`单股权重 ${(concentration.maxSingleWeight * 100).toFixed(0)}% 超阈值25%`);
  }
  if (concentration.maxIndustryWeight > 0.40) {
    recommendations.push(`单一行业权重 ${(concentration.maxIndustryWeight * 100).toFixed(0)}% 超阈值40%`);
  }

  score = Math.min(100, Math.round(score));

  const level: PortfolioRiskReport['level'] =
    score >= 75 ? 'critical' :
    score >= 50 ? 'high' :
    score >= 25 ? 'medium' : 'low';

  return {
    score,
    level,
    correlation: {
      avgCorrelation: avgCorr,
      maxCorrelation: maxCorr,
      highlyCorrelatedPairs: highlyCorrelated,
    },
    cvar,
    stressTest,
    concentration,
    recommendations,
  };
}

// ==================== 工具函数 ====================

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}
