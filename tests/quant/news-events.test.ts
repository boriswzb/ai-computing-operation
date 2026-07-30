/**
 * P2-8: 新闻事件信号 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeSentiment,
  detectEvents,
  computeEventSignal,
  analyzeNewsSignals,
  type EventType,
} from '@/lib/quant/signals/news-events';

// ==================== 情感分析 ====================

test('analyzeSentiment: 空文本返回零', () => {
  const result = analyzeSentiment('');
  assert.equal(result.score, 0);
  assert.equal(result.confidence, 0);
});

test('analyzeSentiment: 正面文本', () => {
  const result = analyzeSentiment('公司业绩超预期，净利润增长突破新高');
  assert.ok(result.score > 0);
  assert.ok(result.positiveHits.length > 0);
});

test('analyzeSentiment: 负面文本', () => {
  const result = analyzeSentiment('公司亏损严重，高管减持，面临退市风险');
  assert.ok(result.score < 0);
  assert.ok(result.negativeHits.length > 0);
});

test('analyzeSentiment: 中性文本', () => {
  const result = analyzeSentiment('该公司今日召开股东大会');
  assert.equal(result.score, 0);
});

test('analyzeSentiment: 得分在 [-1, 1] 范围内', () => {
  const text = '超预期增长突破涨停利好分红增持回购中标合作转型扭亏预增';
  const result = analyzeSentiment(text);
  assert.ok(result.score >= -1 && result.score <= 1);
});

test('analyzeSentiment: confidence 范围正确', () => {
  const result1 = analyzeSentiment('超预期');
  assert.ok(result1.confidence > 0 && result1.confidence <= 1);
  const result2 = analyzeSentiment('');
  assert.equal(result2.confidence, 0);
});

// ==================== 事件检测 ====================

test('detectEvents: 空文本返回空数组', () => {
  assert.equal(detectEvents('').length, 0);
});

test('detectEvents: 业绩预告', () => {
  const events = detectEvents('公司发布业绩预告，预计净利润预增50%');
  assert.ok(events.some(e => e.type === 'earnings_preview'));
});

test('detectEvents: 回购事件', () => {
  const events = detectEvents('公司计划回购股份，回购金额不超过5亿元');
  assert.ok(events.some(e => e.type === 'buyback'));
});

test('detectEvents: 解禁事件', () => {
  const events = detectEvents('限售股解禁，首发原始股东上市流通');
  assert.ok(events.some(e => e.type === 'lockup_expiry'));
});

test('detectEvents: 龙虎榜', () => {
  const evts = detectEvents('股票登上龙虎榜，交易异动换手率异常');
  assert.ok(evts.some(e => e.type === 'longhu'));
});

test('detectEvents: 重大事件', () => {
  const events = detectEvents('公司筹划重大资产重组');
  assert.ok(events.some(e => e.type === 'major_event'));
});

test('detectEvents: 多个事件同时检测', () => {
  const events = detectEvents('公司与某集团达成战略合作，计划回购股份');
  assert.ok(events.length >= 2);
});

test('detectEvents: 事件包含 impact 和 validDays', () => {
  const events = detectEvents('限售股解禁');
  const lockup = events.find(e => e.type === 'lockup_expiry');
  assert.ok(lockup);
  assert.ok(lockup!.impact < 0);
  assert.ok(lockup!.validDays > 0);
});

// ==================== 事件因子 ====================

test('computeEventSignal: 无事件返回零', () => {
  const signal = computeEventSignal([]);
  assert.equal(signal.scoreAdjustment, 0);
  assert.equal(signal.shouldAvoid, false);
});

test('computeEventSignal: 正面事件加分', () => {
  const signal = computeEventSignal([{
    type: 'buyback',
    impact: 0.3,
    validDays: 10,
    matchedKeywords: ['回购'],
    description: '回购',
  }]);
  assert.ok(signal.scoreAdjustment > 0);
});

test('computeEventSignal: 严重负面事件应避免', () => {
  const signal = computeEventSignal([{
    type: 'lockup_expiry',
    impact: -0.6,
    validDays: 3,
    matchedKeywords: ['退市'],
    description: '退市风险',
  }]);
  assert.equal(signal.shouldAvoid, true);
});

test('computeEventSignal: scoreAdjustment 在合理范围', () => {
  const signal = computeEventSignal([{
    type: 'major_event',
    impact: 1.0,
    validDays: 15,
    matchedKeywords: ['重组'],
    description: '重组',
  }]);
  assert.ok(signal.scoreAdjustment >= -30 && signal.scoreAdjustment <= 30);
});

test('computeEventSignal: 多事件综合', () => {
  const signals = computeEventSignal([
    { type: 'earnings_preview', impact: 0.5, validDays: 5, matchedKeywords: ['预增'], description: '业绩预增' },
    { type: 'lockup_expiry', impact: -0.4, validDays: 3, matchedKeywords: ['解禁'], description: '解禁' },
  ]);
  // 综合得分应该兼顾正负
  assert.ok(typeof signals.scoreAdjustment === 'number');
});

// ==================== 综合分析 ====================

test('analyzeNewsSignals: 综合处理多条新闻', () => {
  const result = analyzeNewsSignals([
    '公司业绩超预期',
    '高管减持股份',
    '公司计划回购股份',
  ]);
  assert.ok(result.sentiment.length === 3);
  assert.ok(result.events.length > 0);
});

test('analyzeNewsSignals: 负面情感生成事件', () => {
  const result = analyzeNewsSignals([
    '公司暴雷，亏损严重，面临退市',
  ]);
  assert.ok(result.events.some(e => e.description === '新闻负面情感'));
});

test('analyzeNewsSignals: combined reason 包含事件描述', () => {
  const result = analyzeNewsSignals(['公司计划股份回购']);
  assert.ok(result.combined.reason.includes('事件信号'));
});
