/**
 * Quant V3 — 新闻事件信号 (P2-8)
 *
 * 组件：
 * 1. 简单情感分析器 — 基于关键词匹配的评分（无需外部 NLP）
 * 2. 事件检测器 — 从文本中提取特定事件类型（业绩预告/回购/解禁/龙虎榜）
 * 3. 事件因子 — 将事件转化为交易信号分数调整
 *
 * 设计原则：纯函数、零外部依赖，可回测
 */

// ==================== 情感分析 ====================

export interface SentimentResult {
  /** 情感得分 -1（极度负面）到 +1（极度正面） */
  score: number;
  /** 匹配到的正面关键词 */
  positiveHits: string[];
  /** 匹配到的负面关键词 */
  negativeHits: string[];
  /** 确定性（0-1），匹配词越多越确定 */
  confidence: number;
}

/** 正面关键词表（A股特征） */
const POSITIVE_KEYWORDS: [string, number][] = [
  ['超预期', 0.8], ['利好', 0.6], ['增长', 0.4], ['突破', 0.5],
  ['涨停', 0.7], ['创新高', 0.6], ['分红', 0.3], ['增持', 0.5],
  ['回购', 0.4], ['中标', 0.5], ['合作', 0.3], ['转型', 0.3],
  ['扭亏', 0.7], ['预增', 0.6], ['高送转', 0.4], ['龙头', 0.4],
  ['订单', 0.3], ['营收', 0.3], ['净利', 0.3], ['放量', 0.3],
];

/** 负面关键词表 */
const NEGATIVE_KEYWORDS: [string, number][] = [
  ['利空', -0.6], ['下跌', -0.4], ['亏损', -0.7], ['减持', -0.5],
  ['退市', -0.9], ['违规', -0.7], ['立案', -0.6], ['暴雷', -0.8],
  ['跌停', -0.7], ['创新低', -0.5], ['ST', -0.6], ['风险', -0.4],
  ['下滑', -0.5], ['下降', -0.3], ['逾期', -0.6], ['债务', -0.5],
  ['诉讼', -0.5], ['问询', -0.4], ['处罚', -0.6], ['平仓', -0.5],
];

/**
 * 分析文本情感得分
 * @param text 输入文本（新闻标题/摘要）
 */
export function analyzeSentiment(text: string): SentimentResult {
  if (!text || text.trim().length === 0) {
    return { score: 0, positiveHits: [], negativeHits: [], confidence: 0 };
  }

  const positiveHits: string[] = [];
  const negativeHits: string[] = [];
  let totalScore = 0;
  let hitCount = 0;

  for (const [keyword, weight] of POSITIVE_KEYWORDS) {
    if (text.includes(keyword)) {
      positiveHits.push(keyword);
      totalScore += weight;
      hitCount++;
    }
  }

  for (const [keyword, weight] of NEGATIVE_KEYWORDS) {
    if (text.includes(keyword)) {
      negativeHits.push(keyword);
      totalScore += weight;
      hitCount++;
    }
  }

  // 归一化到 [-1, 1]
  const score = hitCount > 0 ? Math.max(-1, Math.min(1, totalScore / Math.max(1, hitCount * 0.5))) : 0;
  const confidence = Math.min(1, hitCount * 0.2); // 每词贡献 0.2 确定性

  return { score, positiveHits, negativeHits, confidence };
}

// ==================== 事件检测 ====================

export type EventType =
  | 'earnings_preview'  // 业绩预告
  | 'buyback'           // 回购
  | 'lockup_expiry'     // 限售股解禁
  | 'longhu'            // 龙虎榜
  | 'dividend'          // 分红派息
  | 'major_event';      // 重大事件

export interface DetectedEvent {
  type: EventType;
  /** 事件对交易的影响权重（-1 到 +1） */
  impact: number;
  /** 有效期（天），过期后信号失效 */
  validDays: number;
  /** 匹配到的关键词 */
  matchedKeywords: string[];
  /** 描述 */
  description: string;
}

/** 事件规则表 */
const EVENT_RULES: { type: EventType; keywords: string[]; impact: number; validDays: number; description: string }[] = [
  { type: 'earnings_preview', keywords: ['预增', '预亏', '业绩预告', '扭亏', '亏损', '盈利', '净利'], impact: 0.5, validDays: 5, description: '业绩预告' },
  { type: 'buyback', keywords: ['回购', '股份回购', '回购股份', '增持'], impact: 0.3, validDays: 10, description: '回购/增持' },
  { type: 'lockup_expiry', keywords: ['解禁', '限售股', '首发原始', '非公开发行'], impact: -0.4, validDays: 3, description: '限售股解禁' },
  { type: 'longhu', keywords: ['龙虎榜', '上交所', '深交所', '交易异动', '换手率', '偏离值'], impact: 0.2, validDays: 2, description: '交易异动/龙虎榜' },
  { type: 'dividend', keywords: ['分红', '派息', '送股', '转增', '股权登记'], impact: 0.1, validDays: 1, description: '分红派息' },
  { type: 'major_event', keywords: ['重大', '重组', '收购', '合并', '战略合作', '股权转让'], impact: 0.6, validDays: 15, description: '重大事件' },
];

/**
 * 从文本检测事件
 */
export function detectEvents(text: string): DetectedEvent[] {
  if (!text || text.trim().length === 0) return [];

  const detected: DetectedEvent[] = [];
  for (const rule of EVENT_RULES) {
    const matched: string[] = [];
    for (const kw of rule.keywords) {
      if (text.includes(kw)) {
        matched.push(kw);
      }
    }
    if (matched.length > 0) {
      detected.push({
        type: rule.type,
        impact: rule.impact,
        validDays: rule.validDays,
        matchedKeywords: matched,
        description: rule.description,
      });
    }
  }

  return detected;
}

// ==================== 事件因子 ====================

export interface EventSignal {
  /** 事件调整后的得分调整（加/减到因子分上） */
  scoreAdjustment: number;
  /** 事件描述 */
  reason: string;
  /** 是否应该避免开仓 */
  shouldAvoid: boolean;
}

/**
 * 根据事件生成交易信号调整
 */
export function computeEventSignal(events: DetectedEvent[]): EventSignal {
  if (events.length === 0) {
    return { scoreAdjustment: 0, reason: '', shouldAvoid: false };
  }

  let totalImpact = 0;
  let avoid = false;
  const descriptions: string[] = [];

  for (const event of events) {
    totalImpact += event.impact;
    descriptions.push(event.description);

    // 严重负面事件 → 避免开仓
    if (event.impact <= -0.5) {
      avoid = true;
    }
  }

  // 冲击力最强的决定方向
  const maxImpact = Math.max(...events.map(e => Math.abs(e.impact)));
  const scoreAdjustment = Math.max(-30, Math.min(30, totalImpact * maxImpact * 30));

  return {
    scoreAdjustment,
    reason: `事件信号: ${descriptions.join(', ')}`,
    shouldAvoid: avoid,
  };
}

/**
 * 组合：文本 → 情感 + 事件 + 综合信号
 */
export function analyzeNewsSignals(texts: string[]): {
  sentiment: SentimentResult[];
  events: DetectedEvent[];
  combined: EventSignal;
} {
  const sentiments = texts.map(analyzeSentiment);
  const events: DetectedEvent[] = [];
  for (const text of texts) {
    events.push(...detectEvents(text));
  }

  // 综合：负面情感也作为事件处理
  const negativeEvents: DetectedEvent[] = sentiments
    .filter(s => s.score < -0.3 && s.confidence > 0.2)
    .map((s) => ({
      type: 'major_event' as EventType,
      impact: s.score * 0.5,
      validDays: 2,
      matchedKeywords: s.negativeHits,
      description: '新闻负面情感',
    }));

  const allEvents = [...events, ...negativeEvents];
  const combined = computeEventSignal(allEvents);

  return { sentiment: sentiments, events: allEvents, combined };
}
