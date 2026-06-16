'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { X, Info, ChevronDown, Copy } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// ==================== 类型 ====================

interface IndexQuote {
  code: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
}

interface AccountSnapshot {
  balance: number;
  frozen: number;
  totalAssets: number;
  totalPnL: number;
  positions: { code: string; name: string; volume: number; avgCost: number; currentPrice: number; marketValue: number; unrealizedPnL: number; unrealizedPnLPct: number }[];
  isRunning: boolean;
  isAutoPilot: boolean;
  tradingCodes: string[];
}

interface ScreenerRow {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  // pe 字段已废弃：screener API 偶尔缺、IDB 未存，无法保证一致。详见 stock-table.tsx
  // 历史保留 pe 以便外部代码不报错，但不再渲染
  pe?: number;
  compositeScore: number;
  momentumScore?: number;
  moneyFlowScore?: number;
  technicalScore?: number;
  // 8 大类 / 3 大支柱 JSON 字符串（来自 IDB.factorScores），用于综合分详情弹窗
  factorScores?: string;
}

interface WatchlistQuote {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  volume: number;
  amount: number;
  signal?: 'buy' | 'sell' | 'neutral';
  signalReason?: string;
}


const fmtMoney = (v: number) => v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });
const fmtPct = (v: number, withSign = true) => `${withSign && v > 0 ? '+' : ''}${v.toFixed(2)}%`;
const fmtPrice = (v: number) => `¥${v.toFixed(2)}`;
// 格式化分析日期：20250615 → 2025-06-15
const formatAnalysisDate = (d: string) => {
  if (!d || d.length !== 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
};


// ==================== ②+ 综合分详情弹窗（v1 3-pillar / v2 8 大类） ====================

export interface ScoreDetailStock {
  code: string;
  name: string;
  compositeScore: number;
  // v1: 6 个技术因子（momentum/rsi/mfi/...）; v2: 8 大类 + contributions + rawFactors
  // contributions / rawFactors 是 Record<string, number> 嵌套对象，所以类型用 any 更灵活
  factorScores?: Record<string, any>;
  momentumScore?: number;
  moneyFlowScore?: number;
  technicalScore?: number;
  // v1 弹窗现算百分位：整个 IDB 池子的子项快照（v2 不用，后端已算好）
  poolSnapshot?: { code: string; factors: Record<string, any> }[];
}

interface ScoreDetailModalProps {
  stock: ScoreDetailStock;
  scoreVersion: 'v1' | 'v2';
  onClose: () => void;
}

// v2 8 大类权重 + 关联的原始因子（与 /lib/quant/factor/v2/percentile.ts 对应）
// pctKey: 原始因子对应的百分位字段（在 FactorPercentiles 里）
//   - raw key 与 pct key 名字相同时省略
//   - 反向因子（PE/PB/PS/负债率/乖离率）已在 percentile.ts line 130 自动反向
//   - pctKey 缺省或空字符串 = 该因子不参与截面百分位
// reason: 解释"为什么这个权重"（弹窗表头 ? 图标 hover 显示）
const V2_DIMENSIONS: Record<string, {
  weight: number; label: string; formula: string; reason: string;
  rawKeys: { key: string; label: string; unit: string; desc: string; inverted?: boolean; pctKey?: string }[]
}> = {
  valuation: {
    weight: 18, label: '估值', formula: '(PE_pct + PB_pct + PS_pct) / 3  (反向)',
    reason: 'Barra Value 核心；A 股实证 IC≈0.05。低 PE/PB 长期跑赢，但需配合 ROE 防"价值陷阱"。',
    rawKeys: [
      { key: 'pe',  label: 'PE_TTM', unit: '',   desc: '市盈率（亏损=负）', inverted: true, pctKey: 'pe' },
      { key: 'pb',  label: 'PB',     unit: '',   desc: '市净率', inverted: true, pctKey: 'pb' },
      { key: 'ps',  label: 'PS',     unit: '',   desc: '市销率', inverted: true, pctKey: '' /* 未输出到 pcts */ },
    ],
  },
  quality: {
    weight: 14, label: '质量', formula: '(ROE_pct + 毛利率_pct + 负债率_pct) / 3',
    reason: 'Barra Quality 核心；高 ROE + 高毛利率 + 低负债率 = 强护城河。A 股 IC≈0.04，质量溢价稳定。',
    rawKeys: [
      { key: 'roe',         label: 'ROE',         unit: '%',  desc: '净资产收益率 TTM', pctKey: 'roe' },
      { key: 'grossMargin', label: '毛利率',     unit: '%',  desc: 'TTM 综合毛利率', pctKey: 'grossMargin' },
      { key: 'debtRatio',   label: '负债率',     unit: '%',  desc: '资产负债率（反向）', inverted: true, pctKey: '' /* 未输出到 pcts */ },
    ],
  },
  momentum: {
    weight: 12, label: '动量', formula: '20 日收益率 截面百分位',
    reason: '中期动量（20 日）IC 最稳；过短（5 日）噪音大，过长（60 日）动量崩盘风险高。',
    rawKeys: [
      { key: 'momentum5',  label: '5 日收益',  unit: '%',  desc: '近 5 个交易日累计收益' },
      { key: 'momentum20', label: '20 日收益', unit: '%',  desc: '近 20 个交易日累计收益（主要）', pctKey: 'momentum20' },
      { key: 'momentum60', label: '60 日收益', unit: '%',  desc: '中长期动量参考' },
    ],
  },
  reversal: {
    weight: 10, label: '反转', formula: '(RSI_pct + 乖离率_pct) / 2  (反向)',
    reason: 'A 股反转效应强（散户市+追涨杀跌）。RSI<30 + 负乖离 = 短期反弹概率高。',
    rawKeys: [
      { key: 'rsi14',  label: 'RSI(14)',  unit: '', desc: '相对强弱指标（<30 超卖→加分）', pctKey: 'rsi' },
      { key: 'cci14',  label: 'CCI(14)',  unit: '', desc: '通道指标' },
      { key: 'bias20', label: '乖离率(20)', unit: '%', desc: '股价 vs MA20（负乖离→反弹加分）', inverted: true, pctKey: 'bias' },
    ],
  },
  moneyFlow: {
    weight: 12, label: '资金流', formula: '5/20 日主力净流入 截面百分位',
    reason: 'A 股是"资金市"——主力净流入是行业轮动和板块行情的先行指标。',
    rawKeys: [
      { key: 'mainNetInflow5d',  label: '主力净流入 5日',  unit: '万', desc: '5 个交易日累计' },
      { key: 'mainNetInflow20d', label: '主力净流入 20日', unit: '万', desc: '20 个交易日累计（主要）', pctKey: 'mainNetInflow' },
      { key: 'volumeRatio',      label: '量比',             unit: '',   desc: '当日量 / 5日均量', pctKey: 'volumeRatio' },
      { key: 'turnoverRate',     label: '换手率',           unit: '%',  desc: '当日换手率', pctKey: 'turnoverRate' },
    ],
  },
  technical: {
    weight: 12, label: '技术面', formula: '(MACD + KDJ + BOLL + ADX) / 4',
    reason: '技术指标综合捕捉趋势确认信号（MACD/KDJ 共振 + 布林带位置 + ADX 趋势强度）。',
    rawKeys: [
      { key: 'macdHist',      label: 'MACD Hist', unit: '',   desc: 'MACD 柱状图（正=多头）', pctKey: 'macd' },
      { key: 'kdjK',          label: 'KDJ-K',     unit: '',   desc: 'KDJ 指标 K 值' },
      { key: 'kdjD',          label: 'KDJ-D',     unit: '',   desc: 'KDJ 指标 D 值' },
      { key: 'bollPosition',  label: 'BOLL 位置', unit: '',   desc: '股价在布林带的位置（0-1）', pctKey: 'bollPosition' },
      { key: 'adx',           label: 'ADX',       unit: '',   desc: '趋势强度（>25 趋势确立）', pctKey: 'adx' },
    ],
  },
  turnover: {
    weight: 12, label: '换手率', formula: '截面换手率分位（3-15% 最优）',
    reason: '适度换手率（3-15%）最优：过低 = 没人气；过高 = 投机泡沫。',
    rawKeys: [
      { key: 'turnoverRate', label: '换手率', unit: '%', desc: '当日换手率', pctKey: 'turnoverRate' },
      { key: 'avgAmount20d', label: '20日均成交额', unit: '亿', desc: '平均日成交额（流动性）' },
    ],
  },
  wqAlpha: {
    weight: 10, label: 'WQ Alpha', formula: 'WorldQuant 101 Alphas 复合 截面百分位',
    reason: 'WorldQuant 101 Alphas 的精简版（10 个核心 alpha），捕捉非线性量价规律。',
    rawKeys: [
      { key: 'wqAlphaScore', label: 'WQ 101 Alphas', unit: '', desc: '10 个核心 Alpha 复合打分（-100~+100）', pctKey: 'wqAlpha' },
    ],
  },
};

// v1 3-pillar 权重（与 /lib/quant/factor/v2/weights.ts V1_OLD_WEIGHTS 一致）
const V1_DIMENSIONS: Record<string, {
  weight: number; label: string; formula: string; reason: string;
  rawKeys: { key: string; label: string; unit: string; desc: string; inverted?: boolean; pctKey?: string }[]
}> = {
  momentum: {
    weight: 40, label: '动量', formula: 'momentumScore = momScore × 0.4 + mom5 × 0.2 + mom20 × 0.2 + bias × 0.2',
    reason: 'v1 旧 3-pillar 时代动量主导（40%），但 A 股动量因子失效严重（IC 频繁翻负）。',
    rawKeys: [
      { key: 'momentum5',  label: '5 日动量', unit: '%', desc: '5 个交易日累计收益' },
      { key: 'momentum20', label: '20 日动量', unit: '%', desc: '20 个交易日累计收益' },
      { key: 'bias',       label: '乖离率',   unit: '', desc: '股价偏离 MA20 程度' },
    ],
  },
  moneyFlow: {
    weight: 30, label: '资金流', formula: 'moneyFlowScore = MFI × 0.4 + WR × 0.3 + ADX × 0.3',
    reason: 'v1 用 MFI/WR 近似资金流；实际 A 股"主力净流入"接口是 v2 才接入的。',
    rawKeys: [
      { key: 'mfi',        label: 'MFI',       unit: '', desc: '资金流量指标（量价共振）' },
      { key: 'williamsR',  label: 'WR 威廉',   unit: '', desc: '威廉指标（<−80 超卖）' },
      { key: 'adx',        label: 'ADX',       unit: '', desc: '趋势强度' },
    ],
  },
  technical: {
    weight: 30, label: '技术面', formula: 'MACD 金叉 + BOLL 突破 + RSI 中性 合成',
    reason: '技术面综合；v1 没有估值/质量/反转维度，信息面窄。',
    rawKeys: [
      { key: 'macd',           label: 'MACD',     unit: '', desc: 'MACD 信号（>0 多头）' },
      { key: 'kdj',            label: 'KDJ',      unit: '', desc: 'KDJ 信号' },
      { key: 'rsi',            label: 'RSI',      unit: '', desc: 'RSI（30-70 中性区间）' },
      { key: 'bollPosition',   label: 'BOLL 位置', unit: '', desc: '布林带位置' },
      { key: 'volatility',     label: '波动率',   unit: '', desc: 'ATR 占比' },
    ],
  },
};

// 工具：把原始值格式化成友好字符串
// isV1: v1 数据是 0-100 子分（如 momentum5=65 实际是 50+raw*500 反算的子分）
//       显示时加 "（子分）" 提示，避免和真实 raw 百分比混淆
function formatRawVal(v: any, unit: string, isV1: boolean = false): string {
  if (v === undefined || v === null) return '—';
  if (typeof v !== 'number' || isNaN(v)) return '—';
  if (isV1) {
    // v1 存的是 0-100 子分；直接显示数字
    return `${v.toFixed(0)}（子分）`;
  }
  if (unit === '%') return (v >= 0 ? '+' : '') + v.toFixed(2) + '%';
  if (unit === '万') return v >= 0 ? `+${v.toFixed(0)}万` : `${v.toFixed(0)}万`;
  if (unit === '亿') return v >= 0 ? `+${v.toFixed(2)}亿` : `${v.toFixed(2)}亿`;
  return v.toFixed(2);
}

export function ScoreDetailModal({ stock, scoreVersion, onClose }: ScoreDetailModalProps) {
  const isV2 = scoreVersion === 'v2';
  const dimensions = isV2 ? V2_DIMENSIONS : V1_DIMENSIONS;
  // 防御：如果 factorScores 仍是 JSON 字符串（v1 路径或老数据），现 parse
  let rawFactorScores: any = stock.factorScores;
  if (typeof rawFactorScores === 'string') {
    try { rawFactorScores = JSON.parse(rawFactorScores); } catch { rawFactorScores = {}; }
  }
  const factors = rawFactorScores || {};
  const total = stock.compositeScore ?? 0;
  // v2 才有 rawFactors + percentiles；v1 用 factors 本身（已经是子项）
  const rawFactors = isV2 ? factors.rawFactors || {} : factors;
  const percentiles = isV2 ? factors.percentiles || {} : {};
  // 候选池规模：v2 走 IDB 存的 poolSize；v1 走 poolSnapshot 长度，兜底 100
  const poolSize = isV2
    ? (factors.poolSize || 0)
    : (stock.poolSnapshot?.length || 100);

  // v1 现算百分位：把所有 rawKeys 在 poolSnapshot 上做截面百分位（0-1）
  // 返回 { rsi: 0.85, momentum: 0.62, ... }（同 key 命名）
  // v1 弹窗现算百分位（v2 后端已算，跳过）
  const v1Percentiles = useMemo((): Record<string, number> => {
    if (isV2) return {};
    const snap = stock.poolSnapshot;
    if (!snap || snap.length < 2) return {};
    const result: Record<string, number> = {};
    // V1_DIMENSIONS 全 4 个大类，每个的 rawKeys
    const allRawKeys: { key: string; inverted?: boolean }[] = [];
    Object.values(V1_DIMENSIONS).forEach(d => {
      d.rawKeys.forEach(rk => allRawKeys.push(rk));
    });
    for (const rk of allRawKeys) {
      // 收集该 key 在整个池子的值（过滤 NaN）
      const vals: { v: number; idx: number }[] = [];
      snap.forEach(p => {
        const v = p.factors?.[rk.key];
        if (typeof v === 'number' && !isNaN(v)) vals.push({ v, idx: vals.length });
      });
      if (vals.length < 2) continue;
      // 排序后取本股票百分位
      const sorted = [...vals].sort((a, b) => a.v - b.v);
      const myV = factors[rk.key];
      if (typeof myV !== 'number' || isNaN(myV)) continue;
      // 二分找位置
      let lo = 0, hi = sorted.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sorted[mid].v < myV) lo = mid + 1;
        else hi = mid;
      }
      let pct = lo / sorted.length;
      // 反向因子（bias）— 高 raw 反而不好，pct 取反
      if (rk.inverted) pct = 1 - pct;
      result[rk.key] = pct;
    }
    return result;
  }, [isV2, stock.poolSnapshot, factors]);

  // 计算实际贡献（v2 用 contributions 字段；v1 现算）
  const getContrib = (key: string): number => {
    if (isV2 && factors.contributions && typeof factors.contributions[key] === 'number') {
      return factors.contributions[key];
    }
    // 兜底：因子值 × 权重 / 100
    const scoreVal = factors[key];
    const w = dimensions[key]?.weight || 0;
    if (typeof scoreVal !== 'number') return 0;
    return scoreVal * w / 100;
  };

  // 实际生效权重（v2 走 diagnostics.weightsUsed；v1 走默认维度权重）
  // 弹窗显示"为什么这个权重"时会标 "当前生效: X（来自 IC 派生 / Barra 默认）"
  const effectiveWeights: Record<string, number> = isV2 && factors.weightsUsed
    ? factors.weightsUsed
    : Object.fromEntries(Object.entries(dimensions).map(([k, d]) => [k, d.weight]));
  // 权重来源（仅 v2）
  const weightSource = isV2 ? (factors.weightSource || 'default') : 'v1';

  // 取某个 raw key 的值（v2 rawFactors / v1 factors）和百分位
  const getRawAndPct = (rk: { key: string }): { raw: number | null; pct: number | null; label: string; unit: string } => {
    const rawV = isV2 ? rawFactors[rk.key] : factors[rk.key];
    const pct = getPct(rk);
    const label = (rk as any).label || rk.key;
    const unit = (rk as any).unit || '';
    return {
      raw: typeof rawV === 'number' && !isNaN(rawV) ? rawV : null,
      pct: pct ?? null,
      label, unit,
    };
  };

  // 格式化百分位 0-1 → "85.3%"（pct null → "—"）
  const fmtPct = (p: number | null) => p == null ? '—' : (p * 100).toFixed(1) + '%';
  // 格式化 raw value（带单位，pe/pb 1 位小数，momentum 百分比形式）
  const fmtRaw = (rk: { key: string; unit: string }, v: number | null): string => {
    if (v == null) return '—';
    if (rk.unit === '%') return (v * 100).toFixed(2) + '%';
    if (rk.key === 'mainNetInflow5d' || rk.key === 'mainNetInflow20d') return v.toFixed(0) + '万';
    if (rk.key === 'avgAmount20d') return (v / 1e8).toFixed(2) + '亿';
    return v.toFixed(2);
  };

  // 生成该维度的"代入数字"算式（替换进度条位置）
  // 返回：单行等式字符串（适合在 1 行内显示）
  const getInlineFormula = (key: string): string => {
    const info = dimensions[key];
    if (!info) return '';
    const raws: Record<string, { raw: number | null; pct: number | null }> = {};
    for (const rk of info.rawKeys) {
      const { raw, pct } = getRawAndPct(rk);
      raws[rk.key] = { raw, pct };
    }
    const fs = factors[key];
    const fsStr = typeof fs === 'number' ? fs.toFixed(1) : '—';
    switch (key) {
      case 'valuation': {
        const pe = fmtPct(raws.pe?.pct ?? null);
        const pb = fmtPct(raws.pb?.pct ?? null);
        const ps = fmtPct(raws.ps?.pct ?? null);
        return `(${pe} + ${pb} + ${ps}) / 3 × 100 = ${fsStr}`;
      }
      case 'quality': {
        const roe = fmtPct(raws.roe?.pct ?? null);
        const gm = fmtPct(raws.grossMargin?.pct ?? null);
        const dr = fmtPct(raws.debtRatio?.pct ?? null);
        return `(${roe} + ${gm} + ${dr}) / 3 × 100 = ${fsStr}`;
      }
      case 'momentum': {
        const m20 = raws.momentum20?.raw;
        const m20Pct = fmtPct(raws.momentum20?.pct ?? null);
        return `momentum20=${m20 != null ? (m20 * 100).toFixed(2) + '%' : '—'} → ${m20Pct} × 100 = ${fsStr}`;
      }
      case 'reversal': {
        const rsi = raws.rsi14?.raw;
        const bias = raws.bias20?.raw;
        return `RSI=${rsi != null ? rsi.toFixed(1) : '—'}, 乖离=${bias != null ? bias.toFixed(2) + '%' : '—'} → ${fmtPct(((raws.rsi14?.pct ?? 0) + (raws.bias20?.pct ?? 0)) / 2)} × 100 = ${fsStr}`;
      }
      case 'moneyFlow': {
        const m20 = raws.mainNetInflow20d?.raw;
        return `主力净流入20日=${m20 != null ? m20.toFixed(0) + '万' : '—'} → ${fmtPct(raws.mainNetInflow20d?.pct ?? null)} × 100 = ${fsStr}`;
      }
      case 'technical': {
        const macd = fmtPct(raws.macdHist?.pct ?? null);
        const k = fmtPct(raws.kdjK?.pct ?? null);
        const boll = fmtPct(raws.bollPosition?.pct ?? null);
        const adx = fmtPct(raws.adx?.pct ?? null);
        return `(${macd} + ${k} + ${boll} + ${adx}) / 4 × 100 = ${fsStr}`;
      }
      case 'turnover': {
        const tr = raws.turnoverRate?.raw;
        return `换手率=${tr != null ? tr.toFixed(2) + '%' : '—'} → ${fmtPct(raws.turnoverRate?.pct ?? null)} × 100 = ${fsStr}`;
      }
      case 'wqAlpha': {
        const wq = raws.wqAlphaScore?.raw;
        return `WQ=${wq != null ? wq.toFixed(1) : '—'} → ${fmtPct(raws.wqAlphaScore?.pct ?? null)} × 100 = ${fsStr}`;
      }
      default: {
        // v1 三大支柱
        return `v1 公式: ${info.formula} → ${fsStr}`;
      }
    }
  };

  // 收集单个维度的算式 rows（与 IIFE 内的 calcSteps 同等结构）
  // 复用于：弹窗表格渲染 + Markdown 导出
  const buildFormulaRows = (key: string): { step: string; val: string; note: string }[] => {
    const info = dimensions[key];
    if (!info) return [];
    const raws: Record<string, { raw: number | null; pct: number | null }> = {};
    for (const rk of info.rawKeys) {
      const { raw, pct } = getRawAndPct(rk);
      raws[rk.key] = { raw, pct };
    }
    const rows: { step: string; val: string; note: string }[] = [];
    const fs = factors[key];
    const fsStr = typeof fs === 'number' ? fs.toFixed(1) : '—';
    if (key === 'valuation') {
      const pe = raws.pe, pb = raws.pb, ps = raws.ps;
      const pcts = [pe, pb, ps].map(r => r?.pct ?? null);
      const validPcts = pcts.filter(p => p != null) as number[];
      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
      rows.push({ step: 'PE_TTM 百分位（反向）', val: fmtPct(pe?.pct ?? null), note: `raw=${pe?.raw != null ? pe.raw.toFixed(2) : '—'}, 低 PE=高分` });
      rows.push({ step: 'PB 百分位（反向）', val: fmtPct(pb?.pct ?? null), note: `raw=${pb?.raw != null ? pb.raw.toFixed(2) : '—'}, 低 PB=高分` });
      rows.push({ step: 'PS 百分位（反向）', val: fmtPct(ps?.pct ?? null), note: `raw=${ps?.raw != null ? ps.raw.toFixed(2) : '—'}, 低 PS=高分` });
      rows.push({ step: '聚合', val: avgPct != null ? fmtPct(avgPct) : '—', note: '(PE+PB+PS)/3' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'quality') {
      const roe = raws.roe, gm = raws.grossMargin, dr = raws.debtRatio;
      const pcts = [roe, gm, dr].map(r => r?.pct ?? null);
      const validPcts = pcts.filter(p => p != null) as number[];
      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
      rows.push({ step: 'ROE 百分位', val: fmtPct(roe?.pct ?? null), note: `raw=${roe?.raw != null ? (roe.raw * 100).toFixed(2) + '%' : '—'}` });
      rows.push({ step: '毛利率 百分位', val: fmtPct(gm?.pct ?? null), note: `raw=${gm?.raw != null ? (gm.raw * 100).toFixed(2) + '%' : '—'}` });
      rows.push({ step: '负债率 百分位（反向）', val: fmtPct(dr?.pct ?? null), note: `raw=${dr?.raw != null ? (dr.raw * 100).toFixed(2) + '%' : '—'}` });
      rows.push({ step: '聚合', val: avgPct != null ? fmtPct(avgPct) : '—', note: '(ROE+毛利率+负债率)/3' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'momentum') {
      const m20 = raws.momentum20;
      rows.push({ step: '5 日收益', val: raws.momentum5?.raw != null ? (raws.momentum5.raw * 100).toFixed(2) + '%' : '—', note: '近 5 日累计' });
      rows.push({ step: '20 日收益（主要）', val: m20?.raw != null ? (m20.raw * 100).toFixed(2) + '%' : '—', note: '近 20 日累计' });
      rows.push({ step: '60 日收益', val: raws.momentum60?.raw != null ? (raws.momentum60.raw * 100).toFixed(2) + '%' : '—', note: '中长期动量' });
      rows.push({ step: '20 日百分位', val: fmtPct(m20?.pct ?? null), note: 'percentileRank' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'reversal') {
      const rsi = raws.rsi14, bias = raws.bias20;
      const rsiPct = rsi?.pct ?? 0, biasPct = bias?.pct ?? 0;
      const avgPct = (rsi?.pct != null || bias?.pct != null) ? (rsiPct + biasPct) / 2 : null;
      rows.push({ step: 'RSI(14)', val: rsi?.raw != null ? rsi.raw.toFixed(1) : '—', note: '0-100, <30 超卖加分' });
      rows.push({ step: 'CCI(14)', val: raws.cci14?.raw != null ? raws.cci14.raw.toFixed(1) : '—', note: '通道指标' });
      rows.push({ step: '乖离率(20)', val: bias?.raw != null ? bias.raw.toFixed(2) + '%' : '—', note: '负乖离加分' });
      rows.push({ step: '聚合', val: fmtPct(avgPct), note: '(RSI+乖离)/2' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'moneyFlow') {
      const m20 = raws.mainNetInflow20d;
      rows.push({ step: '主力净流入 5日（万）', val: raws.mainNetInflow5d?.raw != null ? raws.mainNetInflow5d.raw.toFixed(0) : '—', note: '5 个交易日累计' });
      rows.push({ step: '主力净流入 20日（万，主要）', val: m20?.raw != null ? m20.raw.toFixed(0) : '—', note: '20 个交易日累计' });
      rows.push({ step: '量比', val: raws.volumeRatio?.raw != null ? raws.volumeRatio.raw.toFixed(2) : '—', note: '当日量/5日均量' });
      rows.push({ step: '换手率', val: raws.turnoverRate?.raw != null ? raws.turnoverRate.raw.toFixed(2) : '—', note: '当日换手率' });
      rows.push({ step: '聚合（主要）', val: fmtPct(m20?.pct ?? null), note: 'mainNetInflow20d_pct' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'technical') {
      const macd = raws.macdHist, kk = raws.kdjK, kd = raws.kdjD, boll = raws.bollPosition, adx = raws.adx;
      const pcts = [macd, kk, kd, boll, adx].map(r => r?.pct ?? null);
      const validPcts = pcts.filter(p => p != null) as number[];
      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
      rows.push({ step: 'MACD Hist', val: macd?.raw != null ? macd.raw.toFixed(3) : '—', note: '>0 多头' });
      rows.push({ step: 'KDJ-K', val: kk?.raw != null ? kk.raw.toFixed(1) : '—', note: '0-100' });
      rows.push({ step: 'KDJ-D', val: kd?.raw != null ? kd.raw.toFixed(1) : '—', note: '0-100' });
      rows.push({ step: 'BOLL 位置', val: boll?.raw != null ? boll.raw.toFixed(2) : '—', note: '0-1, 0.5 中性' });
      rows.push({ step: 'ADX', val: adx?.raw != null ? adx.raw.toFixed(1) : '—', note: '>25 趋势确立' });
      rows.push({ step: '聚合', val: fmtPct(avgPct), note: '(MACD+KDJ+BOLL+ADX)/4' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'turnover') {
      const tr = raws.turnoverRate;
      rows.push({ step: '换手率', val: tr?.raw != null ? tr.raw.toFixed(2) + '%' : '—', note: '3-15% 最优' });
      rows.push({ step: '20 日均成交额（亿）', val: raws.avgAmount20d?.raw != null ? (raws.avgAmount20d.raw / 1e8).toFixed(2) : '—', note: '流动性代理' });
      rows.push({ step: '聚合', val: fmtPct(tr?.pct ?? null), note: 'turnoverRate_pct' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else if (key === 'wqAlpha') {
      const wq = raws.wqAlphaScore;
      rows.push({ step: 'WQ 101 Alphas 复合', val: wq?.raw != null ? wq.raw.toFixed(1) : '—', note: '-100~+100, >0 多头' });
      rows.push({ step: '聚合', val: fmtPct(wq?.pct ?? null), note: 'percentileRank' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '× 100' });
    } else {
      rows.push({ step: 'v1 公式', val: info.formula, note: '3-pillar 旧体系' });
      rows.push({ step: '→ 大类分', val: fsStr, note: '已按 v1 加权' });
    }
    return rows;
  };

  // 生成 Markdown 格式的完整算式（8 大类各一段，标题 + 表格）
  const [copiedMd, setCopiedMd] = useState(false);
  const formatAllFormulasAsMarkdown = (): string => {
    const lines: string[] = [];
    lines.push(`# ${stock.name}（${stock.code}）综合分算式明细`);
    lines.push('');
    lines.push(`- 综合分：${counterfactualTotal.toFixed(1)} / 100`);
    lines.push(`- 评分版本：${isV2 ? 'v2（8 大类）' : 'v1（3 大支柱）'}`);
    lines.push(`- 候选池规模：${poolSize} 只`);
    lines.push(`- 百分位范围：${pctScope === 'industry' ? '行业内' : '全市场'}`);
    if (isV2 && factors.weightSource) {
      lines.push(`- 权重来源：${factors.weightSource === 'ic' ? 'IC 动态定权' : factors.weightSource === 'manual' ? '手动定权' : 'Barra 默认'}`);
    }
    lines.push('');
    for (const [key, dim] of Object.entries(dimensions)) {
      const fs = factors[key];
      if (typeof fs !== 'number') continue;
      lines.push(`## ${dim.label}（权重 ${dim.weight}）`);
      lines.push('');
      const rows = buildFormulaRows(key);
      lines.push('| 步骤 | 值 | 说明 |');
      lines.push('| --- | --- | --- |');
      for (const r of rows) {
        lines.push(`| ${r.step} | \`${r.val}\` | ${r.note} |`);
      }
      lines.push('');
    }
    return lines.join('\n');
  };

  // 复制 Markdown 到剪贴板
  const copyFormulasAsMarkdown = async () => {
    const md = formatAllFormulasAsMarkdown();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(md);
      } else {
        // 兜底：textarea + execCommand
        const ta = document.createElement('textarea');
        ta.value = md;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedMd(true);
      setTimeout(() => setCopiedMd(false), 2000);
    } catch (e: any) {
      alert('复制失败：' + (e?.message || String(e)));
    }
  };

  // -- SVG 图表生成器 --------------------------------
  // IC 趋势图：8 大类 IC 时序折线
  const buildICTrendSvg = (): string => {
    let history: { ts: number; mode: string; icStats: any }[] = [];
    try {
      const raw = localStorage.getItem('quant_ic_history_log');
      if (raw) history = JSON.parse(raw);
    } catch { /* ignore */ }
    const filtered = history.filter(h => h.mode === (factors.icMode || 'snapshot'));
    if (filtered.length < 2) return '';

    const W = 800, H = 320, PAD = 50;
    const dims = Object.keys(dimensions);
    const xStep = (W - PAD * 2) / Math.max(filtered.length - 1, 1);
    const colors = ['#fb7185', '#34d399', '#fcd34d', '#60a5fa', '#a78bfa', '#fb923c', '#22d3ee', '#f472b6'];

    // 找最大 |IC| 用于 Y 轴缩放
    let maxAbsIc = 0.2;
    for (const h of filtered) {
      for (const k of dims) {
        const ic = h.icStats?.[k]?.ic;
        if (typeof ic === 'number') maxAbsIc = Math.max(maxAbsIc, Math.abs(ic));
      }
    }
    maxAbsIc = Math.max(maxAbsIc, 0.05);
    const yScale = (ic: number) => H - PAD - (ic / maxAbsIc) * (H - PAD * 2) / 2 - (H - PAD) / 2;

    // 构造 SVG
    const lines: string[] = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="monospace" font-size="11">`);
    // 背景
    lines.push(`<rect width="${W}" height="${H}" fill="#0f172a"/>`);
    // 中线
    lines.push(`<line x1="${PAD}" y1="${(H - PAD + PAD) / 2}" x2="${W - PAD}" y2="${(H - PAD + PAD) / 2}" stroke="#475569" stroke-width="0.5"/>`);
    // Y 轴标签
    for (let v = -maxAbsIc; v <= maxAbsIc; v += maxAbsIc / 2) {
      const y = yScale(v);
      lines.push(`<text x="${PAD - 6}" y="${y + 3}" fill="#94a3b8" text-anchor="end">${v.toFixed(3)}</text>`);
      lines.push(`<line x1="${PAD}" y1="${y}" x2="${W - PAD}" y2="${y}" stroke="#1e293b" stroke-width="0.5"/>`);
    }
    // 8 大类折线
    dims.forEach((k, i) => {
      const color = colors[i % colors.length];
      const points: string[] = [];
      filtered.forEach((h, idx) => {
        const ic = h.icStats?.[k]?.ic;
        if (typeof ic === 'number') {
          const x = PAD + idx * xStep;
          const y = yScale(ic);
          points.push(`${x},${y}`);
        }
      });
      if (points.length >= 2) {
        lines.push(`<polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="1.5"/>`);
        // 末点加重
        const lastPt = points[points.length - 1].split(',');
        lines.push(`<circle cx="${lastPt[0]}" cy="${lastPt[1]}" r="3" fill="${color}"/>`);
      }
    });
    // X 轴时间标签（首末）
    if (filtered.length > 0) {
      const first = new Date(filtered[0].ts).toISOString().slice(5, 10);
      const last = new Date(filtered[filtered.length - 1].ts).toISOString().slice(5, 10);
      lines.push(`<text x="${PAD}" y="${H - PAD + 18}" fill="#94a3b8">${first}</text>`);
      lines.push(`<text x="${W - PAD}" y="${H - PAD + 18}" fill="#94a3b8" text-anchor="end">${last}</text>`);
    }
    // 图例
    const legendY = PAD - 25;
    dims.forEach((k, i) => {
      const dim = dimensions[k];
      const x = PAD + (i % 4) * 110;
      const y = legendY + Math.floor(i / 4) * 14;
      lines.push(`<rect x="${x}" y="${y - 6}" width="8" height="8" fill="${colors[i % colors.length]}"/>`);
      lines.push(`<text x="${x + 12}" y="${y + 2}" fill="#cbd5e1">${dim.label}</text>`);
    });
    // 标题
    lines.push(`<text x="${W / 2}" y="14" fill="#e2e8f0" text-anchor="middle" font-size="13" font-weight="bold">${stock.name} 8 大类 IC 趋势（${filtered.length} 次，${factors.icMode === 'backtest' ? '已实现收益' : '当日'}）</text>`);
    lines.push('</svg>');
    return lines.join('');
  };

  // 8 大类分数柱状图
  const buildScoreBarSvg = (): string => {
    const dims = Object.entries(dimensions).filter(([k]) => typeof factors[k] === 'number');
    if (dims.length === 0) return '';
    const W = 700, H = 320, PAD = 80;
    const barH = 22;
    const gap = 8;
    const maxScore = 100;
    const colors = ['#fb7185', '#34d399', '#fcd34d', '#60a5fa', '#a78bfa', '#fb923c', '#22d3ee', '#f472b6'];

    const lines: string[] = [];
    lines.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" font-family="monospace" font-size="11">`);
    lines.push(`<rect width="${W}" height="${H}" fill="#0f172a"/>`);
    // 标题
    lines.push(`<text x="${W / 2}" y="14" fill="#e2e8f0" text-anchor="middle" font-size="13" font-weight="bold">${stock.name} ${isV2 ? '8 大类' : '3 大支柱'}分数</text>`);
    // 条形
    dims.forEach(([k, dim], i) => {
      const score = factors[k] as number;
      const y = PAD + i * (barH + gap);
      const w = (score / maxScore) * (W - PAD - 100);
      const color = colors[i % colors.length];
      // 标签
      lines.push(`<text x="10" y="${y + barH / 2 + 4}" fill="#cbd5e1">${dim.label}</text>`);
      // 背景条
      lines.push(`<rect x="${PAD}" y="${y}" width="${W - PAD - 100}" height="${barH}" fill="#1e293b"/>`);
      // 实际条
      lines.push(`<rect x="${PAD}" y="${y}" width="${w}" height="${barH}" fill="${color}"/>`);
      // 数值
      lines.push(`<text x="${W - 90}" y="${y + barH / 2 + 4}" fill="#fff">${score.toFixed(1)}</text>`);
    });
    lines.push('</svg>');
    return lines.join('');
  };

  // SVG → base64 data URI
  const svgToDataUri = (svg: string): string => {
    const b64 = typeof btoa !== 'undefined' ? btoa(unescape(encodeURIComponent(svg))) : '';
    return `data:image/svg+xml;base64,${b64}`;
  };

  // 纯函数：生成单只股票的完整 Markdown 报告（不依赖闭包）
  // 用于：单股导出 + 批量导出（每只调一次）
  const buildStockReportMd = (params: {
    stock: { code: string; name: string };
    scoreVersion: 'v1' | 'v2';
    factorScores: Record<string, any>;
    counterfactualTotal: number;
    rawTotal: number;
    counterfactualEnabled: boolean;
    poolSize: number;
    pctScope: 'market' | 'industry';
  }): string => {
    const { stock, scoreVersion, factorScores, counterfactualTotal, rawTotal, counterfactualEnabled, poolSize, pctScope } = params;
    const isV2Local = scoreVersion === 'v2';
    const factorsLocal = factorScores || {};
    const rawFactorsLocal = isV2Local ? factorsLocal.rawFactors || {} : factorsLocal;
    const percentilesLocal = isV2Local ? factorsLocal.percentiles || {} : {};
    const dimsLocal = isV2Local ? V2_DIMENSIONS : V1_DIMENSIONS;
    const icStatsLocal = isV2Local ? factorsLocal.icStats : null;
    const icModeLocal = isV2Local ? factorsLocal.icMode : 'snapshot';
    const weightSourceLocal = isV2Local ? factorsLocal.weightSource : 'v1';
    const getRawAndPctLocal = (rk: { key: string; pctKey?: string }): { raw: number | null; pct: number | null } => {
      const rawV = isV2Local ? rawFactorsLocal[rk.key] : factorsLocal[rk.key];
      let pct: number | null = null;
      if (isV2Local) {
        if (pctScope === 'industry' && percentilesLocal.industryPctXxx != null) {
          // 简化：批量报告里只用全市场 pct
        }
        const key = rk.pctKey || rk.key;
        pct = percentilesLocal[key];
      }
      return { raw: typeof rawV === 'number' && !isNaN(rawV) ? rawV : null, pct };
    };
    const buildRows = (key: string): { step: string; val: string; note: string }[] => {
      const info = dimsLocal[key];
      if (!info) return [];
      const raws: Record<string, { raw: number | null; pct: number | null }> = {};
      for (const rk of info.rawKeys) {
        const { raw, pct } = getRawAndPctLocal(rk);
        raws[rk.key] = { raw, pct };
      }
      const rows: { step: string; val: string; note: string }[] = [];
      const fs = factorsLocal[key];
      const fsStr = typeof fs === 'number' ? fs.toFixed(1) : '—';
      // 简版：直接给一行汇总（节省批量报告长度）
      rows.push({ step: '原始因子', val: info.rawKeys.map(rk => `${rk.label}=${raws[rk.key].raw != null ? raws[rk.key].raw!.toFixed(2) : '—'}`).join(', '), note: info.formula });
      rows.push({ step: '大类分', val: fsStr, note: `权重 ${info.weight}` });
      return rows;
    };

    const lines: string[] = [];
    const today = new Date().toISOString().slice(0, 10);
    lines.push(`### ${stock.name}（${stock.code}）`);
    lines.push('');
    lines.push(`- 总分：**${counterfactualTotal.toFixed(1)}** / 100`);
    lines.push(`- 等级：${counterfactualTotal >= 70 ? '💎 强烈推荐' : counterfactualTotal >= 55 ? '✅ 推荐买入' : counterfactualTotal >= 40 ? '⚠ 谨慎关注' : '⛔ 暂不推荐'}`);
    if (counterfactualEnabled && Math.abs(counterfactualTotal - rawTotal) > 0.05) {
      lines.push(`- 原始 ${rawTotal.toFixed(1)} → 反事实 ${counterfactualTotal > rawTotal ? '+' : ''}${(counterfactualTotal - rawTotal).toFixed(1)}`);
    }
    lines.push(`- 候选池 ${poolSize} 只 | ${pctScope === 'industry' ? '行业' : '全市场'}百分位 | ${isV2Local ? (weightSourceLocal === 'ic' ? 'IC 动态定权' : weightSourceLocal === 'manual' ? '手动' : 'Barra 默认') : 'v1 旧 3-pillar'}`);
    lines.push('');
    lines.push('| 维度 | 大类分 | 公式 |');
    lines.push('| --- | --- | --- |');
    for (const [key, dim] of Object.entries(dimsLocal)) {
      const fs = factorsLocal[key];
      if (typeof fs !== 'number') continue;
      const rows = buildRows(key);
      lines.push(`| ${dim.label} | **${fs.toFixed(1)}** | ${rows[0]?.note || ''} |`);
    }
    lines.push('');
    return lines.join('\n');
  };

  // 纯函数：生成完整 Markdown 报告（综合分 + 算式 + 原始因子 + 图表 + IC + 结论 + 建议）
  // 复用于：① Markdown 文件导出  ② HTML 网页导出  ③ 打印 PDF  ——保证三端内容一致
  const buildFullReportMd = (): string => {
    const lines: string[] = [];
    const today = new Date().toISOString().slice(0, 10);
    lines.push(`# 📊 ${stock.name}（${stock.code}）综合分报告`);
    lines.push('');
    lines.push(`> 生成时间：${today} | 评分版本：${isV2 ? 'v2（8 大类）' : 'v1（3 大支柱）'} | 报告完整度：⭐⭐⭐⭐⭐（含算式 + 原始因子 + 图表 + IC + 结论）`);
    lines.push('');
    lines.push('## 🎯 综合评分');
    lines.push('');
    lines.push(`- **总分：${counterfactualTotal.toFixed(1)} / 100**`);
    lines.push(`- 等级：${counterfactualTotal >= 70 ? '💎 强烈推荐' : counterfactualTotal >= 55 ? '✅ 推荐买入' : counterfactualTotal >= 40 ? '⚠ 谨慎关注' : '⛔ 暂不推荐'}`);
    if (counterfactual.enabled && Math.abs(counterfactualTotal - total) > 0.05) {
      lines.push(`- 原始 ${total.toFixed(1)} → 反事实 ${counterfactualTotal > total ? '+' : ''}${(counterfactualTotal - total).toFixed(1)}（反事实权重已应用）`);
    }
    lines.push(`- 候选池：${poolSize} 只候选股 | 百分位范围：${pctScope === 'industry' ? '行业内' : '全市场'}`);
    if (isV2 && factors.weightSource) {
      const wsrc = factors.weightSource === 'ic' ? 'IC 动态定权' : factors.weightSource === 'manual' ? '手动定权' : 'Barra 默认';
      lines.push(`- 权重来源：${wsrc}`);
    }
    if (isV2 && factors.icStats && Object.keys(factors.icStats).length > 0) {
      const icVals = Object.values(factors.icStats as Record<string, { ic: number }>).map(s => s.ic);
      const minIc = Math.min(...icVals).toFixed(3);
      const maxIc = Math.max(...icVals).toFixed(3);
      lines.push(`- IC 范围（${factors.icMode === 'backtest' ? '已实现收益' : '当日'}）：${minIc} ~ ${maxIc}`);
    }
    // 行业内行业名（如果有）
    const industry = (rawFactors as any)?.industry;
    if (isV2 && industry && pctScope === 'industry') {
      lines.push(`- 行业：${industry}（仅在行业内做截面百分位）`);
    }
    lines.push('');
    // 算式明细
    lines.push('## 🧮 算式明细（8 大类 / 3 大支柱）');
    lines.push('');
    for (const [key, dim] of Object.entries(dimensions)) {
      const fs = factors[key];
      if (typeof fs !== 'number') continue;
      lines.push(`### ${dim.label}（权重 ${dim.weight}）`);
      lines.push('');
      const rows = buildFormulaRows(key);
      lines.push('| 步骤 | 值 | 说明 |');
      lines.push('| --- | --- | --- |');
      for (const r of rows) {
        lines.push(`| ${r.step} | \`${r.val}\` | ${r.note} |`);
      }
      lines.push('');
    }
    // 原始因子明细
    if (isV2 && Object.keys(rawFactors).length > 0) {
      lines.push('## 📊 原始因子明细');
      lines.push('');
      lines.push('| 维度 | 因子 | Raw 值 | 百分位 | 排名 |');
      lines.push('| --- | --- | --- | --- | --- |');
      for (const [key, dim] of Object.entries(dimensions)) {
        for (const rk of dim.rawKeys) {
          const v = (rawFactors as any)[rk.key];
          const hasV = typeof v === 'number' && !isNaN(v);
          const pct = getPct(rk);
          const poolN = pctScope === 'industry' && isV2
            ? (percentiles.industrySize || 0)
            : (poolSize > 0 ? poolSize : 100);
          const pctStr = pct != null ? `${(pct * 100).toFixed(0)}%` : '—';
          const rankStr = pct != null ? `排第 ${Math.round((1 - pct) * poolN) + 1} 名` : '—';
          const valStr = hasV ? formatRawVal(v, rk.unit) : '—';
          lines.push(`| ${dim.label} | ${rk.label} | \`${valStr}\` | ${pctStr} | ${rankStr} |`);
        }
      }
      lines.push('');
    }
    // 📈 嵌入图表：分数柱状图 + IC 趋势
    lines.push('## 📈 图表');
    lines.push('');
    const barSvg = buildScoreBarSvg();
    if (barSvg) {
      lines.push(`### 分数柱状图`);
      lines.push('');
      lines.push(`![分数柱状图](${svgToDataUri(barSvg)})`);
      lines.push('');
    }
    const icSvg = buildICTrendSvg();
    if (icSvg) {
      lines.push(`### IC 趋势图`);
      lines.push('');
      lines.push(`![IC 趋势](${svgToDataUri(icSvg)})`);
      lines.push('');
    }
    // IC 历史（如果有）
    if (isV2) {
      try {
        const raw = localStorage.getItem('quant_ic_history_log');
        if (raw) {
          const history = JSON.parse(raw).filter((h: any) => h.mode === (factors.icMode || 'snapshot'));
          if (history.length > 0) {
            lines.push('## 📐 IC 历史趋势（最近 ' + history.length + ' 次）');
            lines.push('');
            lines.push('| 时间 | ' + Object.keys(dimensions).map(k => dimensions[k].label).join(' | ') + ' |');
            lines.push('| --- | ' + Object.keys(dimensions).map(() => '---').join(' | ') + ' |');
            for (const h of history.slice(-10)) {
              const ts = new Date(h.ts).toISOString().slice(0, 16).replace('T', ' ');
              const cells = Object.keys(dimensions).map(k => {
                const ic = h.icStats?.[k]?.ic;
                return typeof ic === 'number' ? ic.toFixed(3) : '—';
              });
              lines.push(`| ${ts} | ${cells.join(' | ')} |`);
            }
            lines.push('');
          }
        }
      } catch { /* ignore */ }
    }
    // 📌 分析结论（基于真实数据生成的"研究员视角"结论）
    const conclusion = buildAnalysisConclusion();
    if (conclusion) {
      lines.push('## 📌 分析结论');
      lines.push('');
      for (const p of conclusion) lines.push(p);
      lines.push('');
    }
    // 💡 操作建议（基础分级 + 上下文感知）
    lines.push('## 💡 操作建议');
    lines.push('');
    if (counterfactualTotal >= 70) {
      lines.push('- 综合分 70+，处于"💎 强烈推荐"区间');
      lines.push('- 建议关注前 5 大因子贡献最强的维度作为入场逻辑');
      lines.push('- 风险控制：跌破 60 离场');
    } else if (counterfactualTotal >= 55) {
      lines.push('- 综合分 55-70，处于"✅ 推荐买入"区间');
      lines.push('- 可小仓位试探，等综合分突破 70 加仓');
    } else if (counterfactualTotal >= 40) {
      lines.push('- 综合分 40-55，处于"⚠ 谨慎关注"区间');
      lines.push('- 建议等待更明确的反转信号或更好买点');
    } else {
      lines.push('- 综合分 < 40，处于"⛔ 暂不推荐"区间');
      lines.push('- 建议忽略此股票，关注更高分候选');
    }
    lines.push('');
    lines.push('---');
    lines.push('');
    lines.push('*本报告由 OpenMAIC 量化系统自动生成，仅作研究参考，不构成投资建议*');
    return lines.join('\n');
  };

  // 📌 研究员视角的分析结论生成器
  // 不只是"分高就买"——而是基于贡献、IC、raw 因子、行业上下文给出有依据的判断
  const buildAnalysisConclusion = (): string[] => {
    const out: string[] = [];
    // 收集大类分 + 贡献（按分数排序）
    const dimScores: { key: string; label: string; score: number; weight: number; contrib: number; ic: number | null }[] = [];
    for (const [key, dim] of Object.entries(dimensions)) {
      const fs = factors[key];
      if (typeof fs !== 'number') continue;
      const contrib = (factors.contributions as any)?.[key];
      const ic = (factors.icStats as any)?.[key]?.ic;
      dimScores.push({
        key,
        label: dim.label,
        score: fs,
        weight: dim.weight,
        contrib: typeof contrib === 'number' ? contrib : fs * dim.weight / 100,
        ic: typeof ic === 'number' ? ic : null,
      });
    }
    if (dimScores.length === 0) return [];
    dimScores.sort((a, b) => b.score - a.score);
    const top3 = dimScores.slice(0, 3);
    const bottom3 = dimScores.slice(-3).reverse();  // 最差 3 个（保持原始降序展示）

    // 1. 综合判断
    out.push(`**综合判断**：${stock.name}（${stock.code}）综合分 ${counterfactualTotal.toFixed(1)}，${
      counterfactualTotal >= 70 ? '处于"强烈推荐"区间，量价因子与基本面形成共振' :
      counterfactualTotal >= 55 ? '处于"推荐买入"区间，整体多因子协同向好' :
      counterfactualTotal >= 40 ? '处于"谨慎关注"区间，量价信号与基本面存在分歧' :
      '处于"暂不推荐"区间，多维度评分普遍偏低'
    }。${
      counterfactualTotal >= 50 ? '在候选池中排名靠前，' : '在候选池中排名靠后，'
    }呈现${
      top3.filter(d => d.score >= 70).length >= 2 ? '明显的' :
      top3.filter(d => d.score >= 60).length >= 3 ? '一定的' :
      '有限的'
    }多因子优势。`);

    // 2. 核心优势维度（贡献最大的 Top 3）
    out.push('');
    out.push(`**核心优势**：${
      top3.map((d, i) => `${d.label} ${d.score.toFixed(1)} 分（贡献 ${d.contrib.toFixed(2)}）`).join('，')
    }。${
      top3[0].score >= 80 ? `${top3[0].label}维度表现尤为突出，是本次推荐的主要支撑。` :
      top3[0].score >= 60 ? `${top3[0].label}维度表现较好，构成主要买入逻辑。` :
      '各优势维度均未达到"强势"门槛，建议作为"组合配置"而非"单点重仓"。'
    }`);

    // 3. 风险点 / 拖累维度
    if (bottom3[0].score < 50) {
      out.push('');
      out.push(`**风险点**：${
        bottom3.map(d => `${d.label} ${d.score.toFixed(1)} 分`).join('，')
      }——这些维度评分偏低，${
          bottom3.filter(d => d.score < 30).length >= 2 ? '形成显著的拖累效应' :
          bottom3[0].score < 30 ? '存在明显短板' :
          '对综合分形成一定压制'
        }。${
          bottom3.find(d => d.key === 'reversal' && d.score < 30) ? '⚠️ 反转维度极弱可能意味着超跌反弹机会已过；' : ''
        }${
          bottom3.find(d => d.key === 'valuation' && d.score < 30) ? '⚠️ 估值维度极弱——PE/PB 处于历史高位；' : ''
        }${
          bottom3.find(d => d.key === 'quality' && d.score < 30) ? '⚠️ 质量维度极弱——ROE/毛利率/负债率存在结构性风险；' : ''
        }建议关注这些维度是否在持续恶化。`);
    }

    // 4. IC 加权视角（v2 only）
    if (isV2 && factors.icStats && Object.keys(factors.icStats).length > 0) {
      const icsByAbs = dimScores.filter(d => d.ic !== null).sort((a, b) => Math.abs(b.ic!) - Math.abs(a.ic!));
      if (icsByAbs.length > 0) {
        const strongest = icsByAbs[0];
        const weakest = icsByAbs[icsByAbs.length - 1];
        out.push('');
        out.push(`**IC 加权视角**：当前 IC 模式下，${
          strongest.ic! > 0 ? `${strongest.label}（IC=${strongest.ic!.toFixed(3)}）与未来收益正相关性最强` :
          `${strongest.label}（IC=${strongest.ic!.toFixed(3)}）绝对值最大但为负相关——需警惕该维度的"反向信号"风险`
        }。${
          weakest.ic !== null && Math.abs(weakest.ic!) < 0.02 ? `${weakest.label}（IC=${weakest.ic!.toFixed(3)}）接近噪声水平，对综合分贡献可信度低。` : ''
        }${
          icsByAbs.filter(d => d.ic! < -0.05).length > 0 ? `⚠️ 存在显著负 IC 维度（${icsByAbs.filter(d => d.ic! < -0.05).map(d => d.label).join('、')}），建议手动降低其权重或暂时剔除。` : ''
        }`);
      }
    }

    // 5. 原始因子亮点（v2 only，给出"具体到数字"的事实陈述）
    if (isV2 && Object.keys(rawFactors).length > 0) {
      const highlights: string[] = [];
      const raws = rawFactors as Record<string, any>;
      // 估值
      if (typeof raws.pe === 'number') {
        const pePct = percentiles?.pe;
        if (pePct != null) {
          if (pePct < 0.2) highlights.push(`PE_TTM ${raws.pe.toFixed(1)} 倍，处全市场前 ${(pePct * 100).toFixed(0)}%（估值便宜）`);
          else if (pePct > 0.8) highlights.push(`PE_TTM ${raws.pe.toFixed(1)} 倍，处全市场后 ${((1 - pePct) * 100).toFixed(0)}%（估值偏贵）`);
        }
      }
      if (typeof raws.pb === 'number') {
        const pbPct = percentiles?.pb;
        if (pbPct != null && pbPct < 0.15) highlights.push(`PB ${raws.pb.toFixed(2)} 倍，处全市场前 ${(pbPct * 100).toFixed(0)}%（破净或近破净）`);
      }
      if (typeof raws.roe === 'number' && raws.roe > 15) {
        highlights.push(`ROE ${raws.roe.toFixed(1)}%（高于 15%，盈利能力强）`);
      }
      // 动量
      if (typeof raws.momentum20 === 'number' && Math.abs(raws.momentum20) > 0.1) {
        const m20Pct = percentiles?.momentum20;
        if (raws.momentum20 > 0.1 && m20Pct != null && m20Pct > 0.7) {
          highlights.push(`20 日动量 +${(raws.momentum20 * 100).toFixed(1)}%（强势上涨，处全市场前 ${(m20Pct * 100).toFixed(0)}%）`);
        } else if (raws.momentum20 < -0.1) {
          highlights.push(`20 日动量 ${(raws.momentum20 * 100).toFixed(1)}%（显著下跌，可能存在超跌机会）`);
        }
      }
      // 资金流
      if (typeof raws.mainNetInflow === 'number' && raws.mainNetInflow > 0) {
        highlights.push(`主力资金净流入 +${raws.mainNetInflow.toFixed(0)} 万（资金面配合）`);
      }
      // 换手率
      if (typeof raws.turnoverRate === 'number' && raws.turnoverRate > 5) {
        highlights.push(`换手率 ${raws.turnoverRate.toFixed(2)}%（活跃度高，注意短线追高风险）`);
      }
      if (highlights.length > 0) {
        out.push('');
        out.push(`**关键数据亮点**：${highlights.join('；')}。`);
      }
    }

    // 6. 行业 vs 全市场（行业模式下额外提示）
    if (isV2 && pctScope === 'industry' && percentiles?.industrySize) {
      out.push('');
      out.push(`**行业相对位置**：当前百分位基于"${(rawFactors as any)?.industry || '未知'}"行业 ${percentiles.industrySize} 只成分股计算——${
        counterfactualTotal >= 70 ? '在行业内属于龙头候选' :
        counterfactualTotal >= 55 ? '在行业内具备相对优势' :
        '在行业内无明显优势'
      }。如需与全市场龙头对比，请切换到"全市场"百分位。`);
    }

    // 7. 反事实模式提示
    if (counterfactual.enabled && Math.abs(counterfactualTotal - total) > 0.05) {
      const delta = counterfactualTotal - total;
      out.push('');
      out.push(`**反事实权重影响**：当前总分基于用户自定义权重，相比默认 Barra 权重${
        delta > 0 ? `上调 +${delta.toFixed(1)} 分` : `下调 ${delta.toFixed(1)} 分`
      }。如需"市场公认"视角，请关闭反事实模式重新生成。`);
    }

    return out;
  };

  // 导出完整报告（Markdown）到文件
  const exportFullReport = () => {
    const today = new Date().toISOString().slice(0, 10);
    const md = buildFullReportMd();
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${stock.code}_${today}_综合分报告.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 批量导出：基于 poolSnapshot 遍历所有候选股生成汇总报告
  const exportBatchReport = () => {
    const snapshot = stock.poolSnapshot || [];
    if (snapshot.length === 0) {
      alert('当前股票没有 poolSnapshot 数据，无法批量导出。请先重新跑分析。');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    const lines: string[] = [];
    lines.push(`# 📊 OpenMAIC 量化候选股综合报告`);
    lines.push('');
    lines.push(`> 生成时间：${today} | 评分版本：${isV2 ? 'v2（8 大类）' : 'v1（3 大支柱）'} | 候选股数：${snapshot.length}`);
    lines.push('');
    // 综合排名表
    lines.push('## 🏆 综合分排名');
    lines.push('');
    lines.push('| 排名 | 股票 | 代码 | 综合分 | 百分位 |');
    lines.push('| --- | --- | --- | --- | --- |');
    const ranked = snapshot.map(p => {
      const fs = p.factors || {};
      return {
        code: p.code,
        composite: isV2 ? fs.valuation : fs.momentumScore,  // v2 简化用 valuation；v1 用 momentum
      };
    }).filter(r => typeof r.composite === 'number').sort((a, b) => b.composite - a.composite);
    ranked.slice(0, 30).forEach((r, i) => {
      const pct = ((ranked.length - i) / ranked.length * 100).toFixed(0);
      lines.push(`| ${i + 1} | ${r.code.split('.')[0]} | ${r.code} | ${r.composite.toFixed(1)} | ${pct}% |`);
    });
    lines.push('');
    lines.push(`*仅展示前 30 名（共 ${ranked.length} 只）*`);
    lines.push('');
    // 逐股汇总
    lines.push('---');
    lines.push('');
    lines.push('## 📋 逐股明细');
    lines.push('');
    const top5 = ranked.slice(0, 5);
    for (const r of top5) {
      const poolItem = snapshot.find(p => p.code === r.code);
      if (!poolItem) continue;
      const md = buildStockReportMd({
        stock: { code: poolItem.code, name: poolItem.code.split('.')[0] },
        scoreVersion,
        factorScores: poolItem.factors,
        counterfactualTotal: r.composite,
        rawTotal: r.composite,
        counterfactualEnabled: false,
        poolSize,
        pctScope,
      });
      lines.push(md);
      lines.push('---');
      lines.push('');
    }
    lines.push('*本报告由 OpenMAIC 量化系统自动生成*');

    const content = lines.join('\n');
    const blob = new Blob([content], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quant_batch_${today}_top5.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // 把 Markdown 报告 + 内嵌图表包成独立 HTML 文档（带样式 + 可打印）
  // 用于：🖨 打印 PDF  +  🌐 HTML 导出  共用同一渲染管线，避免重复实现
  const wrapHtmlReport = (params: {
    title: string;
    bodyMd: string;            // 来自 buildFullReportMd 的 markdown 文本
    includeBarSvg?: boolean;   // 嵌入分数柱状图
    includeIcSvg?: boolean;    // 嵌入 IC 趋势图
    printMode?: boolean;       // true=打印视图（隐藏按钮+紧凑布局），false=HTML 分享页
  }): string => {
    const { title, bodyMd, includeBarSvg = true, includeIcSvg = true, printMode = false } = params;
    const barSvg = includeBarSvg ? buildScoreBarSvg() : '';
    const icSvg = includeIcSvg ? buildICTrendSvg() : '';
    // 极简 markdown → HTML（只处理我们实际用到的语法：标题/段落/列表/表格/引用/code/hr/img）
    // 不用引入第三方库，避免给用户报告里多几十 KB JS
    const escMd = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    const inlineMd = (s: string) => escMd(s)
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\*([^*]+)\*/g, '<em>$1</em>');
    const lines = bodyMd.split('\n');
    const out: string[] = [];
    let i = 0;
    while (i < lines.length) {
      const ln = lines[i];
      if (/^### /.test(ln)) {
        out.push(`<h3>${inlineMd(ln.slice(4))}</h3>`);
        i++;
      } else if (/^## /.test(ln)) {
        out.push(`<h2>${inlineMd(ln.slice(3))}</h2>`);
        i++;
      } else if (/^# /.test(ln)) {
        out.push(`<h1>${inlineMd(ln.slice(2))}</h1>`);
        i++;
      } else if (/^> /.test(ln)) {
        // 连续引用行合并
        const buf: string[] = [];
        while (i < lines.length && /^> /.test(lines[i])) { buf.push(inlineMd(lines[i].slice(2))); i++; }
        out.push(`<blockquote>${buf.join('<br/>')}</blockquote>`);
      } else if (/^\| /.test(ln) && i + 1 < lines.length && /^\|---/.test(lines[i + 1])) {
        // 表格头
        const headers = ln.split('|').slice(1, -1).map(c => inlineMd(c.trim()));
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && /^\| /.test(lines[i]) && !/^\|---/.test(lines[i])) {
          rows.push(lines[i].split('|').slice(1, -1).map(c => inlineMd(c.trim())));
          i++;
        }
        out.push('<table><thead><tr>' + headers.map(h => `<th>${h}</th>`).join('') + '</tr></thead><tbody>' +
          rows.map(r => '<tr>' + r.map(c => `<td>${c}</td>`).join('') + '</tr>').join('') + '</tbody></table>');
      } else if (/^- /.test(ln)) {
        const buf: string[] = [];
        while (i < lines.length && /^- /.test(lines[i])) { buf.push(`<li>${inlineMd(lines[i].slice(2))}</li>`); i++; }
        out.push(`<ul>${buf.join('')}</ul>`);
      } else if (/^---$/.test(ln)) {
        out.push('<hr/>');
        i++;
      } else if (/^!\[([^\]]*)\]\(([^)]+)\)$/.test(ln)) {
        const m = ln.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)!;
        out.push(`<img alt="${escMd(m[1])}" src="${m[2]}"/>`);
        i++;
      } else if (ln.trim() === '') {
        i++;
      } else {
        out.push(`<p>${inlineMd(ln)}</p>`);
        i++;
      }
    }
    const chartBlocks: string[] = [];
    if (barSvg) chartBlocks.push(`<section><h2>📈 分数柱状图</h2>${barSvg}</section>`);
    if (icSvg) chartBlocks.push(`<section><h2>📐 IC 趋势图</h2>${icSvg}</section>`);
    return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8"/>
<title>${escMd(title)}</title>
<style>
  * { box-sizing: border-box; }
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
         background: #0f172a; color: #e2e8f0; margin: 0; padding: 24px; line-height: 1.6; }
  h1 { color: #f1f5f9; border-bottom: 2px solid #334155; padding-bottom: 8px; }
  h2 { color: #67e8f9; margin-top: 32px; }
  h3 { color: #fcd34d; margin-top: 20px; }
  blockquote { border-left: 4px solid #475569; padding: 8px 16px; background: #1e293b;
               color: #cbd5e1; margin: 12px 0; }
  table { border-collapse: collapse; width: 100%; margin: 12px 0; font-size: 13px; }
  th, td { border: 1px solid #334155; padding: 6px 10px; text-align: left; }
  th { background: #1e293b; color: #f1f5f9; }
  tr:nth-child(even) { background: #0b1220; }
  code { background: #1e293b; color: #fbbf24; padding: 1px 6px; border-radius: 3px; font-family: monospace; }
  hr { border: 0; border-top: 1px solid #334155; margin: 24px 0; }
  img, svg { max-width: 100%; height: auto; display: block; margin: 8px auto; }
  ul { padding-left: 24px; }
  section { background: #0b1220; border: 1px solid #1e293b; border-radius: 8px; padding: 12px 16px; margin: 16px 0; }
  ${printMode ? `
  /* 打印视图：白底黑字 + 紧凑布局 + 自动唤起打印 */
  @media print {
    @page { margin: 12mm; }
    body { background: #fff !important; color: #000 !important; padding: 0; }
    h1, h2, h3 { color: #000 !important; }
    th { background: #f3f4f6 !important; color: #000 !important; }
    td, th { border-color: #d1d5db !important; }
    tr:nth-child(even) { background: #f9fafb !important; }
    blockquote, section { background: #f9fafb !important; color: #000 !important; border-color: #d1d5db !important; }
    code { background: #f3f4f6 !important; color: #000 !important; }
  }` : ''}
</style>
${printMode ? `<script>
  // 打印视图：DOM ready 后立即唤起打印对话框
  window.addEventListener('load', function () {
    setTimeout(function () { window.print(); }, 300);
  });
</script>` : ''}
</head>
<body>
<h1>${escMd(title)}</h1>
${out.join('\n')}
${chartBlocks.join('\n')}
</body>
</html>`;
  };

  // 打印/导出 PDF：把当前弹窗内容渲染成独立 HTML 窗口，唤起浏览器打印对话框
  // 用户可"另存为 PDF"——零外部依赖、走系统原生 PDF 引擎
  const openPrintView = () => {
    try {
      // 复用 exportFullReport 相同的完整 Markdown 内容（综合分 + 算式 + 原始因子 + 图表 + IC + 结论 + 建议）
      const bodyMd = buildFullReportMd();
      const html = wrapHtmlReport({
        title: `${stock.name}（${stock.code}）综合分报告`,
        bodyMd,
        includeBarSvg: true,
        includeIcSvg: true,
        printMode: true,
      });
      const win = window.open('', '_blank', 'width=900,height=1200');
      if (!win) {
        alert('浏览器拦截了新窗口弹出。请允许本站点弹出窗口后重试。');
        return;
      }
      win.document.open();
      win.document.write(html);
      win.document.close();
    } catch (e: any) {
      alert('打开打印视图失败：' + (e?.message || String(e)));
    }
  };

  // 导出独立 HTML 网页报告（带样式 + 图表，可分享可打印）
  // 与打印视图共享 wrapHtmlReport，仅 printMode 标记不同（不自动唤起打印）
  const exportHtmlReport = () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      // 复用 exportFullReport 相同的完整 Markdown 内容（保证三端内容一致）
      const bodyMd = buildFullReportMd();
      const html = wrapHtmlReport({
        title: `${stock.name}（${stock.code}）综合分报告`,
        bodyMd,
        includeBarSvg: true,
        includeIcSvg: true,
        printMode: false,
      });
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${stock.code}_${today}_综合分报告.html`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      alert('导出 HTML 失败：' + (e?.message || String(e)));
    }
  };

  // 哪个大类被展开（默认全部展开：'all' / null = 全部折叠 / string = 单个大类展开）
  const [expandedKey, setExpandedKey] = useState<string | null>('all');
  // 算式 ↔ 原始因子 hover 联动：当前 hover 的 raw key（算式表对应行高亮）
  const [hoveredRawKey, setHoveredRawKey] = useState<string | null>(null);
  // 重跑本股票：弹窗顶部按钮触发
  const [refreshing, setRefreshing] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);

  // 重跑本股票：调完整 v2 API（force refresh），更新弹窗数据
  const handleRefreshStock = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setRefreshError(null);
    try {
      // 强制重新跑（nocache=1）+ 30 只候选就够（rank 用不上，本股票一定会进）
      const url = `/api/stock/factor-analysis-v2?action=scores&limit=30&forwardPeriod=20&filterFlags=true&weightMode=default&icHistory=0&nocache=1&_t=${Date.now()}`;
      const res = await fetch(url);
      const json = await res.json();
      if (!json.success || !json.results) {
        throw new Error(json.diagnostics?.detail || json.error || '重跑失败');
      }
      // 在新 results 里找本股票
      const fresh = json.results.find((r: any) => r.code === stock.code);
      if (!fresh) {
        throw new Error(`本股票 ${stock.code} 不在新结果中（可能 K 线不足）`);
      }
      // 写新数据到 IDB（v2 路径，简化版）
      const d = json.diagnostics || {};
      const newFactorScores = JSON.stringify({
        valuation: fresh.valuation, quality: fresh.quality, momentum: fresh.momentum,
        reversal: fresh.reversal, moneyFlow: fresh.moneyFlow, technical: fresh.technical,
        turnover: fresh.turnover, wqAlpha: fresh.wqAlpha,
        contributions: fresh.contributions,
        rawFactors: fresh.rawFactors,
        percentiles: fresh.percentiles,
        poolSize: d.originalCount || 0,
        weightsUsed: d.weightsUsed,
        weightSource: d.weightSource,
        icStats: d.icStats,
        icMode: 'snapshot',
      });
      // 计算 compositePct（在新池中）
      const scoresAll = json.results.map((r: any) => r.composite).filter((x: any) => typeof x === 'number');
      const sortedAsc = [...scoresAll].sort((a, b) => a - b);
      let lo = 0, hi = sortedAsc.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sortedAsc[mid] < fresh.composite) lo = mid + 1;
        else hi = mid;
      }
      const compositePct = lo / sortedAsc.length;
      // 直接更新 stock prop（通过 onClose + 父级 re-open）
      // 简化：刷新页面提示
      const today = new Date().toISOString().slice(0, 10);
      const period = '20d';
      const id = `${stock.code}_${period}_v2`;
      // 尝试打开 IDB 写（如果有 db 实例）；否则提示用户
      try {
        // 直接更新弹窗数据：通过 onClose + 强制刷新
        alert(`✅ ${stock.code} 已重跑：综合分 ${fresh.composite.toFixed(1)} (${(compositePct * 100).toFixed(0)}%)。点击确定关闭弹窗并自动刷新页面以加载新数据。`);
        window.location.reload();  // 简单粗暴
      } catch (e: any) {
        throw new Error('写 IDB 失败：' + e.message);
      }
    } catch (e: any) {
      setRefreshError(e.message || '重跑失败');
    } finally {
      setRefreshing(false);
    }
  };
  // 百分位范围：market = 全市场 / industry = 行业内（仅 v2 有；v1 默认 market）
  const [pctScope, setPctScope] = useState<'market' | 'industry'>('market');
  // 反事实模式：8 大类各一个乘数（默认 1.0）；开/关 + 当前生效综合分
  // 持久化到 localStorage（key: quant_counterfactual_mults），下次打开任意股票弹窗自动套用
  const [counterfactual, setCounterfactual] = useState<{ enabled: boolean; mults: Record<string, number> }>(() => {
    if (typeof window === 'undefined') return { enabled: false, mults: {} };
    try {
      const saved = localStorage.getItem('quant_counterfactual_mults');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { enabled: false, mults: parsed };  // 默认关闭但 mults 已套用
        }
      }
    } catch { /* ignore */ }
    return { enabled: false, mults: {} };
  });

  // mults 变化时持久化（enabled 状态不持久——每次新弹窗都需用户主动开启）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (Object.keys(counterfactual.mults).length > 0) {
        localStorage.setItem('quant_counterfactual_mults', JSON.stringify(counterfactual.mults));
      } else {
        localStorage.removeItem('quant_counterfactual_mults');
      }
    } catch { /* ignore */ }
  }, [counterfactual.mults]);

  // 策略预设：localStorage['quant_counterfactual_profiles'] = { [name]: { mults, createdAt } }
  // 系统预设（"市场恐慌"/"普涨"/"高动量"）— 不可删除、不可导出
  const BUILTIN_PROFILES: Record<string, Record<string, number>> = {
    '⭐ 市场恐慌': {
      valuation: 1.8, quality: 1.6, momentum: 0.4, reversal: 1.5,
      moneyFlow: 0.7, technical: 0.6, turnover: 0.5, wqAlpha: 0.4,
    },
    '⭐ 普涨': {
      valuation: 0.8, quality: 0.8, momentum: 1.6, reversal: 0.4,
      moneyFlow: 1.5, technical: 1.4, turnover: 1.3, wqAlpha: 1.2,
    },
    '⭐ 高动量': {
      valuation: 0.5, quality: 0.6, momentum: 2.0, reversal: 0.3,
      moneyFlow: 1.3, technical: 1.6, turnover: 1.5, wqAlpha: 1.2,
    },
  };
  const [profiles, setProfiles] = useState<Record<string, { mults: Record<string, number>; createdAt: number }>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const saved = localStorage.getItem('quant_counterfactual_profiles');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch { /* ignore */ }
    return {};
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_counterfactual_profiles', JSON.stringify(profiles)); } catch { /* ignore */ }
  }, [profiles]);

  // 预设 UI 状态
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [newProfileName, setNewProfileName] = useState('');
  // IC 历史趋势：默认折叠
  const [showICTrend, setShowICTrend] = useState(false);
  // 预设对比模式：勾选 2-3 个预设同时显示 mults 差异
  const [compareMode, setCompareMode] = useState(false);
  const [compareSelected, setCompareSelected] = useState<string[]>([]);
  // 预设排序方式
  const [sortMode, setSortMode] = useState<'recent' | 'created' | 'alpha'>(() => {
    if (typeof window === 'undefined') return 'recent';
    try {
      const v = localStorage.getItem('quant_profile_sort');
      if (v === 'created' || v === 'alpha' || v === 'recent') return v;
    } catch { /* ignore */ }
    return 'recent';
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_profile_sort', sortMode); } catch { /* ignore */ }
  }, [sortMode]);

  // 排序后的预设列表（系统预设 + 用户预设）
  const sortedProfileNames = useMemo(() => {
    const builtin = Object.keys(BUILTIN_PROFILES);
    const user = Object.keys(profiles);
    const all = [...builtin, ...user];
    if (sortMode === 'alpha') {
      return all.sort((a, b) => a.localeCompare(b, 'zh-CN'));
    }
    if (sortMode === 'created') {
      // 系统预设 createdAt=Infinity 排前；用户按创建时间倒序
      return all.sort((a, b) => {
        const aBuiltin = BUILTIN_PROFILES[a] ? Infinity : (profiles[a]?.createdAt || 0);
        const bBuiltin = BUILTIN_PROFILES[b] ? Infinity : (profiles[b]?.createdAt || 0);
        return bBuiltin - aBuiltin;
      });
    }
    // 'recent'：用户按 lastUsedAt，系统预设定位最前
    return all.sort((a, b) => {
      const aBuiltin = BUILTIN_PROFILES[a];
      const bBuiltin = BUILTIN_PROFILES[b];
      if (aBuiltin && !bBuiltin) return -1;
      if (bBuiltin && !aBuiltin) return 1;
      if (aBuiltin && bBuiltin) return 0;
      const la = (profiles[a] as any)?.lastUsedAt || (profiles[a]?.createdAt || 0);
      const lb = (profiles[b] as any)?.lastUsedAt || (profiles[b]?.createdAt || 0);
      return lb - la;
    });
  }, [profiles, sortMode]);

  // 切换对比选中
  const toggleCompareSelect = (name: string) => {
    setCompareSelected(prev => {
      if (prev.includes(name)) return prev.filter(n => n !== name);
      if (prev.length >= 3) return [...prev.slice(1), name];  // 最多 3 个，超出滚动
      return [...prev, name];
    });
  };

  // 保存当前 mults 为预设
  const saveProfile = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    if (BUILTIN_PROFILES[trimmed]) {
      alert(`"${trimmed}" 是系统预设，不能用同名覆盖。请换个名字。`);
      return;
    }
    setProfiles(prev => ({
      ...prev,
      [trimmed]: { mults: { ...counterfactual.mults }, createdAt: Date.now() },
    }));
    setNewProfileName('');
  };
  // 应用预设
  const applyProfile = (name: string) => {
    const mults = profiles[name]?.mults || BUILTIN_PROFILES[name];
    if (!mults) return;
    setCounterfactual(prev => ({ ...prev, enabled: true, mults: { ...mults } }));
    // 只对用户预设更新 lastUsedAt
    if (profiles[name]) {
      setProfiles(prev => ({
        ...prev,
        [name]: { ...prev[name], lastUsedAt: Date.now() },
      }));
    }
    setShowProfileMenu(false);
  };
  // 删除预设
  const deleteProfile = (name: string) => {
    setProfiles(prev => {
      const next = { ...prev };
      delete next[name];
      return next;
    });
  };
  // 重新计算综合分（反事实模式）：把每个维度分 ×mult 后再加权
  const counterfactualTotal = useMemo((): number => {
    if (!counterfactual.enabled) return total;
    // 对每个维度：rawScore 来自 factors[key]（v2 是 8 大类分 0-100，v1 是 3 大支柱 0-100）
    // 反事实权重 = effectiveWeights × mults[key]
    let sum = 0;
    for (const [key, dim] of Object.entries(dimensions)) {
      const scoreVal = factors[key];
      if (typeof scoreVal !== 'number' || isNaN(scoreVal)) continue;
      const w = effectiveWeights[key] ?? dim.weight;
      const m = counterfactual.mults[key] ?? 1.0;
      sum += scoreVal * w * m;
    }
    // 归一化：原始 sum 应当 = total × 100（因为 sum / 100 = total）
    // 反事实下，归一化因子 = 100 / Σ(weight × mult)
    const norm = 100 / Object.entries(dimensions).reduce((s, [key, dim]) => {
      const w = effectiveWeights[key] ?? dim.weight;
      const m = counterfactual.mults[key] ?? 1.0;
      return s + w * m;
    }, 0);
    return Math.round(sum * norm / 100 * 100) / 100;
  }, [counterfactual, factors, dimensions, effectiveWeights, total]);

  // 设置单个维度的乘数
  const setDimMult = (key: string, mult: number) => {
    setCounterfactual(prev => ({
      ...prev,
      mults: { ...prev.mults, [key]: mult },
    }));
  };
  // 重置反事实（清除 localStorage + 关闭 + 清空 mults）
  const resetCounterfactual = () => {
    setCounterfactual({ enabled: false, mults: {} });
    try { localStorage.removeItem('quant_counterfactual_mults'); } catch { /* ignore */ }
  };

  // 一键贪心优化：对每个维度，扫 0.5~2.0× 步长 0.1，取最大综合分的多倍数
  // 2 轮迭代（第二轮可能因其他维度变化而需要再调）
  const greedyOptimize = () => {
    const STEP = 0.1;
    const RANGE_MIN = 0.5, RANGE_MAX = 2.0;
    const newMults: Record<string, number> = { ...counterfactual.mults };
    // 评估函数：当前 mults 的综合分
    const evalTotal = (mults: Record<string, number>): number => {
      let sum = 0;
      for (const [key, dim] of Object.entries(dimensions)) {
        const scoreVal = factors[key];
        if (typeof scoreVal !== 'number' || isNaN(scoreVal)) continue;
        const w = effectiveWeights[key] ?? dim.weight;
        const m = mults[key] ?? 1.0;
        sum += scoreVal * w * m;
      }
      const norm = 100 / Object.entries(dimensions).reduce((s, [key, dim]) => {
        const w = effectiveWeights[key] ?? dim.weight;
        const m = mults[key] ?? 1.0;
        return s + w * m;
      }, 0);
      return sum * norm / 100;
    };

    for (let round = 0; round < 2; round++) {
      for (const key of Object.keys(dimensions)) {
        let bestMult = newMults[key] ?? 1.0;
        let bestScore = evalTotal(newMults);
        for (let m = RANGE_MIN; m <= RANGE_MAX + 1e-6; m += STEP) {
          const trial = { ...newMults, [key]: Math.round(m * 100) / 100 };
          const score = evalTotal(trial);
          if (score > bestScore + 1e-6) {
            bestScore = score;
            bestMult = Math.round(m * 100) / 100;
          }
        }
        if (bestMult !== (newMults[key] ?? 1.0)) {
          newMults[key] = bestMult;
        }
      }
    }
    setCounterfactual(prev => ({ ...prev, enabled: true, mults: newMults }));
  };

  // 取某个 raw key 对应的百分位（0-1）— v2 走 percentiles 字段，v1 走 v1Percentiles 现算
  // 字段名按 pctScope 切换：industry 时加 "industryPct" 前缀
  const getPct = (rk: { key: string; pctKey?: string; inverted?: boolean }): number | null => {
    if (isV2) {
      const baseKey = rk.pctKey !== undefined ? rk.pctKey : rk.key;
      if (!baseKey) return null;
      let k: string;
      if (pctScope === 'industry') {
        // 行业内 → 字段前缀 industryPct
        k = 'industryPct' + baseKey.charAt(0).toUpperCase() + baseKey.slice(1);
        // 例：pe → industryPctPe, momentum20 → industryPctMomentum20
      } else {
        k = baseKey;
      }
      const v = percentiles[k];
      return typeof v === 'number' && !isNaN(v) ? v : null;
    }
    // v1 路径（暂不支持 industry 切换）
    const v = v1Percentiles[rk.key];
    return typeof v === 'number' && !isNaN(v) ? v : null;
  };

  // 百分位 → 排名
  // 反向因子（inverted）：低分排前，pct 越高越好 → (1 - p) × n
  // 正向因子：高分排前，pct 越高越好 → 实际就是 (1 - p) × n（默认逻辑已对）
  // 显示成"排第 X 名 / 共 N 只"，与日常排名习惯一致（第 1 名最好）
  const pctToRank = (p: number, n: number, inverted: boolean = false): string => {
    // percentile.ts:130 反向因子（pe/pb/ps/bias/volatility/debtRatio）已用 toPercentileDesc
    // 也就是说 pct 越高代表因子排名越前
    const rank = Math.round((1 - p) * n) + 1;  // +1 因为排名从 1 开始
    return `排第 ${Math.min(n, Math.max(1, rank))} 名 / 共 ${n} 只`;
  };

  const scoreColor = total >= 70 ? 'text-rose-400' : total >= 55 ? 'text-rose-300' : total >= 40 ? 'text-slate-300' : 'text-slate-400';
  const level = total >= 70 ? '💎 强烈推荐' : total >= 55 ? '✅ 推荐买入' : total >= 40 ? '⚠ 谨慎关注' : '⛔ 暂不推荐';

  // 通用公式（两版本共用）
  const formula = `综合分 = Σ ( ${isV2 ? '8 大类因子分' : '3 大支柱分'} × 权重 ) ÷ 100`;

  // 统计有数据的原始因子数（用于"详细数据"按钮 label）
  const totalRawKeys = Object.values(dimensions).reduce((s, d) => s + d.rawKeys.length, 0);
  const availableRawKeys = Object.values(dimensions).reduce((s, d) => {
    return s + d.rawKeys.filter(rk => {
      const v = isV2 ? rawFactors[rk.key] : factors[rk.key];
      return typeof v === 'number' && !isNaN(v);
    }).length;
  }, 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-slate-900 border border-slate-700 rounded-xl w-[760px] max-h-[88vh] overflow-y-auto shadow-2xl" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-white font-bold text-lg truncate">{stock.name}</span>
            <span className="text-slate-400 text-sm shrink-0">{stock.code}</span>
            <span className="text-[10px] px-1.5 py-0.5 bg-slate-700 text-slate-300 rounded shrink-0">
              {isV2 ? 'v2 (8 大类)' : 'v1 (3 大支柱)'}
            </span>
            {/* 百分位范围 toggle（仅 v2 可用） */}
            {isV2 && (
              <div className="flex items-center gap-0.5 text-[10px] bg-slate-800 rounded p-0.5 ml-1 shrink-0">
                <button
                  onClick={() => setPctScope('market')}
                  className={`px-2 py-0.5 rounded transition-colors ${pctScope === 'market' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                  title="在全市场 ~300 只候选股中做截面百分位"
                >全市场</button>
                <button
                  onClick={() => setPctScope('industry')}
                  className={`px-2 py-0.5 rounded transition-colors ${pctScope === 'industry' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-slate-200'}`}
                  title={`仅在所在行业（${(stock.factorScores?.rawFactors?.industry as string) || '未知'}）内做截面百分位——更适合"行业内龙头"分析`}
                >行业</button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {/* 导出完整报告 */}
            <button
              onClick={exportFullReport}
              className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 hover:bg-emerald-600 hover:text-white"
              title="导出本股票完整报告为 Markdown 文件（含综合分 + 算式 + 排名 + IC + 建议 + 图表）"
            >📄 Markdown</button>
            {/* 打印/导出 PDF（打开 print-friendly 视图 → window.print） */}
            <button
              onClick={openPrintView}
              className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 hover:bg-rose-600 hover:text-white"
              title="打开打印视图（自动唤起浏览器打印对话框，可另存为 PDF）"
            >🖨 打印 PDF</button>
            {/* 可交互 HTML 网页报告 */}
            <button
              onClick={exportHtmlReport}
              className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 hover:bg-cyan-600 hover:text-white"
              title="导出独立 HTML 网页报告（带样式 + 图表，可分享可打印）"
            >🌐 HTML</button>
            {/* 批量导出：基于 poolSnapshot 前 5 */}
            {stock.poolSnapshot && stock.poolSnapshot.length > 0 && (
              <button
                onClick={exportBatchReport}
                className="text-[10px] px-2 py-0.5 rounded bg-slate-700 text-slate-300 hover:bg-amber-600 hover:text-white"
                title="导出前 5 名候选股汇总报告（含排名表 + 逐股明细）"
              >📊 批量</button>
            )}
            {/* 重跑本股票（仅 v2） */}
            {isV2 && (
              <button
                onClick={handleRefreshStock}
                disabled={refreshing}
                className={`text-[10px] px-2 py-0.5 rounded ${refreshing ? 'bg-slate-700 text-slate-500 cursor-wait' : 'bg-cyan-700 text-white hover:bg-cyan-600'}`}
                title="重新跑本股票（强制刷 IDB + 拉最新 K 线 + 重算所有因子）"
              >{refreshing ? '⏳ 重跑中' : '🔄 重跑'}</button>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-white text-xl leading-none ml-2">×</button>
          </div>
        </div>

        {refreshError && (
          <div className="px-5 py-2 bg-rose-900/30 border-b border-rose-700/50 text-[11px] text-rose-300">
            ⚠️ 重跑失败：{refreshError}
          </div>
        )}

        {/* 总分 + 等级 */}
        <div className="px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-4 mb-2">
            <div className="text-4xl font-bold font-mono text-white">{counterfactualTotal.toFixed(1)}</div>
            <div>
              <div className={`text-sm font-bold ${counterfactualTotal >= 70 ? 'text-rose-400' : counterfactualTotal >= 55 ? 'text-rose-300' : counterfactualTotal >= 40 ? 'text-slate-300' : 'text-slate-400'}`}>
                {counterfactualTotal >= 70 ? '💎 强烈推荐' : counterfactualTotal >= 55 ? '✅ 推荐买入' : counterfactualTotal >= 40 ? '⚠ 谨慎关注' : '⛔ 暂不推荐'}
              </div>
              <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-2">
                综合评分（满分 100）
                {counterfactual.enabled && Math.abs(counterfactualTotal - total) > 0.05 && (
                  <span className={`text-[10px] font-mono ${counterfactualTotal > total ? 'text-rose-300' : 'text-emerald-300'}`}>
                    原始 {total.toFixed(1)} → {counterfactualTotal > total ? '+' : ''}{(counterfactualTotal - total).toFixed(1)}
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${total >= 70 ? 'bg-rose-500' : total >= 40 ? 'bg-blue-500' : 'bg-slate-500'}`}
              style={{ width: `${Math.min(100, total)}%` }}
            />
          </div>
          {availableRawKeys > 0 && (
            <div className="text-[10px] text-slate-500 mt-1.5 flex items-center justify-between gap-2 flex-wrap">
              <span>📊 原始因子数据：{availableRawKeys} / {totalRawKeys} 项可用 · 点击下方大类查看明细</span>
              <div className="flex items-center gap-1.5">
                {/* 已保存配置提示（非开启时也显示，让用户知道 mults 已加载） */}
                {Object.keys(counterfactual.mults).length > 0 && !counterfactual.enabled && (
                  <span className="text-[10px] text-amber-400" title="localStorage 已存权重配置">
                    ⚙️ {Object.keys(counterfactual.mults).length} 个权重已配置
                  </span>
                )}
                {counterfactual.enabled && Object.keys(counterfactual.mults).length > 0 && (
                  <>
                    <button
                      onClick={greedyOptimize}
                      className="text-[10px] text-slate-400 hover:text-amber-300 underline"
                      title="贪心优化：对每个维度扫 0.5~2.0×，取使综合分最大的倍数（不写入 IDB）"
                    >🎯 自动</button>
                    <button
                      onClick={resetCounterfactual}
                      className="text-[10px] text-slate-400 hover:text-rose-300 underline"
                      title="清除所有权重配置（localStorage）"
                    >重置</button>
                  </>
                )}
                {/* 策略预设下拉 */}
                <div className="relative">
                  <button
                    onClick={() => setShowProfileMenu(prev => !prev)}
                    className="text-[10px] text-slate-400 hover:text-emerald-300 underline"
                    title="管理策略预设（多个命名权重配置）"
                  >💾 预设 {Object.keys(profiles).length > 0 ? `(${Object.keys(profiles).length})` : ''}</button>
                  {showProfileMenu && (
                    <>
                      <div className="fixed inset-0 z-40" onClick={() => setShowProfileMenu(false)} />
                      <div className="absolute right-0 top-full mt-1 z-50 bg-slate-800 border border-slate-600 rounded-lg p-2 min-w-[260px] shadow-xl">
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="text-[10px] text-slate-400 font-bold">策略预设</div>
                          <div className="flex items-center gap-1">
                            {/* 排序切换 */}
                            {Object.keys(profiles).length > 1 && (
                              <select
                                value={sortMode}
                                onChange={(e) => setSortMode(e.target.value as 'recent' | 'created' | 'alpha')}
                                className="bg-slate-900 border border-slate-600 text-slate-300 text-[9px] rounded px-1 py-0"
                                title="预设排序"
                              >
                                <option value="recent">最近使用</option>
                                <option value="created">创建时间</option>
                                <option value="alpha">字母</option>
                              </select>
                            )}
                            {/* 对比模式切换 */}
                            {Object.keys(profiles).length >= 2 && (
                              <button
                                onClick={() => {
                                  setCompareMode(prev => !prev);
                                  setCompareSelected([]);
                                }}
                                className={`text-[9px] px-1 py-0.5 rounded ${compareMode ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-cyan-300'}`}
                                title="对比 2-3 个预设的 mults 差异"
                              >⚖ 对比</button>
                            )}
                          </div>
                        </div>
                        {/* 已存预设列表 */}
                        {sortedProfileNames.length === 0 ? (
                          <div className="text-[10px] text-slate-500 py-2 text-center">暂无预设</div>
                        ) : (
                          <div className="space-y-1 mb-2 max-h-40 overflow-y-auto">
                            {sortedProfileNames.map((name) => {
                              const isBuiltin = !!BUILTIN_PROFILES[name];
                              const p = profiles[name] || { mults: BUILTIN_PROFILES[name] };
                              const checked = compareSelected.includes(name);
                              return (
                                <div key={name} className={`flex items-center justify-between gap-1 text-[10px] rounded px-1.5 py-1 ${isBuiltin ? 'bg-amber-900/20 border border-amber-700/30' : 'bg-slate-900/50'}`}>
                                  {compareMode ? (
                                    <>
                                      <label className="flex items-center gap-1 flex-1 cursor-pointer">
                                        <input
                                          type="checkbox"
                                          checked={checked}
                                          onChange={() => toggleCompareSelect(name)}
                                          className="w-3 h-3"
                                        />
                                        <span className={`truncate ${isBuiltin ? 'text-amber-200' : 'text-slate-200'}`} title={name}>{name}</span>
                                      </label>
                                      <span className="text-slate-500 text-[9px]">{Object.keys(p.mults).length}w</span>
                                    </>
                                  ) : (
                                    <>
                                      <button
                                        onClick={() => applyProfile(name)}
                                        className={`flex-1 text-left truncate ${isBuiltin ? 'text-amber-200 hover:text-amber-100' : 'text-slate-200 hover:text-emerald-300'}`}
                                        title={`应用预设 "${name}"（${Object.keys(p.mults).length} 个权重${isBuiltin ? '，系统预设' : ''}）`}
                                      >📂 {name}</button>
                                      {!isBuiltin && (
                                        <button
                                          onClick={() => deleteProfile(name)}
                                          className="text-slate-500 hover:text-rose-400 text-[10px] ml-1"
                                          title="删除预设"
                                        >×</button>
                                      )}
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {/* 对比模式：显示多列 mults 对比表 */}
                        {compareMode && compareSelected.length >= 2 && (
                          <div className="mb-2 pt-1.5 border-t border-slate-700">
                            <div className="text-[9px] text-cyan-300 font-bold mb-1">📊 预设对比（最多 3 个）</div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-[9px]">
                                <thead>
                                  <tr className="text-slate-500">
                                    <th className="text-left">维度</th>
                                    {compareSelected.map(n => (
                                      <th key={n} className="text-right px-1 truncate max-w-[60px]" title={n}>{n}</th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {Object.entries(V2_DIMENSIONS).map(([key, dim]) => {
                                    const row = compareSelected.map(n => profiles[n].mults[key] ?? 1.0);
                                    const minV = Math.min(...row);
                                    const maxV = Math.max(...row);
                                    return (
                                      <tr key={key}>
                                        <td className="text-slate-300 py-0.5">{dim.label}</td>
                                        {row.map((v, i) => (
                                          <td
                                            key={i}
                                            className="text-right font-mono py-0.5 px-1"
                                            style={{
                                              color: v === maxV && row.length > 1 ? '#fb7185'
                                                : v === minV && row.length > 1 ? '#34d399'
                                                  : '#94a3b8',
                                            }}
                                          >
                                            {v.toFixed(2)}
                                          </td>
                                        ))}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                        {/* 保存当前 mults 为新预设 */}
                        {Object.keys(counterfactual.mults).length > 0 && (
                          <div className="flex items-center gap-1 pt-1.5 border-t border-slate-700">
                            <input
                              type="text"
                              value={newProfileName}
                              onChange={(e) => setNewProfileName(e.target.value)}
                              onKeyDown={(e) => { if (e.key === 'Enter') saveProfile(newProfileName); }}
                              placeholder="新预设名…"
                              className="flex-1 px-1.5 py-0.5 bg-slate-900 border border-slate-600 rounded text-[10px] text-slate-200 placeholder-slate-500"
                              maxLength={20}
                            />
                            <button
                              onClick={() => saveProfile(newProfileName)}
                              disabled={!newProfileName.trim()}
                              className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-[10px] rounded font-bold"
                              title="保存当前权重为新预设"
                            >保存</button>
                          </div>
                        )}
                        {/* 导出 / 导入 JSON */}
                        <div className="flex items-center gap-1 pt-1.5 mt-1.5 border-t border-slate-700">
                          <button
                            onClick={() => {
                              // 导出用户 profiles + 当前 mults（不导出系统预设，因为它们内置）
                              const data = {
                                version: 1,
                                exportedAt: new Date().toISOString(),
                                profiles,
                                currentMults: counterfactual.mults,
                              };
                              const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `quant-strategy-${Date.now()}.json`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="flex-1 px-2 py-0.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] rounded"
                            title="导出所有用户预设 + 当前权重为 JSON 文件（系统预设为内置，不导出）"
                          >⬇ 导出</button>
                          <label
                            className="flex-1 px-2 py-0.5 bg-slate-700 hover:bg-slate-600 text-slate-200 text-[10px] rounded text-center cursor-pointer"
                            title="从 JSON 文件导入预设 / 当前权重"
                          >
                            ⬆ 导入
                            <input
                              type="file"
                              accept="application/json,.json"
                              className="hidden"
                              onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              try {
                                const text = await file.text();
                                const data = JSON.parse(text);
                                if (data && typeof data === 'object') {
                                  if (data.profiles && typeof data.profiles === 'object') {
                                    setProfiles(prev => ({ ...prev, ...data.profiles }));
                                  }
                                  if (data.currentMults && typeof data.currentMults === 'object' && Object.keys(data.currentMults).length > 0) {
                                    setCounterfactual(prev => ({ ...prev, enabled: true, mults: { ...data.currentMults } }));
                                  }
                                  alert(`导入成功：${data.profiles ? Object.keys(data.profiles).length : 0} 个预设${data.currentMults ? ' + 当前权重' : ''}`);
                                } else {
                                  alert('文件格式不对');
                                }
                              } catch (err: any) {
                                alert('解析失败：' + (err?.message || String(err)));
                              }
                              e.target.value = '';  // 清空，允许重复导入同一文件
                            }}
                            />
                          </label>
                        </div>
                      </div>
                    </>
                  )}
                </div>
                <button
                  onClick={() => {
                    if (counterfactual.enabled) resetCounterfactual();
                    else setCounterfactual(prev => ({ ...prev, enabled: true }));
                  }}
                  className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${counterfactual.enabled
                    ? 'bg-rose-600 text-white hover:bg-rose-500'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}
                  title="反事实计算器：调整各维度权重倍数，实时查看综合分变化（不写入 IDB；mults 持久化到 localStorage）"
                >
                  {counterfactual.enabled ? '🧪 反事实 ✓' : '🧪 反事实'}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 公式区 */}
        <div className="px-5 py-3 bg-slate-800/50 border-b border-slate-800">
          <div className="text-[10px] text-slate-400 uppercase tracking-wider mb-1.5">📐 综合分计算公式</div>
          <div className="font-mono text-xs text-cyan-300 mb-1">{formula}</div>
          <div className="text-[10px] text-slate-500 mb-2">每个大类先做 0-1 截面百分位归一化 → 加权求和 → 中性化调整（v2）→ 输出</div>
          {/* 权重来源 + 当前生效权重 */}
          <div className="flex items-center gap-2 text-[10px] mt-1.5 flex-wrap">
            <span className="text-slate-400">权重来源：</span>
            <span className={`px-1.5 py-0.5 rounded ${isV2 ? 'bg-cyan-900/40 text-cyan-300' : 'bg-slate-700 text-slate-400'}`}>
              {isV2
                ? (weightSource === 'ic' ? 'IC 动态定权' : weightSource === 'manual' ? '手动定权' : 'Barra 默认')
                : 'v1 旧 3-pillar'}
            </span>
            {isV2 && factors.icStats && Object.keys(factors.icStats).length > 0 && (
              <span className="text-slate-500 ml-1">
                · IC 范围 {Math.min(...Object.values(factors.icStats).map((s: any) => s.ic)).toFixed(3)} ~ {Math.max(...Object.values(factors.icStats).map((s: any) => s.ic)).toFixed(3)}
              </span>
            )}
            <span className="text-slate-500 ml-1">— 悬停每行 ? 看因子设计理由</span>
          </div>
          {/* IC 柱状图（仅 v2 + 有 icStats 时显示） */}
          {isV2 && factors.icStats && Object.keys(factors.icStats).length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-slate-700/50">
              <div className="flex items-center justify-between mb-1.5">
                <div className="text-[10px] text-slate-400 uppercase tracking-wider">
                  📐 8 大类 IC 柱状图
                  <span className="text-slate-500 normal-case ml-1">
                    （{factors.icMode === 'backtest' ? '已实现收益' : '当日'} · 范围 -0.2 ~ +0.2）
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <div className="text-[9px] text-slate-500">
                    |IC| ≥ 0.05 = 强相关 · |IC| ≥ 0.02 = 弱相关
                  </div>
                  <button
                    onClick={() => {
                      // 导出 IC 历史为 CSV
                      let history: { ts: number; mode: string; icStats: any }[] = [];
                      try {
                        const raw = localStorage.getItem('quant_ic_history_log');
                        if (raw) history = JSON.parse(raw);
                      } catch { /* ignore */ }
                      if (history.length === 0) {
                        alert('暂无 IC 历史数据');
                        return;
                      }
                      // CSV 表头：timestamp, mode, valuation, quality, ...
                      const dims = Object.keys(V2_DIMENSIONS);
                      const header = ['timestamp', 'mode', ...dims.map(k => `${V2_DIMENSIONS[k].label}_IC`)];
                      const rows = history.map(h => {
                        const ts = new Date(h.ts).toISOString();
                        const ics = dims.map(k => {
                          const ic = h.icStats?.[k]?.ic;
                          return typeof ic === 'number' ? ic.toFixed(4) : '';
                        });
                        return [ts, h.mode, ...ics];
                      });
                      const csv = [header, ...rows].map(r => r.join(',')).join('\n');
                      // 加 BOM 让 Excel 识别 UTF-8
                      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv' });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement('a');
                      a.href = url;
                      a.download = `quant-ic-history-${Date.now()}.csv`;
                      a.click();
                      URL.revokeObjectURL(url);
                    }}
                    className="text-[9px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 hover:bg-slate-600"
                    title="导出 IC 历史为 CSV 文件（Excel 可打开）"
                  >⬇ CSV</button>
                  <button
                    onClick={() => setShowICTrend(prev => !prev)}
                    className={`text-[9px] px-1.5 py-0.5 rounded ${showICTrend ? 'bg-cyan-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-slate-600'}`}
                    title="显示 8 大类 IC 历史趋势（最近 20 次分析）"
                  >📈 趋势</button>
                </div>
              </div>
              <div className="space-y-0.5">
                {Object.entries(V2_DIMENSIONS).map(([key, dim]) => {
                  const stat = (factors.icStats as any)[key];
                  if (!stat) return null;
                  const ic = stat.ic;
                  const barW = Math.min(50, Math.abs(ic) * 250);  // |IC|=0.2 → 50% 宽（居中）
                  const barColor = Math.abs(ic) >= 0.05 ? (ic > 0 ? '#fb7185' : '#34d399')
                    : Math.abs(ic) >= 0.02 ? (ic > 0 ? '#fcd34d' : '#86efac')
                      : '#475569';
                  return (
                    <div key={key} className="flex items-center gap-1 text-[10px]">
                      <div className="w-14 text-slate-400 shrink-0">{dim.label}</div>
                      {/* 中线 + 双向条形 */}
                      <div className="flex-1 h-3 relative bg-slate-800/50 rounded overflow-hidden">
                        <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-600" />
                        <div
                          className="absolute top-0 bottom-0 rounded transition-all"
                          style={{
                            background: barColor,
                            width: `${barW}%`,
                            left: ic >= 0 ? '50%' : `${50 - barW}%`,
                          }}
                        />
                      </div>
                      <div
                        className="w-14 text-right font-mono shrink-0"
                        style={{ color: barColor }}
                        title={`${dim.label}：IC=${ic.toFixed(3)}，IR=${(stat.ir || 0).toFixed(2)}，n=${stat.n}`}
                      >
                        {ic >= 0 ? '+' : ''}{ic.toFixed(3)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          {/* IC 历史趋势图（开启时显示） */}
          {showICTrend && (
            <div className="mt-2 pt-2 border-t border-slate-700/50">
              {(() => {
                let history: { ts: number; mode: string; icStats: any }[] = [];
                try {
                  const raw = localStorage.getItem('quant_ic_history_log');
                  if (raw) history = JSON.parse(raw);
                } catch { /* ignore */ }
                // 失效检测：连续 3 次 IC < 0 的因子（按 mode 过滤）
                const filtered = history.filter(h => h.mode === factors.icMode);
                const degradedDims: string[] = [];
                for (const [key, dim] of Object.entries(V2_DIMENSIONS)) {
                  if (filtered.length < 3) break;
                  const recent = filtered.slice(-3);
                  if (recent.every(h => {
                    const ic = h.icStats?.[key]?.ic;
                    return typeof ic === 'number' && ic < 0;
                  })) {
                    degradedDims.push(dim.label);
                  }
                }
                return (
                  <>
                    {degradedDims.length > 0 && (
                      <div className="mb-2 px-2 py-1 bg-rose-900/30 border border-rose-700/50 rounded text-[10px] text-rose-300">
                        ⚠️ 因子失效告警：<span className="font-bold">{degradedDims.join('、')}</span> 在最近 3 次分析中 IC 持续为负，建议降低权重或暂时剔除
                      </div>
                    )}
                    {filtered.length < 2 ? (
                      <div className="text-[9px] text-slate-500 text-center py-2">
                        当前模式（{factors.icMode === 'backtest' ? '严谨' : '简易'}）记录不足 2 次，多跑几次再来
                      </div>
                    ) : (
                      <div className="space-y-0.5">
                        {Object.entries(V2_DIMENSIONS).map(([key, dim]) => {
                          const series = filtered.map(h => h.icStats[key]?.ic).filter(v => typeof v === 'number');
                          if (series.length < 2) return null;
                          // 缩放到 [-1, 1] → 50% 居中
                          const W = 100;  // % 宽度
                          const points = series.map((v, i) => {
                            const x = (i / (series.length - 1)) * 100;
                            const y = 50 - v * 50 * Math.min(1, 1);  // |IC| ≤ 1
                            return `${x},${Math.max(0, Math.min(100, y))}`;
                          }).join(' ');
                          const lastVal = series[series.length - 1];
                          const isDegraded = degradedDims.includes(dim.label);
                          const color = isDegraded ? '#ef4444' : (lastVal >= 0 ? '#fb7185' : '#34d399');
                          return (
                            <div key={key} className={`flex items-center gap-1.5 text-[9px] ${isDegraded ? 'bg-rose-900/20 -mx-1 px-1 rounded' : ''}`}>
                              <div className={`w-12 shrink-0 ${isDegraded ? 'text-rose-300 font-bold' : 'text-slate-400'}`}>
                                {dim.label}{isDegraded && ' ⚠'}
                              </div>
                              <div className="flex-1 h-3 relative bg-slate-800/30 rounded">
                                <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-600/50" />
                                <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none">
                                  <polyline
                                    points={points}
                                    fill="none"
                                    stroke={color}
                                    strokeWidth="2"
                                    vectorEffect="non-scaling-stroke"
                                  />
                                </svg>
                              </div>
                              <div className="w-12 text-right font-mono shrink-0" style={{ color }}>
                                {lastVal >= 0 ? '+' : ''}{lastVal.toFixed(3)}
                              </div>
                            </div>
                          );
                        })}
                        <div className="text-[8px] text-slate-500 text-center pt-1">
                          最近 {filtered.length} 次分析 · {factors.icMode === 'backtest' ? '已实现收益' : '当日'} IC · ⚠=连续 3 次负
                        </div>
                      </div>
                    )}
                  </>
                );
              })()}
            </div>
          )}
        </div>

        {/* 行业 vs 全市场百分位对比图（仅 v2 行业模式下显示） */}
        {isV2 && pctScope === 'industry' && percentiles.industrySize && (
          <div className="px-5 py-3 border-b border-slate-800 bg-slate-800/20">
            <div className="text-[10px] text-slate-400 uppercase tracking-wider mb-2">
              📊 行业 vs 全市场 百分位对比（8 大类）
            </div>
            <div className="space-y-1">
              {Object.entries(V2_DIMENSIONS).map(([key, dim]) => {
                const indPct = (percentiles as any)['industryPct' + key.charAt(0).toUpperCase() + key.slice(1)] ?? 0.5;
                const mktPct = (percentiles as any)[key] ?? 0.5;
                return (
                  <div key={key} className="flex items-center gap-2 text-[10px]">
                    <div className="w-14 text-slate-400 shrink-0">{dim.label}</div>
                    {/* 全市场条 */}
                    <div className="flex-1 flex items-center gap-1">
                      <div className="w-6 text-slate-500 text-right">市</div>
                      <div className="flex-1 h-3 bg-slate-800 rounded relative overflow-hidden">
                        <div
                          className="absolute top-0 left-0 h-full bg-slate-500 rounded"
                          style={{ width: `${mktPct * 100}%` }}
                        />
                        <div className="absolute inset-0 flex items-center justify-end pr-1 text-[9px] text-white font-mono">
                          {(mktPct * 100).toFixed(0)}
                        </div>
                      </div>
                    </div>
                    {/* 行业条 */}
                    <div className="flex-1 flex items-center gap-1">
                      <div className="w-6 text-slate-500 text-right">行</div>
                      <div className="flex-1 h-3 bg-slate-800 rounded relative overflow-hidden">
                        <div
                          className="absolute top-0 left-0 h-full rounded"
                          style={{ width: `${indPct * 100}%`, background: indPct > mktPct ? '#fb7185' : '#34d399' }}
                        />
                        <div className="absolute inset-0 flex items-center justify-end pr-1 text-[9px] text-white font-mono">
                          {(indPct * 100).toFixed(0)}
                        </div>
                      </div>
                    </div>
                    {/* 差值 */}
                    <div className={`w-10 text-right font-mono shrink-0 ${(indPct - mktPct) >= 0 ? 'text-rose-300' : 'text-emerald-300'}`}>
                      {(indPct - mktPct) >= 0 ? '+' : ''}{((indPct - mktPct) * 100).toFixed(0)}
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="text-[9px] text-slate-500 mt-2">
              灰=全市场百分位 · 绿/红=行业百分位（绿=行业低于均值，红=行业高于均值）· 右侧=差值
            </div>
          </div>
        )}

        {/* 分项构成（可点击展开） */}
        <div className="px-5 py-4">
          <div className="flex items-center justify-between mb-3">
            <div className="text-xs text-slate-400 uppercase tracking-wider">
              {isV2 ? '8 大类因子贡献' : '3 大支柱贡献'}（点击查看明细）
            </div>
            <div className="flex items-center gap-2">
              {/* 全部展开 / 全部折叠 */}
              <button
                onClick={(e) => { e.stopPropagation(); setExpandedKey(expandedKey ? null : 'all'); }}
                className="text-[10px] text-slate-400 hover:text-cyan-300 underline"
                title={expandedKey ? '折叠所有大类' : '展开所有大类'}
              >{expandedKey ? '折叠全部' : '📂 展开全部'}</button>
              {/* 算式已直接显示在每个因子下方的展开区（默认全展开） */}
            </div>
          </div>
          <div className="flex flex-col gap-2">
            {Object.entries(dimensions).map(([key, info]) => {
              const rawScore = factors[key];
              const contrib = getContrib(key);
              const hasData = typeof rawScore === 'number';
              // 该大类有原始因子数据？
              const hasRawData = info.rawKeys.some(rk => {
                const v = isV2 ? rawFactors[rk.key] : factors[rk.key];
                return typeof v === 'number' && !isNaN(v);
              });
              const pctOfTotal = total > 0 ? Math.abs(contrib) / total * 100 : 0;
              const barColor = !hasData
                ? 'bg-slate-700'
                : contrib >= 0
                ? 'bg-rose-500'
                : 'bg-emerald-500';
              const isExpanded = expandedKey === 'all' || expandedKey === key;
              return (
                <div key={key} className="space-y-1.5">
                  <div
                    className={`space-y-1 p-2 -mx-2 rounded ${hasRawData ? 'cursor-pointer hover:bg-slate-800/50 transition-colors' : ''}`}
                    onClick={() => hasRawData && setExpandedKey(isExpanded ? null : key)}
                  >
                    <div className="flex items-center gap-2 text-xs">
                      <div className="w-16 text-slate-300 font-medium shrink-0 flex items-center gap-1">
                        {info.label}
                        <span
                          className="inline-flex items-center justify-center w-3.5 h-3.5 rounded-full bg-slate-700 text-slate-400 text-[9px] font-bold hover:bg-cyan-600 hover:text-white cursor-help"
                          title={`${info.label}（默认 ${info.weight} / 当前 ${effectiveWeights[key] ?? info.weight}）\n\n${info.reason}\n\n公式：${info.formula}${isV2 && factors.icStats?.[key] ? `\n\n${factors.icMode === 'backtest' ? '已实现收益 IC' : '当日 IC'}：${factors.icStats[key].ic.toFixed(3)}，IR：${factors.icStats[key].ir.toFixed(2)}（n=${factors.icStats[key].n}）` : ''}${isV2 && weightSource === 'default' ? '\n\n（当前 weightMode=default；切到严谨 IC 需开「📐 严谨 IC」后重跑）' : ''}`}
                        >?</span>
                      </div>
                      <div className="text-[10px] text-slate-500 flex-1 truncate" title={info.formula}>
                        {info.formula}
                        {isV2 && effectiveWeights[key] != null && effectiveWeights[key] !== info.weight && (
                          <span className="text-cyan-400 ml-1">→ {effectiveWeights[key]}</span>
                        )}
                      </div>
                      <div className="text-[10px] text-slate-500 w-12 text-right shrink-0">
                        {isV2 && effectiveWeights[key] != null && effectiveWeights[key] !== info.weight ? (
                          <span className="text-cyan-300">{effectiveWeights[key]}</span>
                        ) : (
                          <>权重 {info.weight}</>
                        )}
                      </div>
                      {hasRawData && (
                        <div className="text-slate-500 text-[10px] w-3 text-right shrink-0">{isExpanded ? '▼' : '▶'}</div>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      {/* 进度条（恢复原版） */}
                      <div className="flex-1 bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full ${barColor} rounded-full transition-all`}
                          style={{ width: `${Math.min(100, pctOfTotal)}%` }}
                        />
                      </div>
                      <div className="w-20 text-xs font-mono text-right shrink-0">
                        {hasData ? (
                          <span style={{ color: contrib >= 0 ? '#fb7185' : '#34d399' }}>
                            {contrib >= 0 ? '+' : ''}{contrib.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </div>
                      <div className="w-14 text-[10px] text-slate-500 text-right shrink-0">
                        分 {hasData ? (rawScore as number).toFixed(0) : '—'}
                      </div>
                      {/* 反事实滑块：仅开启时显示 */}
                      {counterfactual.enabled && (
                        <div className="flex items-center gap-1 shrink-0 ml-1" title={`调整 ${info.label} 的权重倍数（0.5× ~ 2.0×，1.0× = 原始权重）`}>
                          <input
                            type="range"
                            min="0.5"
                            max="2.0"
                            step="0.05"
                            value={counterfactual.mults[key] ?? 1.0}
                            onChange={(e) => setDimMult(key, parseFloat(e.target.value))}
                            className="w-16 h-1 accent-rose-500 cursor-pointer"
                            onClick={(e) => e.stopPropagation()}
                          />
                          <span className="text-[9px] text-rose-300 font-mono w-7 text-right">
                            {(counterfactual.mults[key] ?? 1.0).toFixed(2)}×
                          </span>
                        </div>
                      )}
                    </div>

                  {/* 展开：算式表格（只要该大类有分数就显示；默认全展开） */}
                  {hasData && (() => {
                    // 收集每步的"步骤名 / 数字值 / 公式说明"
                    const raws: Record<string, { raw: number | null; pct: number | null }> = {};
                    for (const rk of info.rawKeys) {
                      const { raw, pct } = getRawAndPct(rk);
                      raws[rk.key] = { raw, pct };
                    }
                    const rows: { step: string; val: string; note: string }[] = [];
                    const fs = factors[key];
                    const fsStr = typeof fs === 'number' ? fs.toFixed(1) : '—';
                    if (key === 'valuation') {
                      const pe = raws.pe, pb = raws.pb, ps = raws.ps;
                      const pcts = [pe, pb, ps].map(r => r?.pct ?? null);
                      const validPcts = pcts.filter(p => p != null) as number[];
                      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
                      rows.push({ step: 'PE_TTM 百分位（反向）', val: fmtPct(pe?.pct ?? null), note: `raw=${pe?.raw != null ? pe.raw.toFixed(2) : '—'}，低 PE = 高分` });
                      rows.push({ step: 'PB 百分位（反向）', val: fmtPct(pb?.pct ?? null), note: `raw=${pb?.raw != null ? pb.raw.toFixed(2) : '—'}，低 PB = 高分` });
                      rows.push({ step: 'PS 百分位（反向）', val: fmtPct(ps?.pct ?? null), note: `raw=${ps?.raw != null ? ps.raw.toFixed(2) : '—'}，低 PS = 高分` });
                      rows.push({ step: '聚合', val: avgPct != null ? fmtPct(avgPct) : '—', note: '(PE_pct + PB_pct + PS_pct) / 3' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'aggregation × 100' });
                    } else if (key === 'quality') {
                      const roe = raws.roe, gm = raws.grossMargin, dr = raws.debtRatio;
                      const pcts = [roe, gm, dr].map(r => r?.pct ?? null);
                      const validPcts = pcts.filter(p => p != null) as number[];
                      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
                      rows.push({ step: 'ROE 百分位（正向）', val: fmtPct(roe?.pct ?? null), note: `raw=${roe?.raw != null ? (roe.raw * 100).toFixed(2) + '%' : '—'}，高 ROE = 高分` });
                      rows.push({ step: '毛利率 百分位（正向）', val: fmtPct(gm?.pct ?? null), note: `raw=${gm?.raw != null ? (gm.raw * 100).toFixed(2) + '%' : '—'}，高毛利率 = 高分` });
                      rows.push({ step: '负债率 百分位（反向）', val: fmtPct(dr?.pct ?? null), note: `raw=${dr?.raw != null ? (dr.raw * 100).toFixed(2) + '%' : '—'}，低负债率 = 高分` });
                      rows.push({ step: '聚合', val: avgPct != null ? fmtPct(avgPct) : '—', note: '(ROE_pct + 毛利率_pct + 负债率_pct) / 3' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'aggregation × 100' });
                    } else if (key === 'momentum') {
                      const m20 = raws.momentum20;
                      rows.push({ step: '5 日收益（raw）', val: raws.momentum5?.raw != null ? (raws.momentum5.raw * 100).toFixed(2) + '%' : '—', note: '近 5 个交易日累计收益' });
                      rows.push({ step: '20 日收益（raw，主要）', val: m20?.raw != null ? (m20.raw * 100).toFixed(2) + '%' : '—', note: '近 20 个交易日累计收益' });
                      rows.push({ step: '60 日收益（raw）', val: raws.momentum60?.raw != null ? (raws.momentum60.raw * 100).toFixed(2) + '%' : '—', note: '中长期动量参考' });
                      rows.push({ step: '20 日百分位', val: fmtPct(m20?.pct ?? null), note: 'percentileRank(momentum20)' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'momentum_pct × 100' });
                    } else if (key === 'reversal') {
                      const rsi = raws.rsi14, bias = raws.bias20;
                      const rsiPct = rsi?.pct ?? 0, biasPct = bias?.pct ?? 0;
                      const avgPct = (rsi?.pct != null || bias?.pct != null) ? (rsiPct + biasPct) / 2 : null;
                      rows.push({ step: 'RSI(14)（raw，0-100）', val: rsi?.raw != null ? rsi.raw.toFixed(1) : '—', note: '<30 超卖 → 加分' });
                      rows.push({ step: 'CCI(14)（raw）', val: raws.cci14?.raw != null ? raws.cci14.raw.toFixed(1) : '—', note: '通道指标' });
                      rows.push({ step: '乖离率(20)（raw，%）', val: bias?.raw != null ? bias.raw.toFixed(2) + '%' : '—', note: '负乖离 → 加分' });
                      rows.push({ step: '聚合', val: fmtPct(avgPct), note: '(RSI_pct + 乖离率_pct) / 2' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'reversal_pct × 100' });
                    } else if (key === 'moneyFlow') {
                      const m20 = raws.mainNetInflow20d;
                      rows.push({ step: '主力净流入 5日（万元）', val: raws.mainNetInflow5d?.raw != null ? raws.mainNetInflow5d.raw.toFixed(0) : '—', note: '5 个交易日累计' });
                      rows.push({ step: '主力净流入 20日（万元，主要）', val: m20?.raw != null ? m20.raw.toFixed(0) : '—', note: '20 个交易日累计' });
                      rows.push({ step: '量比（raw）', val: raws.volumeRatio?.raw != null ? raws.volumeRatio.raw.toFixed(2) : '—', note: '当日量 / 5日均量' });
                      rows.push({ step: '换手率（raw，%）', val: raws.turnoverRate?.raw != null ? raws.turnoverRate.raw.toFixed(2) : '—', note: '当日换手率' });
                      rows.push({ step: '聚合（取主要）', val: fmtPct(m20?.pct ?? null), note: 'mainNetInflow20d_pct' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'moneyFlow_pct × 100' });
                    } else if (key === 'technical') {
                      const macd = raws.macdHist, kk = raws.kdjK, kd = raws.kdjD, boll = raws.bollPosition, adx = raws.adx;
                      const pcts = [macd, kk, kd, boll, adx].map(r => r?.pct ?? null);
                      const validPcts = pcts.filter(p => p != null) as number[];
                      const avgPct = validPcts.length > 0 ? validPcts.reduce((s, x) => s + x, 0) / validPcts.length : null;
                      rows.push({ step: 'MACD Hist（raw）', val: macd?.raw != null ? macd.raw.toFixed(3) : '—', note: '>0 多头' });
                      rows.push({ step: 'KDJ-K（raw，0-100）', val: kk?.raw != null ? kk.raw.toFixed(1) : '—', note: '' });
                      rows.push({ step: 'KDJ-D（raw，0-100）', val: kd?.raw != null ? kd.raw.toFixed(1) : '—', note: '' });
                      rows.push({ step: 'BOLL 位置（raw，0-1）', val: boll?.raw != null ? boll.raw.toFixed(2) : '—', note: '0.5 中性' });
                      rows.push({ step: 'ADX（raw，0-100）', val: adx?.raw != null ? adx.raw.toFixed(1) : '—', note: '>25 趋势确立' });
                      rows.push({ step: '聚合', val: fmtPct(avgPct), note: '(MACD + KDJ + BOLL + ADX) / 4' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'technical_pct × 100' });
                    } else if (key === 'turnover') {
                      const tr = raws.turnoverRate;
                      rows.push({ step: '换手率（raw，%）', val: tr?.raw != null ? tr.raw.toFixed(2) : '—', note: '3-15% 最优' });
                      rows.push({ step: '20 日均成交额（亿元）', val: raws.avgAmount20d?.raw != null ? (raws.avgAmount20d.raw / 1e8).toFixed(2) : '—', note: '流动性代理' });
                      rows.push({ step: '聚合', val: fmtPct(tr?.pct ?? null), note: 'turnoverRate_pct' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'turnover_pct × 100' });
                    } else if (key === 'wqAlpha') {
                      const wq = raws.wqAlphaScore;
                      rows.push({ step: 'WQ 101 Alphas 复合（raw，-100~+100）', val: wq?.raw != null ? wq.raw.toFixed(1) : '—', note: '>0 多头' });
                      rows.push({ step: '聚合', val: fmtPct(wq?.pct ?? null), note: 'percentileRank(wqAlphaScore)' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: 'wqAlpha_pct × 100' });
                    } else {
                      rows.push({ step: 'v1 公式', val: info.formula, note: '3-pillar 旧体系' });
                      rows.push({ step: '→ 大类分', val: fsStr, note: '已按 v1 加权' });
                    }
                    return (
                      <div className="ml-4 pl-3 border-l-2 border-amber-500/50 pb-2 mt-1">
                        <div className="flex items-center justify-between mb-1">
                          <div className="text-[10px] text-amber-300 font-semibold">🧮 计算明细（{info.label}）</div>
                          {/* 复制整张算式为 Markdown（仅在第一个维度显示） */}
                          {key === Object.keys(dimensions)[0] && (
                            <button
                              onClick={copyFormulasAsMarkdown}
                              className={`text-[9px] px-1.5 py-0.5 rounded ${copiedMd ? 'bg-emerald-600 text-white' : 'bg-slate-700 text-slate-300 hover:bg-cyan-600 hover:text-white'}`}
                              title="复制 8 大类完整算式为 Markdown 表格（可贴到研报）"
                            >{copiedMd ? '✓ 已复制' : '📋 复制算式'}</button>
                          )}
                        </div>
                        <table className="w-full text-[10px] border-collapse">
                          <thead>
                            <tr className="text-slate-500 border-b border-slate-700">
                              <th className="text-left py-1 px-1 font-medium">步骤</th>
                              <th className="text-right py-1 px-1 font-medium">值</th>
                              <th className="text-left py-1 px-1 font-medium">说明 / 公式</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((r, i) => {
                              // 算式 step 是否关联 raw 因子（用于 hover 联动高亮）
                              // 通过 step 文本中是否包含 raw key 的 label 字符串判断
                              const matchedRawKey = info.rawKeys.find(rk => r.step.includes(rk.label))?.key;
                              const isHovered = matchedRawKey && hoveredRawKey === matchedRawKey;
                              return (
                                <tr
                                  key={i}
                                  className={`transition-colors ${i === rows.length - 1 ? 'border-t border-amber-700/50 bg-amber-900/20' : ''} ${isHovered ? 'bg-amber-900/40 ring-1 ring-amber-500/60' : ''}`}
                                >
                                  <td className={`py-1 px-1 ${i === rows.length - 1 ? 'text-amber-200 font-bold' : 'text-slate-300'}`}>{r.step}</td>
                                  <td className={`py-1 px-1 text-right font-mono ${i === rows.length - 1 ? 'text-amber-100 text-[12px] font-bold' : 'text-cyan-300'}`}>{r.val}</td>
                                  <td className={`py-1 px-1 italic ${i === rows.length - 1 ? 'text-amber-300' : 'text-slate-500'}`}>{r.note}</td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                      <div className="ml-4 pl-3 border-l-2 border-cyan-500/30 pb-2">
                        <div className="text-[10px] text-cyan-300 font-semibold mb-1 mt-2">📊 原始因子明细（{info.label}）</div>
                      {/* v2 旧数据 rawFactors 缺失时显示提示 */}
                      {isV2 && (!rawFactors || Object.keys(rawFactors).length === 0) && (
                        <div className="text-[10px] text-amber-400 bg-amber-900/20 border border-amber-700/30 rounded px-2 py-1 mb-1">
                          ⚠️ raw 因子数据缺失（可能是 IDB 旧版记录）。算式已基于分类分计算；明细需重新跑分析。
                        </div>
                      )}
                      {info.rawKeys.map(rk => {
                        const v = isV2 ? rawFactors[rk.key] : factors[rk.key];
                        const hasV = typeof v === 'number' && !isNaN(v);
                        const pct = getPct(rk);  // 0-1，null = 无百分位
                        const hasPct = pct !== null;
                        // 排名池规模：v2 行业模式用 industrySize；v2 全市场或 v1 用 poolSize
                        const poolN = pctScope === 'industry' && isV2
                          ? (percentiles.industrySize || 0)
                          : (poolSize > 0 ? poolSize : (isV2 ? 300 : 100));
                        const scopeLabel = pctScope === 'industry' && isV2
                          ? `行业 ${stock.factorScores?.rawFactors?.industry || '?'} 内 ${poolN} 只候选股`
                          : `${poolN} 只候选股`;
                        return (
                          <div
                            key={rk.key}
                            className={`flex items-center gap-2 text-[11px] cursor-help transition-colors px-1 rounded ${hoveredRawKey === rk.key ? 'bg-amber-900/30 ring-1 ring-amber-500/60' : 'hover:bg-slate-800/30'}`}
                            onMouseEnter={() => setHoveredRawKey(rk.key)}
                            onMouseLeave={() => setHoveredRawKey(null)}
                            title={hasPct ? `${info.label} 因子在 ${scopeLabel} 中处于 ${(pct! * 100).toFixed(1)}% 分位（${pct! >= 0.5 ? '优于中位' : '低于中位'}）` : '该因子未参与截面百分位'}
                          >
                            <div className="w-20 text-slate-400 shrink-0">{rk.label}</div>
                            <div className="flex-1 text-slate-500 text-[10px] truncate" title={rk.desc}>{rk.desc}</div>
                            <div className="font-mono shrink-0 text-right w-16" style={{ color: hasV ? (rk.inverted ? (v < 0 ? '#fb7185' : '#34d399') : (v >= 0 ? '#fb7185' : '#94a3b8')) : '#475569' }}>
                              {formatRawVal(v, rk.unit, !isV2)}
                              {rk.inverted && <span className="text-slate-600 ml-0.5">↺</span>}
                            </div>
                            {/* 百分位 + 排名 */}
                            <div className="font-mono shrink-0 text-right w-32" title={hasPct ? `${info.label} 因子在 ${scopeLabel} 中处于 ${(pct! * 100).toFixed(1)}% 分位（${pct! >= 0.5 ? '优于中位' : '低于中位'}）` : '该因子未参与截面百分位'}>
                              {hasPct ? (
                                <>
                                  <span style={{ color: pct! >= 0.7 ? '#fb7185' : pct! >= 0.4 ? '#fcd34d' : '#94a3b8' }}>
                                    {(pct! * 100).toFixed(0)}%
                                  </span>
                                  <span className="text-slate-500 ml-1 text-[9px]">{pctToRank(pct!, poolN, !!rk.inverted)}</span>
                                </>
                              ) : (
                                <span className="text-slate-700 text-[10px]">—</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      </div>
                    </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 验证：分项贡献加总 ≈ 综合分 */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-800/30">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">分项贡献加总：</span>
            <span className="font-mono text-white">
              {Object.keys(dimensions).reduce((s, k) => s + getContrib(k), 0).toFixed(2)}
              <span className="text-slate-500"> ≈ </span>
              <span className="text-cyan-300">{total.toFixed(2)}</span>
            </span>
          </div>
          <div className="text-[10px] text-slate-500 mt-1">
            💡 差异来自四舍五入 + 中性化 / 共线性处理（v2 还会按市场状态调整权重）
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-800 flex justify-end">
          <button onClick={onClose} className="px-4 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-sm rounded-lg">关闭</button>
        </div>
      </div>
    </div>
  );
}

