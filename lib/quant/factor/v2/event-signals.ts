/**
 * Quant V3 P2-10 — 事件驱动因子
 *
 * A 股特有实证：
 * 1. 业绩预告超预期 → 公告后 3-10 天超额 1-3%
 * 2. 回购公告 → 信号后 30-60 天超额 1-2%
 * 3. 大额解禁前 5 天 → 平均跑输 1-2%（规避）
 * 4. 机构龙虎榜净买入 → 短期动量超额
 * 5. 摘帽 → 20 天内超额显著
 *
 * 实现：基于 /api/stock/announcement + /api/stock/alerts 接口
 * 关键词匹配（低延迟），信号有效期管理
 */

import type { KBar, Signal } from '../types';

// ==================== 事件类型 ====================

export type EventType =
  | 'earnings_surprise'
  | 'buyback'
  | 'unlock_coming'
  | 'institutional_buy'
  | 'high_dividend_ex'
  | 'st_removal';

export interface EventSignal {
  code: string;
  type: EventType;
  direction: 'long' | 'short';
  strength: number;
  reason: string;
  detectedAt: number;
  expiresAt: number;
}

// ==================== 有效期配置 ====================

const EVENT_DURATION: Record<EventType, number> = {
  earnings_surprise: 10 * 86400000,
  buyback: 30 * 86400000,
  unlock_coming: 7 * 86400000,
  institutional_buy: 3 * 86400000,
  high_dividend_ex: 5 * 86400000,
  st_removal: 20 * 86400000,
};

// ==================== 关键词匹配规则 ====================

interface KeywordRule {
  keywords: string[];
  type: EventType;
  direction: 'long' | 'short';
  strength: number;
}

const KEYWORD_RULES: KeywordRule[] = [
  { keywords: ['预增', '大幅预增', '业绩预增', '扭亏为盈'], type: 'earnings_surprise', direction: 'long', strength: 0.6 },
  { keywords: ['预增超', '增长超', '同比增', '业绩大幅上升'], type: 'earnings_surprise', direction: 'long', strength: 0.75 },
  { keywords: ['回购', '股份回购', '回购注销', '回购方案'], type: 'buyback', direction: 'long', strength: 0.5 },
  { keywords: ['大额回购', '回购金额', '回购实施'], type: 'buyback', direction: 'long', strength: 0.7 },
  { keywords: ['解禁', '限售解禁', '解除限售', '首发解禁'], type: 'unlock_coming', direction: 'short', strength: 0.5 },
  { keywords: ['大额解禁', '解禁市值', '天量解禁'], type: 'unlock_coming', direction: 'short', strength: 0.8 },
  { keywords: ['机构买入', '机构净买入', '机构专用'], type: 'institutional_buy', direction: 'long', strength: 0.6 },
  { keywords: ['深股通买入', '沪股通买入', '北向资金买入'], type: 'institutional_buy', direction: 'long', strength: 0.65 },
  { keywords: ['撤销退市风险', '撤销ST', '摘帽'], type: 'st_removal', direction: 'long', strength: 0.7 },
];

// ==================== 事件信号检测器 ====================

export class EventSignalDetector {
  private activeSignals: Map<string, EventSignal[]> = new Map();

  /**
   * 扫描公告，检测事件信号
   */
  scanAnnouncements(
    code: string,
    announcements: { title: string; publishTime: string }[],
    now: number = Date.now(),
  ): EventSignal[] {
    const detected: EventSignal[] = [];

    for (const ann of announcements) {
      const title = ann.title || '';
      const pubTime = new Date(ann.publishTime).getTime();
      if (now - pubTime > 30 * 86400000) continue; // >30 天忽略

      for (const rule of KEYWORD_RULES) {
        for (const kw of rule.keywords) {
          if (title.includes(kw)) {
            const existing = this.activeSignals.get(code) || [];
            if (existing.find(s => s.type === rule.type)) continue;

            const signal: EventSignal = {
              code, type: rule.type, direction: rule.direction,
              strength: rule.strength,
              reason: '[' + rule.type + '] ' + title,
              detectedAt: now,
              expiresAt: now + EVENT_DURATION[rule.type],
            };
            detected.push(signal);
            break;
          }
        }
      }
    }

    if (detected.length > 0) {
      const existing = this.activeSignals.get(code) || [];
      this.activeSignals.set(code, [...existing, ...detected]);
    }
    return detected;
  }

  /**
   * 获取当前有效的事件信号
   */
  getActiveSignals(code: string, now: number = Date.now()): EventSignal[] {
    const signals = this.activeSignals.get(code) || [];
    const active = signals.filter(s => s.expiresAt > now);
    this.activeSignals.set(code, active);
    return active;
  }

  /**
   * 转换为策略 Signal（多事件共振增强）
   */
  toStrategySignals(code: string, now: number = Date.now()): Signal[] {
    const events = this.getActiveSignals(code, now);
    if (events.length === 0) return [];

    const strongest = events.reduce((best, e) =>
      e.strength > best.strength ? e : best, events[0]);

    const bonus = 1 + (events.length - 1) * 0.15;
    const adjusted = Math.min(1, strongest.strength * bonus);

    return [{
      code, timestamp: now,
      direction: strongest.direction,
      strength: adjusted,
      reason: '[事件驱动] ' + events.map(e => e.type).join('+') + ': ' + strongest.reason,
    }];
  }

  /**
   * 获取所有活跃事件摘要
   */
  getActiveSummary(now: number = Date.now()): { code: string; type: EventType; strength: number; remainingDays: number }[] {
    const summary: { code: string; type: EventType; strength: number; remainingDays: number }[] = [];
    for (const [code, signals] of this.activeSignals) {
      for (const s of signals) {
        if (s.expiresAt > now) {
          summary.push({ code, type: s.type, strength: s.strength, remainingDays: Math.ceil((s.expiresAt - now) / 86400000) });
        }
      }
    }
    return summary.sort((a, b) => b.strength - a.strength);
  }

  /** 清除过期信号 */
  cleanup(now: number = Date.now()): void {
    for (const [code, signals] of this.activeSignals) {
      this.activeSignals.set(code, signals.filter(s => s.expiresAt > now));
    }
  }
}