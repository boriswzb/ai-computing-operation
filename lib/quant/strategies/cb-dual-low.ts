/**
 * Quant V3 — 可转债双低策略 (P2-9)
 *
 * 双低值 = 转债价格 + 转股溢价率 × 100
 * 学术界和业界公认的有效因子（安道全《可转债魔法书》）
 *
 * 策略规则：
 * 1. 计算 双低值，升序排序
 * 2. 双低 < 130 → "双低区间"；< 120 → "安全区间"
 * 3. 结合到期收益率 YTD > 0 过滤
 * 4. Top N 等权持仓，定期换仓
 */

// ==================== 类型 ====================

export interface ConvertibleBond {
  /** 转债代码 */
  code: string;
  /** 转债名称 */
  name: string;
  /** 转债价格 */
  price: number;
  /** 转股价值 */
  conversionValue: number;
  /** 转股溢价率 (0.25 = 25%) */
  conversionPremium: number;
  /** 到期收益率 (0.02 = 2%) */
  ytm: number;
  /** 剩余期限（年） */
  remainingYears: number;
  /** 债券评级 */
  rating: string;
  /** 正股代码 */
  stockCode: string;
}

export interface CBRankingResult {
  code: string;
  name: string;
  price: number;
  conversionPremium: number;
  /** 双低值 = 价格 + 溢价率*100 */
  dualLow: number;
  ytm: number;
  rating: string;
  /** 双低区间分类 */
  zone: 'safe' | 'moderate' | 'risky';
}

export interface CBPortfolio {
  /** 入选可转债 */
  holdings: CBRankingResult[];
  /** 平均双低值 */
  avgDualLow: number;
  /** 平均到期收益率 */
  avgYtm: number;
  /** 分散度（最大 - 最小双低） */
  dispersion: number;
}

// ==================== 配置 ====================

export interface CBStrategyConfig {
  /** 最大持仓数量 */
  maxHoldings: number;
  /** 双低选股上限（超过排除） */
  maxDualLow: number;
  /** 最高转股溢价率 */
  maxPremium: number;
  /** 最低到期收益率 */
  minYtm: number;
  /** 价格上限 */
  maxPrice: number;
  /** 排除评级（如 ['C', 'CC'] 排除垃圾债） */
  excludeRatings: string[];
}

export const DEFAULT_CB_CONFIG: CBStrategyConfig = {
  maxHoldings: 10,
  maxDualLow: 150,
  maxPremium: 0.50,
  minYtm: 0,
  maxPrice: 150,
  excludeRatings: ['C', 'CC'],
};

// ==================== 核心逻辑 ====================

/**
 * 计算双低值
 */
export function computeDualLow(price: number, conversionPremium: number): number {
  return price + conversionPremium * 100;
}

/**
 * 双低区间分类
 */
export function getDualLowZone(dualLow: number): CBRankingResult['zone'] {
  if (dualLow <= 120) return 'safe';
  if (dualLow <= 135) return 'moderate';
  return 'risky';
}

/**
 * 评分（越高越好）：双低越低越好，YTM越高越好
 */
export function scoreCB(cb: CBRankingResult): number {
  // 双低分：150 - dualLow（越高越好，满分约 150-100=50）
  const dualLowScore = Math.max(0, 150 - cb.dualLow);
  // YTM分：ytm * 200（2% ytm → 4分）
  const ytmScore = Math.max(0, cb.ytm * 200);
  // 评级分
  const ratingScore = ['AAA', 'AA+', 'AA'].includes(cb.rating) ? 3 :
    ['AA-', 'A+', 'A'].includes(cb.rating) ? 2 :
    ['A-', 'BBB+', 'BBB'].includes(cb.rating) ? 1 : 0;
  return dualLowScore + ytmScore + ratingScore;
}

/**
 * 过滤并排序可转债
 */
export function rankConvertibleBonds(
  bonds: ConvertibleBond[],
  config: CBStrategyConfig = DEFAULT_CB_CONFIG
): CBRankingResult[] {
  const filtered = bonds.filter(cb => {
    // 价格过滤
    if (cb.price > config.maxPrice) return false;
    // 溢价率过滤
    if (cb.conversionPremium > config.maxPremium) return false;
    // YTM 过滤
    if (cb.ytm < config.minYtm) return false;
    // 评级过滤
    if (config.excludeRatings.includes(cb.rating)) return false;
    return true;
  });

  const ranked = filtered
    .map(cb => {
      const dualLow = computeDualLow(cb.price, cb.conversionPremium);
      return {
        code: cb.code,
        name: cb.name,
        price: cb.price,
        conversionPremium: cb.conversionPremium,
        dualLow,
        ytm: cb.ytm,
        rating: cb.rating,
        zone: getDualLowZone(dualLow),
      } as CBRankingResult;
    })
    .filter(r => r.dualLow <= config.maxDualLow)
    .sort((a, b) => scoreCB(b) - scoreCB(a)); // 按评分降序

  return ranked;
}

/**
 * 构建双低组合
 */
export function buildCBPortfolio(
  rankedBonds: CBRankingResult[],
  config: CBStrategyConfig = DEFAULT_CB_CONFIG
): CBPortfolio {
  const holdings = rankedBonds.slice(0, config.maxHoldings);

  if (holdings.length === 0) {
    return { holdings: [], avgDualLow: 0, avgYtm: 0, dispersion: 0 };
  }

  const avgDualLow = holdings.reduce((s, h) => s + h.dualLow, 0) / holdings.length;
  const avgYtm = holdings.reduce((s, h) => s + h.ytm, 0) / holdings.length;
  const dualLows = holdings.map(h => h.dualLow);
  const dispersion = Math.max(...dualLows) - Math.min(...dualLows);

  return { holdings, avgDualLow, avgYtm, dispersion };
}
