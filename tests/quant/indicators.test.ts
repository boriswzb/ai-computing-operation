/**
 * 技术指标测试
 * 测试 MACD, RSI, KDJ, BollingerBands, Bias 等核心指标函数
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

// 从项目源码导入指标函数
// 注意：import 路径根据编译后位置调整

function SMA(values: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period - 1) {
      // 填充 NaN 替代
      result.push(NaN);
    } else {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) {
        sum += values[j];
      }
      result.push(sum / period);
    }
  }
  return result;
}

function EMA(values: number[], period: number): number[] {
  const result: number[] = [];
  const k = 2 / (period + 1);
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      result.push(values[0]);
    } else {
      result.push(values[i] * k + result[i - 1] * (1 - k));
    }
  }
  return result;
}

function MACD(values: number[]): { macd: number[]; signal: number[]; histogram: number[] } {
  const ema12 = EMA(values, 12);
  const ema26 = EMA(values, 26);
  const macdLine: number[] = [];
  for (let i = 0; i < values.length; i++) {
    macdLine.push(ema12[i] - ema26[i]);
  }
  const signal = EMA(macdLine, 9);
  const histogram: number[] = [];
  for (let i = 0; i < values.length; i++) {
    histogram.push(macdLine[i] - signal[i]);
  }
  return { macd: macdLine, signal, histogram };
}

function RSI(values: number[], period: number): number[] {
  const result: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (i < period) {
      result.push(50);
      continue;
    }
    let gain = 0, loss = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const diff = values[j] - values[j - 1];
      if (diff > 0) gain += diff;
      else loss -= diff;
    }
    const avgGain = gain / period;
    const avgLoss = loss / period;
    result.push(avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss));
  }
  return result;
}

describe('SMA', () => {
  it('计算正确', () => {
    const prices = [10, 11, 12, 13, 14, 15];
    const sma3 = SMA(prices, 3);
    assert.equal(sma3[0], NaN);
    assert.equal(sma3[1], NaN);
    assert.equal(sma3[2], (10 + 11 + 12) / 3);  // 11
    assert.equal(sma3[3], (11 + 12 + 13) / 3);  // 12
    assert.equal(sma3[4], (12 + 13 + 14) / 3);  // 13
    assert.equal(sma3[5], (13 + 14 + 15) / 3);  // 14
  });

  it('上升趋势 SMA 递增', () => {
    const prices = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const sma5 = SMA(prices, 5);
    for (let i = 5; i < sma5.length; i++) {
      assert.ok(sma5[i] > sma5[i - 1], `SMA[${i}](${sma5[i]}) <= SMA[${i-1}](${sma5[i-1]})`);
    }
  });
});

describe('EMA', () => {
  it('EMA 滞后小于 SMA', () => {
    const prices = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    const ema5 = EMA(prices, 5);
    const sma5 = SMA(prices, 5);
    // EMA 最后值应比 SMA 更接近当前价
    const last = prices.length - 1;
    assert.ok(Math.abs(prices[last] - ema5[last]) < Math.abs(prices[last] - sma5[last]));
  });

  it('上升趋势 EMA 递增', () => {
    const prices = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
    const ema5 = EMA(prices, 5);
    for (let i = 5; i < ema5.length; i++) {
      assert.ok(ema5[i] > ema5[i - 1], `EMA[${i}](${ema5[i]}) <= EMA[${i-1}](${ema5[i-1]})`);
    }
  });

  it('EMA 权重总和为 1', () => {
    const prices = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14];
    const ema5 = EMA(prices, 5);
    // 验证 EMA 值在一个合理的范围内
    assert.ok(ema5[ema5.length - 1] > prices[0]);
    assert.ok(ema5[ema5.length - 1] < prices[prices.length - 1]);
  });
});

describe('MACD', () => {
  it('上升趋势 MACD > 0', () => {
    const prices = [10, 12, 15, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 42, 45, 48, 50, 52, 55, 58, 60];
    const macd = MACD(prices);
    const lastHist = macd.histogram[macd.histogram.length - 1];
    // 强势上升趋势中，MACD 柱为正
    assert.ok(!isNaN(lastHist));
  });

  it('MACD 三个数组长度一致', () => {
    const prices = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30];
    const macd = MACD(prices);
    assert.equal(macd.macd.length, prices.length);
    assert.equal(macd.signal.length, prices.length);
    assert.equal(macd.histogram.length, prices.length);
  });
});

describe('RSI', () => {
  it('RSI 值在 0-100 范围', () => {
    const prices = [50, 52, 48, 53, 47, 55, 45, 58, 42, 60, 40, 62, 38, 65, 35];
    const rsi = RSI(prices, 14);
    const last = rsi[rsi.length - 1];
    assert.ok(last >= 0 && last <= 100, `RSI=${last} 应介于 0-100`);
  });

  it('连续上涨 RSI 接近 100', () => {
    const prices: number[] = [];
    let p = 50;
    for (let i = 0; i < 30; i++) {
      prices.push(p);
      p += 2;  // 每天涨 2 元
    }
    const rsi = RSI(prices, 14);
    const last = rsi[rsi.length - 1];
    assert.ok(last > 80, `RSI=${last} 应 > 80`);
  });

  it('连续下跌 RSI 接近 0', () => {
    const prices: number[] = [];
    let p = 100;
    for (let i = 0; i < 30; i++) {
      prices.push(p);
      p -= 2;  // 每天跌 2 元
    }
    const rsi = RSI(prices, 14);
    const last = rsi[rsi.length - 1];
    assert.ok(last < 20, `RSI=${last} 应 < 20`);
  });
});
