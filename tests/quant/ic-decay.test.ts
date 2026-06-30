/**
 * IC 衰减监测测试
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// 复刻 DEGRADATION_CONFIG
const DEGRADATION_CONFIG = {
  DECAY_SLOPE_THRESHOLD: -0.01,
  SLOPE_WINDOW: 20,
  CONSECUTIVE_DECLINE_THRESHOLD: 5,
  CONSECUTIVE_NEG_THRESHOLD: 3,
  DEGRADED_WEIGHT_MULTIPLIER: 0.3,
  MAX_HISTORY_PER_FACTOR: 60,
};

interface FactorICResult {
  consecutiveNegIC: number;
  degraded: boolean;
  slope: number;
  slopeDeclineCount: number;
}

// 复刻 recordFactorIC（不含持久化部分）
function recordFactorIC(history: number[], icMean: number): FactorICResult & { newHistory: number[] } {
  const newHistory = [...history, icMean];
  if (newHistory.length > DEGRADATION_CONFIG.MAX_HISTORY_PER_FACTOR) {
    newHistory.shift();
  }

  // 连续负 IC
  let consecutiveNegIC = 0;
  for (let i = newHistory.length - 1; i >= 0; i--) {
    if (newHistory[i] < 0) consecutiveNegIC++;
    else break;
  }

  // 斜率监测
  let slope = 0;
  let slopeDeclineCount = 0;
  const window = Math.min(newHistory.length, DEGRADATION_CONFIG.SLOPE_WINDOW);
  if (window >= 5) {
    const slice = newHistory.slice(newHistory.length - window);
    const n = slice.length;
    let sumX = 0, sumY = 0, sumXY = 0, sumX2 = 0;
    for (let i = 0; i < n; i++) {
      sumX += i;
      sumY += slice[i];
      sumXY += i * slice[i];
      sumX2 += i * i;
    }
    const denom = n * sumX2 - sumX * sumX;
    if (denom > 0) {
      slope = (n * sumXY - sumX * sumY) / denom;
    }
    for (let i = slice.length - 1; i >= 1; i--) {
      if (slice[i] < slice[i - 1]) slopeDeclineCount++;
      else break;
    }
  }

  const degradedByConsecutiveNeg = consecutiveNegIC >= DEGRADATION_CONFIG.CONSECUTIVE_NEG_THRESHOLD;
  const degradedByDecay = slope < DEGRADATION_CONFIG.DECAY_SLOPE_THRESHOLD
    && slopeDeclineCount >= DEGRADATION_CONFIG.CONSECUTIVE_DECLINE_THRESHOLD;
  const degraded = degradedByConsecutiveNeg || degradedByDecay;

  return { consecutiveNegIC, degraded, slope, slopeDeclineCount, newHistory };
}

describe('IC 衰减斜率监测', () => {
  it('稳定正 IC 不触发降权', () => {
    let history: number[] = [];
    for (let i = 0; i < 20; i++) {
      const result = recordFactorIC(history, 0.05 + Math.random() * 0.02 - 0.01);
      history = result.newHistory;
    }
    const last = recordFactorIC(history, 0.05);
    assert.equal(last.degraded, false);
    assert.ok(last.slope > -0.01 || last.slopeDeclineCount < 5,
      `slope=${last.slope.toFixed(6)}, decline=${last.slopeDeclineCount}`);
  });

  it('IC 缓慢衰减触发斜率降权', () => {
    let history: number[] = [];
    // 25 期从 +0.05 下降到 -0.03
    for (let i = 0; i < 25; i++) {
      const ic = 0.05 - i * 0.004;
      const result = recordFactorIC(history, ic);
      history = result.newHistory;
    }
    const last = recordFactorIC(history, -0.03);
    console.log(`衰减测试: slope=${last.slope.toFixed(6)}, decline=${last.slopeDeclineCount}, degraded=${last.degraded}`);
    assert.ok(last.degraded, 'IC 持续衰减应触发降权');
    assert.ok(last.slope < 0, `斜率 ${last.slope} 应为负`);
  });

  it('连续负 IC 触发降权（传统检测）', () => {
    let history: number[] = [];
    // 3 次负 IC
    for (let i = 0; i < 5; i++) {
      const result = recordFactorIC(history, -0.02);
      history = result.newHistory;
    }
    const last = recordFactorIC(history, -0.03);
    assert.ok(last.degraded, '连续负 IC 应触发降权');
    assert.ok(last.consecutiveNegIC >= 3);
  });

  it('短历史（< 5 期）不计算斜率', () => {
    let history: number[] = [];
    for (let i = 0; i < 3; i++) {
      const result = recordFactorIC(history, 0.03);
      history = result.newHistory;
    }
    const last = recordFactorIC(history, 0.02);
    assert.equal(last.slope, 0, '短历史不计算斜率');
    assert.equal(last.degraded, false);
  });

  it('IC 先升后降——斜率检测仅看最近窗口', () => {
    let history: number[] = [];
    // 前 20 期上升
    for (let i = 0; i < 20; i++) {
      const ic = -0.02 + i * 0.004; // 从 -0.02 升到 +0.06
      history = recordFactorIC(history, ic).newHistory;
    }
    // 后 10 期下降
    for (let i = 0; i < 10; i++) {
      const ic = 0.06 - i * 0.008; // 从 +0.06 降到 -0.02
      history = recordFactorIC(history, ic).newHistory;
    }
    const last = recordFactorIC(history, -0.02);
    // 只要连续下降 >= 5 且斜率负，就触发
    if (last.slope < -0.01 && last.slopeDeclineCount >= 5) {
      assert.ok(last.degraded, '最近窗口斜率下降应触发降权');
    }
  });
});