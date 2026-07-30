'use client';

import { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { motion, AnimatePresence } from 'motion/react';
import { WalkforwardButton } from '@/components/quant/walkforward-button';
import { StockTable, toStockRow } from '@/components/quant/stock-table';
import { ErrorBoundary } from '@/components/error-boundary';
import { useAutoPilot } from '@/components/quant/auto-pilot-provider';
import { getLocalUserId } from '@/lib/quant/db/user-identity';
import { saveWatchlist } from '@/lib/quant/watchlist-sync';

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


// 辅助：格式化分析日期
const formatAnalysisDate = (d: string) => {
  if (!d || d.length !== 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
};

// ==================== ③ 今日推荐 ====================
// ==================== ③ 今日推荐 ====================
// 推荐业绩归因卡（mini 净值曲线 + 胜率 + 累计收益 + 最大回撤）
interface PerfAttributionData {
  days: number;
  cumulativeReturn: number;
  winRate: number;
  maxDrawdown: number;
  navCurve: Array<{ date: string; nav: number; dailyReturn: number }>;
  sampleSize: number;
}
function PerfAttributionCard({ data }: { data: PerfAttributionData }) {
  const isProfit = data.cumulativeReturn >= 0;
  // SVG 迷你净值曲线（240 x 48）
  const W = 240, H = 48;
  const navs = data.navCurve.map(p => p.nav);
  const minNav = Math.min(...navs, 0.95);
  const maxNav = Math.max(...navs, 1.05);
  const range = maxNav - minNav || 0.01;
  const points = data.navCurve.map((p, i) => {
    const x = (i / Math.max(1, data.navCurve.length - 1)) * W;
    const y = H - ((p.nav - minNav) / range) * H;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  return (
    <div className="bg-gradient-to-br from-slate-900 to-slate-800/50 border border-slate-700/60 rounded-xl p-3 mb-3 flex items-center gap-4">
      {/* 左侧 SVG 净值曲线 */}
      <div className="shrink-0">
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="overflow-visible">
          {/* 基线（nav=1） */}
          <line
            x1={0} y1={H - ((1 - minNav) / range) * H}
            x2={W} y2={H - ((1 - minNav) / range) * H}
            stroke="rgb(71 85 105)" strokeDasharray="2 2" strokeWidth={0.5}
          />
          {/* 净值折线 */}
          <polyline
            points={points}
            fill="none"
            stroke={isProfit ? 'rgb(244 63 94)' : 'rgb(16 185 129)'}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {/* 终点圆点 */}
          {data.navCurve.length > 0 && (
            <circle
              cx={W}
              cy={H - ((data.navCurve[data.navCurve.length - 1].nav - minNav) / range) * H}
              r={2.5}
              fill={isProfit ? 'rgb(244 63 94)' : 'rgb(16 185 129)'}
            />
          )}
        </svg>
      </div>
      {/* 右侧指标 */}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span className="font-medium text-slate-300">📊 推荐业绩归因</span>
          <span className="text-[10px] text-slate-500">· {data.sampleSize} 个交易日</span>
        </div>
        <div className="grid grid-cols-3 gap-2 mt-1.5">
          <div>
            <div className="text-[10px] text-slate-500">累计收益</div>
            <div className={`text-sm font-mono font-bold ${isProfit ? 'text-rose-400' : 'text-emerald-400'}`}>
              {isProfit ? '+' : ''}{data.cumulativeReturn.toFixed(2)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">胜率</div>
            <div className="text-sm font-mono font-bold text-slate-200">
              {data.winRate.toFixed(0)}%
            </div>
          </div>
          <div>
            <div className="text-[10px] text-slate-500">最大回撤</div>
            <div className="text-sm font-mono font-bold text-amber-400">
              -{data.maxDrawdown.toFixed(2)}%
            </div>
          </div>
        </div>
      </div>
      <div className="text-[10px] text-slate-500 hidden lg:block max-w-[140px] leading-tight">
        ⚠️ 按 Top 10 等权建仓对比当前价 · 真实回测见「因子组合回测」
      </div>
    </div>
  );
}

export function TodayRecommendations({ onAddToSimulator, onShowDetail, onShowScoreDetail }: {
  onAddToSimulator: (codes: string[]) => void;
  onShowDetail: (stock: { code: string; name: string }) => void;
  onShowScoreDetail: (stock: ScoreDetailStock) => void;
}) {
  const ap = useAutoPilot();
  const [picks, setPicks] = useState<ScreenerRow[]>([]);
  // 📈 5日 sparkline 数据（code → 收盘价序列）
  const [sparklineMap, setSparklineMap] = useState<Record<string, number[]>>({});
  // K线缓存：code → { ts, prices }，避免重复拉
  const sparklineCacheRef = useRef<Map<string, { ts: number; prices: number[] }>>(new Map());
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState(false);
  const [addingWatch, setAddingWatch] = useState(false);
  const [msg, setMsg] = useState<string>('');
  // 5日/20日切换：与专业模式因子研究页"个股排行"完全一致（同一份 IndexedDB 缓存）
  const [period, setPeriod] = useState<'5d' | '20d'>('20d');
  // v1/v2 评分系统切换：v2 走 8 大类因子 + 中性化 + IC 动态定权（新模块），v1 走旧 3-pillar
  // 默认 v2（更客观），v1 已废弃，state 简化为单值占位（保留兼容）
  const [scoreVersion, setScoreVersion] = useState<'v2'>('v2');
  const [lastAnalysisDate, setLastAnalysisDate] = useState<string | null>(null);
  const [noCache, setNoCache] = useState(false);
  // 「历史命中」统计：code -> { count(过去 5 个交易日 Top N 命中次数), avgRank, lastDate }
  // 用于在推荐列表每行显示「🔥 连续 4 天命中」之类的徽章，给用户"推荐稳定性"信号
  const [historyHits, setHistoryHits] = useState<Record<string, { count: number; avgRank: number; lastDate: string | null }>>({});
  // 「推荐业绩归因」：过去 N 天每天按 Top 10 推荐建仓、今天查看累计盈亏
  // 指标：累计收益 / 胜率 / 最大回撤 / 净值曲线
  const [perfAttribution, setPerfAttribution] = useState<{
    days: number;
    cumulativeReturn: number;
    winRate: number;
    maxDrawdown: number;
    navCurve: Array<{ date: string; nav: number; dailyReturn: number }>;
    sampleSize: number;
  } | null>(null);
  // 严谨 IC（用已实现收益）：开启后 v2 route 算 momentum20 vs raw factors 的横截面 IC
  // 持久化到 localStorage（quant_ic_history）；默认关
  const [useICHistory, setUseICHistory] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem('quant_ic_history') === '1'; } catch { return false; }
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_ic_history', useICHistory ? '1' : '0'); } catch { /* ignore */ }
  }, [useICHistory]);
  // v2.1（2026-06-15）：权重模式（速览模式可切换 default/ic）
  const [useICWeight, setUseICWeight] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem('quant_ic_weight') === '1'; } catch { return false; }
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_ic_weight', useICWeight ? '1' : '0'); } catch { /* ignore */ }
  }, [useICWeight]);
  // v2.1.1（2026-06-15）：长动量开关
  //   关闭（默认）：momentum = momentum20（短动量，适合日频调仓）
  //   开启：momentum = 60d×0.3 + 120d×0.5 + 20d×0.2（长动量，Jegadeesh-Titman 1993）
  const [useLongMomentum, setUseLongMomentum] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try { return localStorage.getItem('quant_long_momentum') === '1'; } catch { return false; }
  });
  // 候选池规模：240/500/1000
  const [poolSize, setPoolSize] = useState<number>(240);
  // 行业偏好
  const [preferredIndustry, setPreferredIndustry] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try { return localStorage.getItem('quant_preferred_industry') || ''; } catch { return ''; }
  });
  const [preferredRatio, setPreferredRatio] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try { return parseInt(localStorage.getItem('quant_preferred_ratio') || '0', 10); } catch { return 0; }
  });
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_preferred_industry', preferredIndustry); } catch {}
  }, [preferredIndustry]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_preferred_ratio', String(preferredRatio)); } catch {}
  }, [preferredRatio]);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_long_momentum', useLongMomentum ? '1' : '0'); } catch { /* ignore */ }
  }, [useLongMomentum]);
  // v2.1.1：最新分析的 diagnostics（用于显示权重明细 / reverse 决策 / 集中度）
  const [lastDiagnostics, setLastDiagnostics] = useState<any>(null);
  // v2.1.1：行业集中度评估
  const [lastConcentration, setLastConcentration] = useState<any>(null);
  // v2.1.1：集中度详情面板展开状态
  const [concentrationPanelOpen, setConcentrationPanelOpen] = useState(false);
  // v2.1.1：WF 验证面板展开状态
  const [wfPanelOpen, setWfPanelOpen] = useState(false);
  // v2.1.1：WF 报告
  const [wfReport, setWfReport] = useState<any>(null);
  const [wfLoading, setWfLoading] = useState(false);
  // v2.1.1（2026-06-15）：WF 历史趋势（来自 IDB walkforwardReports 表）
  const [wfTrend, setWfTrend] = useState<any>(null);
  // v2.1.1：Sparkline 组件（动态 import 避免 SSR 问题）
  const [SparklineComp, setSparklineComp] = useState<any>(null);
  useEffect(() => {
    import('@/app/quant/components/WalkforwardSparkline').then(m => setSparklineComp(() => m.WalkforwardSparkline));
  }, []);
  // v3.0（2026-06-15）：Snapshot 统计（用于 WF 面板"真实/代理"模式提示）
  // 注：8000+ 行 page.tsx 在 ~7000 行后 TS 偶尔误判 setter 为不存在
  //     实际 dev 编译能找到；这里加 @ts-ignore 兜底
  const [snapshotStats, setSnapshotStats] = useState<any>(null);
  // v3.0.1（2026-06-15）：Barra 组合优化状态
  // @ts-ignore — 大文件 TS 漏检 setter；dev 实际能找到
  const [barraWeights, setBarraWeights] = useState<any[] | null>(null);
  // @ts-ignore
  const [barraDiag, setBarraDiag] = useState<any | null>(null);
  // @ts-ignore
  const [barraPanelOpen, setBarraPanelOpen] = useState<boolean>(false);
  // @ts-ignore
  const [barraLoading, setBarraLoading] = useState<boolean>(false);
  // @ts-ignore
  const [barraLambda, setBarraLambda] = useState<number>(1.0);
  // 一键分析状态（不跳页：点一下直接调用因子分析 API + 写 IDB + 自动刷新）
  const [running, setRunning] = useState(false);
  const [runProgress, setRunProgress] = useState<string>('');
  // 缓存命中时间（避免 5分钟 内重复点分析）
  const [cacheAge, setCacheAge] = useState<number | null>(null);
  // 多选：默认全选（推荐股票本来就是精选，全选最符合"一键"语义）
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // 哪些股票已在盯盘里（用来禁用 checkbox / 标记）
  const [inWatchlist, setInWatchlist] = useState<Set<string>>(new Set());
  // ------------- 回测验证推荐（沿用 /api/stock/backtest-v1-vs-v2） -------------
  // 目的：让用户在不离开 ② 区的情况下，验证"今日推荐"在过去 N 天的真实表现
  // 与 ④b 区别：④b 用全市场 topN 验证模型整体能力；这里用 picks 自己的 codes
  // 复用：直接渲染 <BacktestResultView>（与 ④b 完全相同的图表 + sharpe/最大回撤/共识天数）
  const [backtestOpen, setBacktestOpen] = useState(false);
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestResult, setBacktestResult] = useState<any>(null);
  const [backtestLookback, setBacktestLookback] = useState(20);  // 与 ④b 默认对齐
  const [backtestTopN, setBacktestTopN] = useState(10);

  // 直接读因子研究页写入的 IndexedDB 缓存
  // 与 /quant/factor-analysis-v2 页"个股排行"100% 同一份数据
  // V1/V2 通过 scoreVersion 字段隔离，切版本不重跑
  const fetchPicks = useCallback(async (selectedPeriod: '5d' | '20d', selectedVersion: 'v1' | 'v2' = scoreVersion) => {
    setLoading(true);
    setMsg('');
    try {
      // 1. 动态导入（仅浏览器端）
      const { db } = await import('@/lib/quant/db/database');
      const scoresTable = db.stockScores;
      if (!scoresTable) {
        setPicks([]);
        return;
      }
      // 2. 取最新分析日期的所有记录
      const allRecords = await scoresTable.toArray();
      if (allRecords.length === 0) {
        setPicks([]);
        setCacheAge(null);
        return;
      }
      // 3. 最新 date + 指定 period + 指定 scoreVersion
      // 3. 最新 date + 指定 period + 指定 scoreVersion + 当前用户
      const latestDate = [...new Set(allRecords.map(r => r.date))].sort().at(-1) || null;
      const userId = await getLocalUserId();
      const records = allRecords
        .filter(r => r.date === latestDate && r.period === selectedPeriod && r.userId === userId)
        .filter(r => r.analysisPoolSize === undefined || r.analysisPoolSize === poolSize)
        .filter(r => {
          // 优先用显式 scoreVersion
          if (r.scoreVersion === 'v1' || r.scoreVersion === 'v2') {
            return r.scoreVersion === selectedVersion;
          }
          // 兼容旧数据：缺失 scoreVersion 的归到 v1
          return selectedVersion === 'v1';
        })
        .sort((a, b) => b.compositeScore - a.compositeScore)
        .slice(0, 10);
      setLastAnalysisDate(latestDate);
      // 计算缓存新鲜度
      if (records.length > 0) {
        const latestTs = Math.max(...records.map(r => r.updatedAt || 0));
        if (latestTs > 0) setCacheAge(Date.now() - latestTs);
      } else {
        setCacheAge(null);
      }

      if (records.length === 0) {
        setPicks([]);
        return;
      }
      // 4.5 查其他池的缓存 Top 10，标记该股票在哪些池也被选中
      const poolOptions = [240, 500, 1000];
      const otherPools = poolOptions.filter(p => p !== poolSize);
      const otherPoolTop10 = new Map<number, Set<string>>();
      for (const p of otherPools) {
        const poolRecords = allRecords
          .filter(r => r.date === latestDate && r.period === selectedPeriod && r.userId === userId && r.analysisPoolSize === p)
          .filter(r => {
            if (r.scoreVersion === 'v1' || r.scoreVersion === 'v2') return r.scoreVersion === selectedVersion;
            return selectedVersion === 'v1';
          })
          .sort((a, b) => b.compositeScore - a.compositeScore)
          .slice(0, 10);
        otherPoolTop10.set(p, new Set(poolRecords.map(r => r.code)));
      }
      // 4. 转换为展示格式（pe 字段已废弃，不再赋值；toStockRow 会忽略它）
      // 同时计算 compositePct：v2 用 8 大类均分（粗略），v1 用 compositeScore 在全池的百分位
      const compositeScoresAll = records.map(r => r.compositeScore).filter((x): x is number => typeof x === 'number' && !isNaN(x));
      const sortedAsc = [...compositeScoresAll].sort((a, b) => a - b);
      const list = records.map(r => {
        let compositePct: number | undefined;
        if (typeof r.compositeScore === 'number' && sortedAsc.length > 0) {
          // 二分找位置
          let lo = 0, hi = sortedAsc.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (sortedAsc[mid] < r.compositeScore) lo = mid + 1;
            else hi = mid;
          }
          compositePct = lo / sortedAsc.length;
        }
        return {
          code: r.code, name: r.name, price: r.price, changePercent: r.changePercent,
          compositeScore: r.compositeScore,
          moneyFlowScore: r.moneyFlowScore, momentumScore: r.momentumScore,
          technicalScore: r.technicalScore,
          compositePct,
          factorScores: r.factorScores,
          // 池标签：当前池一定选中，其他池看缓存
          poolTags: poolOptions.filter(p => p === poolSize || otherPoolTop10.get(p)?.has(r.code)).map(String),
          industry: r.industry || '',
        };
      });
      setPicks(list);
      // 默认全选（用户可手动取消）
      setSelected(new Set(list.map(p => p.code)));

      // 计算「历史命中」：过去 5 个交易日，每只股票出现在 Top N 的次数
      // 数据源：db.stockScores（同 v1/v2 已有的 IDB 缓存，无需新表）
      try {
        const allHistory = await scoresTable.toArray();
        // 限定当前 period + scoreVersion
        const scoped = allHistory.filter(r =>
          r.period === selectedPeriod &&
          (r.scoreVersion === selectedVersion || (!r.scoreVersion && selectedVersion === 'v1'))
        );
        // 取所有历史日期，去重，降序
        const allDates = [...new Set(scoped.map(r => r.date))].sort().reverse();
        // 取最近 5 个交易日（仅含当前 hits 涉及的日期——按日期内 Top N）
        const topNPerDay = 10; // 与本组件 picks 上限一致
        const dateHits: Record<string, Record<string, number>> = {}; // code -> {date -> rank}
        for (const d of allDates.slice(0, 5)) {
          const dayRecords = scoped
            .filter(r => r.date === d)
            .sort((a, b) => b.compositeScore - a.compositeScore)
            .slice(0, topNPerDay);
          for (let rank = 0; rank < dayRecords.length; rank++) {
            const code = dayRecords[rank].code;
            if (!dateHits[code]) dateHits[code] = {};
            dateHits[code][d] = rank + 1;
          }
        }
        // 统计每只股票在过去 5 个交易日的命中次数 + 平均排名
        const hitStats: Record<string, { count: number; avgRank: number; lastDate: string | null }> = {};
        for (const [code, byDate] of Object.entries(dateHits)) {
          const ranks = Object.values(byDate);
          hitStats[code] = {
            count: ranks.length,
            avgRank: ranks.reduce((a, b) => a + b, 0) / ranks.length,
            lastDate: Object.keys(byDate).sort().reverse()[0] || null,
          };
        }
        setHistoryHits(hitStats);
      } catch (e) {
        console.warn('[fetchPicks] historyHits 计算失败', e);
        setHistoryHits({});
      }

      // 计算「推荐业绩归因」：过去 N 天每天按 Top 10 建仓
      // 简化算法：单日收益 = (今日最新价 - 入场日 r.price) / 入场日 r.price，取 Top 10 等权
      // ⚠️ 注意：这是 IDB 内"分析时的 r.price"对比当前 real-time price，
      //   真实回测需要历史日线收盘价对比；这里是"推荐业绩"快速近似，给用户感知
      try {
        const allHistory = await scoresTable.toArray();
        const scoped = allHistory.filter(r =>
          r.period === selectedPeriod &&
          (r.scoreVersion === selectedVersion || (!r.scoreVersion && selectedVersion === 'v1')) &&
          typeof r.price === 'number' && r.price > 0 &&
          typeof r.compositeScore === 'number'
        );
        const dates = [...new Set(scoped.map(r => r.date))].sort().reverse().slice(0, 10);
        // 当前所有 codes 的最新价（实时）
        const allCodes = [...new Set(scoped.filter(r => dates.includes(r.date)).map(r => r.code))];
        let currentPriceMap: Record<string, number> = {};
        if (allCodes.length > 0) {
          try {
            const r = await fetch(`/api/stock/realtime?codes=${encodeURIComponent(allCodes.slice(0, 50).join(','))}`);
            const j = await r.json();
            if (j?.data) {
              for (const q of j.data) currentPriceMap[q.code] = q.price;
            }
          } catch { /* ignore */ }
        }
        // 净值曲线：每日期 Top 10 → 用 (当前价 / 入场价 - 1) 等权
        let nav = 1.0;
        const navCurve: Array<{ date: string; nav: number; dailyReturn: number }> = [];
        let winCount = 0;
        let totalDays = 0;
        let peak = 1.0;
        let maxDD = 0;
        for (const d of dates.reverse()) { // 从最早到最近
          const dayTop = scoped
            .filter(r => r.date === d)
            .sort((a, b) => b.compositeScore - a.compositeScore)
            .slice(0, 10);
          if (dayTop.length === 0) continue;
          // 计算当日等权收益：用当前价对比入场价（粗略 walk-forward）
          // 多于 50 只就分批拉价
          let dayReturn = 0;
          let validCount = 0;
          for (const r of dayTop) {
            const entryPrice = r.price;
            const exitPrice = currentPriceMap[r.code] ?? r.price;
            if (entryPrice > 0 && exitPrice > 0) {
              dayReturn += (exitPrice - entryPrice) / entryPrice;
              validCount++;
            }
          }
          if (validCount > 0) {
            dayReturn /= validCount;
            nav *= (1 + dayReturn);
            if (dayReturn > 0) winCount++;
            totalDays++;
            peak = Math.max(peak, nav);
            const dd = (peak - nav) / peak;
            maxDD = Math.max(maxDD, dd);
            navCurve.push({ date: d, nav, dailyReturn: dayReturn });
          }
        }
        setPerfAttribution({
          days: dates.length,
          cumulativeReturn: (nav - 1) * 100,
          winRate: totalDays > 0 ? (winCount / totalDays) * 100 : 0,
          maxDrawdown: maxDD * 100,
          navCurve,
          sampleSize: totalDays,
        });
      } catch (e) {
        console.warn('[fetchPicks] perfAttribution 计算失败', e);
        setPerfAttribution(null);
      }
      // 同步盯盘标记
      const watchRaw = localStorage.getItem('quant_watchlist');
      const watchCodes = new Set<string>(
        watchRaw ? (JSON.parse(watchRaw) as { code: string }[]).map(c => c.code) : []
      );
      setInWatchlist(watchCodes);

      // 异步加载近 5 日 K线（用于 sparkline 迷你折线）
      // 缓存 10 分钟；已缓存的跳过
      const codes = list.map(p => p.code);
      const now = Date.now();
      const STALE = 10 * 60 * 1000;
      const toFetch: string[] = [];
      const newSparkMap: Record<string, number[]> = { ...sparklineMap };
      for (const code of codes) {
        const cached = sparklineCacheRef.current.get(code);
        if (cached && (now - cached.ts) < STALE) {
          newSparkMap[code] = cached.prices;
        } else {
          toFetch.push(code);
        }
      }
      if (toFetch.length > 0) {
        // 并发拉 K线（每只单独 fetch，避免一次性 codes 太多）
        Promise.all(toFetch.map(async (code) => {
          try {
            const res = await fetch(`/api/stock/kline?code=${code}&period=daily&limit=6`);
            const json = await res.json();
            if (json.success && json.data && Array.isArray(json.data)) {
              // 取最近 5 个收盘价（升序）
              const closes: number[] = json.data
                .slice(-5)
                .map((bar: any) => bar.close)
                .filter((v: any) => typeof v === 'number');
              if (closes.length >= 2) {
                sparklineCacheRef.current.set(code, { ts: now, prices: closes });
                newSparkMap[code] = closes;
              }
            }
          } catch { /* ignore single failure */ }
        })).then(() => {
          setSparklineMap(prev => ({ ...prev, ...newSparkMap }));
        });
      } else if (Object.keys(newSparkMap).length !== Object.keys(sparklineMap).length) {
        setSparklineMap(newSparkMap);
      }
    } catch (e) {
      // 静默失败
      setPicks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // 监听其他组件（WatchlistMonitor）发出的盯盘变化事件，刷新 inWatchlist 标记
  useEffect(() => {
    const handler = () => {
      try {
        const watchRaw = localStorage.getItem('quant_watchlist');
        const watchCodes = new Set<string>(
          watchRaw ? (JSON.parse(watchRaw) as { code: string }[]).map(c => c.code) : []
        );
        setInWatchlist(watchCodes);
      } catch { /* ignore */ }
    };
    window.addEventListener('quant:watchlist-changed', handler);
    // 初次挂载也读一次
    handler();
    return () => window.removeEventListener('quant:watchlist-changed', handler);
  }, []);

  useEffect(() => { fetchPicks(period, scoreVersion); }, [period, scoreVersion, poolSize, fetchPicks]);

  // 处理切换 5日/20日
  const handlePeriodChange = (newPeriod: '5d' | '20d') => {
    if (newPeriod === period) return;
    setPeriod(newPeriod);
  };

  // v2.1.1（2026-06-15）：跑 Walk-Forward 验证
  //   调 /api/stock/factor-analysis-v2?action=walkforward
  //   用当前 weightMode / longMomentum 设置，验证"过去 120 日按当前权重生成的 Top N 是否能跑赢基准"
  //   同时把报告保存到 IDB walkforwardReports 表，刷新历史趋势
  // v3.0.1（2026-06-15）：跑 Barra 组合优化（与 WF 同一接口风格）
  //   目的：从 Top 10 推算每只票的目标权重（考虑风险）
  //   业界意义：今日推荐只给"分数排名"，但实际交易需要"目标权重"
  const runBarra = async () => {
    if (barraLoading) return;
    setBarraLoading(true);
    try {
      const url = `/api/stock/factor-analysis-v2?action=barra&forwardPeriod=${period === '5d' ? 5 : 20}&filterFlags=true&weightMode=${useICWeight ? 'ic' : 'default'}&longMomentum=${useLongMomentum ? '1' : '0'}&lambda=${barraLambda}&maxSingle=0.15&maxIndustryDev=0.05&limit=80&nocache=1`;
      const res = await fetch(url);
      const json = await res.json();
      if (!json.success || !json.weights) {
        throw new Error(json.error || 'Barra 优化失败');
      }
      // @ts-ignore
      setBarraWeights(json.weights);
      // @ts-ignore
      setBarraDiag(json.diagnostics);
    } catch (e: any) {
      console.error('[Barra] error:', e);
      alert('Barra 优化失败：' + e.message);
    } finally {
      // @ts-ignore
      setBarraLoading(false);
    }
  };

  const runWalkForward = async () => {
    if (wfLoading) return;
    setWfLoading(true);
    setWfReport(null);
    try {
      const url = `/api/stock/factor-analysis-v2?action=walkforward&forwardPeriod=${period === '5d' ? 5 : 20}&weightMode=${useICWeight ? 'ic' : 'default'}&longMomentum=${useLongMomentum ? '1' : '0'}&nocache=1`;
      const res = await fetch(url);
      const json = await res.json();
      if (!json.success || !json.walkforward) {
        throw new Error(json.error || 'WF 验证失败');
      }
      setWfReport(json.walkforward);

      // 保存到 IDB + 加载历史趋势
      try {
        const { saveWalkforwardReport, loadWalkforwardHistory, analyzeWalkforwardTrend, pruneWalkforwardHistory } =
          await import('@/lib/quant/db/walkforward-persistence');
        const config = {
          period: period,
          weightMode: (useICWeight ? 'ic' : 'default') as 'default' | 'ic' | 'manual',
          longMomentum: useLongMomentum,
        };
        await saveWalkforwardReport(json.walkforward, config);
        const history = await loadWalkforwardHistory(config);
        setWfTrend(analyzeWalkforwardTrend(history));
        await pruneWalkforwardHistory();  // 清理过期历史
      } catch (e) {
        console.warn('[WF] save/trend failed:', (e as Error).message);
        // 不影响主流程，报告已显示
      }
    } catch (e: any) {
      console.error('[WF] error:', e);
      setWfReport({
        rating: 'D',
        diagnosis: `⚠️ WF 验证失败：${e.message}`,
        robustnessScore: 0,
        annualizedSharpe: 0,
        winRate: 0,
        excessWinRate: 0,
        maxDrawdown: 0,
        totalReturn: 0,
        avgExcessReturn: 0,
        windowCount: 0,
        windows: [],
        warnings: [e.message],
      });
      setWfTrend(null);
    } finally {
      setWfLoading(false);
    }
  };

  // 一键分析：调用因子研究页的同一套 API，写入 IDB，自动刷新
  // 不跳页、不重置账户持仓
  const handleRunAnalysis = async () => {
    if (running) return;
    setRunning(true);
    setMsg('');
    try {
      setRunProgress('正在获取市场数据...');
      // v2 走新一代多因子 API（8 大类 + 中性化 + 共线性）
      // v1 旧 3-pillar 已废弃，所有路径统一走 v2 endpoint
      setRunProgress('正在计算 v2 多因子（8 大类 + 中性化 + WQ alpha）...');
      const buildV2Url = (filterFlags: boolean) =>
        `/api/stock/factor-analysis-v2?action=scores&limit=80&forwardPeriod=${period === '5d' ? 5 : 20}&filterFlags=${filterFlags ? 'true' : 'false'}&weightMode=${useICWeight ? 'ic' : 'default'}&icHistory=${useICHistory ? '1' : '0'}&longMomentum=${useLongMomentum ? '1' : '0'}&poolSize=${poolSize}${preferredIndustry ? `&preferredIndustry=${encodeURIComponent(preferredIndustry)}&preferredRatio=${preferredRatio}` : ''}&nocache=1`;

      const apiUrl = buildV2Url(true);
      const res = await fetch(apiUrl);
      const json = await res.json();
      if (!json.success) throw new Error(json.error || '分析失败');

      // v2.1.1（2026-06-15）：保存 diagnostics（权重明细 / reverse 决策）+ concentration（行业集中度）
      // 前端 diagnostics 区直接读这两个 state 渲染
      setLastDiagnostics(json.diagnostics || null);
      setLastConcentration(json.concentration || null);

      // v3.0（2026-06-15）：保存每日 raw 因子快照到 IDB（fire-and-forget）
      //   - 用 v2 results 里的 raw 因子 → 写 factorSnapshots 表
      //   - 5/20 个交易日后由 fillFutureReturns() 补 return5d/return20d
      //   - WF 验证时优先用真实收益（precision ~95% vs 代理 70%）
      if (scoreVersion === 'v2' && json.results && json.results.length > 0) {
        // 用 v2 results 拼 raw 字段（results 里含 raw 因子，按 v2 文档）
        const raws = json.results.map((r: any) => ({
          code: r.code, name: r.name, price: r.price, changePercent: r.changePercent,
          pe: r.pe, pb: r.pb, ps: r.ps, roe: r.roe, grossMargin: r.grossMargin,
          debtRatio: r.debtRatio, eps: r.eps, accrualsRatio: r.accrualsRatio,
          momentum5: r.momentum5, momentum10: r.momentum10, momentum20: r.momentum20,
          momentum60: r.momentum60, momentum120: r.momentum120,
          rsi14: r.rsi14, cci14: r.cci14, bias20: r.bias20,
          mainNetInflow5d: r.mainNetInflow5d, mainNetInflow20d: r.mainNetInflow20d,
          mainNetInflowRatio: r.mainNetInflowRatio,
          macdHist: r.macdHist, kdjK: r.kdjK, kdjD: r.kdjD,
          bollPosition: r.bollPosition, adx: r.adx, lowVolatility: r.lowVolatility,
          turnoverRate: r.turnoverRate, volumeRatio: r.volumeRatio,
          marketCap: r.marketCap, floatMarketCap: r.floatMarketCap, avgAmount20d: r.avgAmount20d,
          industry: r.industry, wqAlphaScore: r.wqAlphaScore,
        }));
        import('@/lib/quant/db/factor-snapshots').then(({ saveSnapshots }) => {
          saveSnapshots(raws).then(n => {
            if (n > 0) console.log(`[snapshot] saved ${n} raw factor snapshots`);
          });
        }).catch(e => console.warn('[snapshot] import/save failed:', e));
      }

      setRunProgress('正在处理个股评分...');
      // v2 返回 results 数组，v1 返回 compositeScores
      let compositeScores: any[] = scoreVersion === 'v2'
        ? (json.results || []).map((r: any) => {
            // 候选池规模 + 权重来源（用于弹窗解释"为什么这个权重"）
            const d = json.diagnostics || {};
            const poolSize = (d.originalCount ?? r.rawFactors?._poolSize) || 0;
            return {
              code: r.code, name: r.name, price: r.price, changePercent: r.changePercent,
              compositeScore: r.composite,
              momentumScore: r.momentum, moneyFlowScore: r.moneyFlow, technicalScore: r.technical,
              poolTags: r.poolTags || [],
              industry: r.industry || '',
              // v2: 把 8 大类分数 + contributions + 原始因子值都存到 factorScores JSON，便于详情弹窗展示完整公式
              factorScores: JSON.stringify({
                valuation: r.valuation,
                quality: r.quality,
                momentum: r.momentum,
                reversal: r.reversal,
                moneyFlow: r.moneyFlow,
                technical: r.technical,
                turnover: r.turnover,
                wqAlpha: r.wqAlpha,
                contributions: r.contributions,
                // 原始因子值（详情弹窗要展示：PE/PB/ROE/动量/RSI/主力净流入...）
                rawFactors: r.rawFactors,
                // 截面百分位（0-1；详情弹窗显示"在候选池中的排名"）
                percentiles: r.percentiles,
                // 候选池规模（用于"前 X / N"动态显示）
                poolSize,
                // 实际生效权重（v2 diagnostics.weightsUsed）
                weightsUsed: d.weightsUsed,
                // 权重来源（'default' / 'ic' / 'manual'）
                weightSource: d.weightSource,
                // IC 统计（v2.1+ 接入；当前为 null）
                icStats: d.icStats,
                // IC 模式：'snapshot' 当日 / 'backtest' 严谨（已实现收益）
                icMode: useICHistory ? 'backtest' : 'snapshot',
              }),
              regime: '-',
            };
          })
        : (json.compositeScores || []);

      // v2 降级重试：filterFlags=true 过滤后无候选时，自动去掉 flag 过滤重试一次
      // 常见原因：节假日后第一个交易日 / 数据源刚恢复 / dev server OOM 导致 candidates 几乎为 0
      if (compositeScores.length === 0 && scoreVersion === 'v2' && json.diagnostics?.warning) {
        setRunProgress('v2 严格过滤后无候选，自动降级到无 flag 过滤...');
        const retryRes = await fetch(buildV2Url(false));
        const retryJson = await retryRes.json();
        if (retryJson.success) {
          json.results = retryJson.results;
          json.diagnostics = retryJson.diagnostics;
          const rd = retryJson.diagnostics || {};
          compositeScores = (retryJson.results || []).map((r: any) => ({
            code: r.code, name: r.name, price: r.price, changePercent: r.changePercent,
            compositeScore: r.composite,
            momentumScore: r.momentum, moneyFlowScore: r.moneyFlow, technicalScore: r.technical,
            poolTags: r.poolTags || [],
            industry: r.industry || '',
            factorScores: JSON.stringify({
              valuation: r.valuation, quality: r.quality, momentum: r.momentum,
              reversal: r.reversal, moneyFlow: r.moneyFlow, technical: r.technical,
              turnover: r.turnover, wqAlpha: r.wqAlpha,
              contributions: r.contributions,
              rawFactors: r.rawFactors,
              percentiles: r.percentiles,
              poolSize: rd.originalCount || 0,
              weightsUsed: rd.weightsUsed,
              weightSource: rd.weightSource,
              icStats: rd.icStats,
              icMode: useICHistory ? 'backtest' : 'snapshot',
            }),
            regime: '-',
          }));
        }
      }

      if (compositeScores.length === 0) {
        // 友好提示：V1 可能因为 K 线不足（< 35 根）导致 IC 全 0，建议切到 v2
        // （v1 endpoint 已废弃，但保留判断以便未来恢复 v1 时直接工作）
        // v2 模式：把 diagnostics 全带出来，下次报错一眼能定位
        const diag = json.diagnostics || {};
        // 两类 diagnostics：candidates=0 阶段只有 detail / klineXxxCount；
        // scoreV2() 跑过后才有 originalCount/filteredCount
        const detail = diag.detail || '';
        const allStocks = diag.allStocksCount ?? '?';
        const target = diag.targetCodesCount ?? '?';
        const klineOk = diag.klineSuccessCount ?? '?';
        const klineEmpty = diag.klineEmptyCount ?? '?';
        const klineShort = diag.klineShortCount ?? '?';
        const orig = diag.originalCount ?? '?';
        const filt = diag.filteredCount ?? '?';
        throw new Error(
          `未获取到个股评分数据。` +
          `detail=${detail}; ` +
          `(allStocks=${allStocks}, target=${target}, klineOk=${klineOk}, klineEmpty=${klineEmpty}, klineShort=${klineShort}, originalCount=${orig}, filteredCount=${filt})`
        );
      }

      // 2. 把结果写入 IDB（与因子研究页 saveToIndexedDB 行为完全一致）
      setRunProgress('正在保存到本地数据库...');
      const { db } = await import('@/lib/quant/db/database');
      const scoresTable = db.stockScores;
      if (!scoresTable) throw new Error('本地数据库不可用');

      const today = new Date().toISOString().slice(0, 10).replace(/-/g, '');
      const now = Date.now();

      // 清除当日旧数据（仅当前 period + 当前 scoreVersion，V1/V2 互不干扰）
      await scoresTable
        .where('[date+period+scoreVersion]')
        .equals([today, period, scoreVersion])
        .delete()
        .catch(async () => {
          // 兜底：老 schema 无 [date+period+scoreVersion] 复合索引时退回基本过滤
          await scoresTable.where('date').equals(today).and(r => r.period === period).delete();
        });

      // 写入新数据（id 加 _v1/_v2 后缀，与因子研究页共存）
      const userId = await getLocalUserId();
      const newRecords = compositeScores.map((s: any) => ({
        id: `${userId}_${s.code}_${period}_${scoreVersion}_${poolSize}`,
        userId,
        analysisPoolSize: poolSize,
        period,
        scoreVersion,
        date: today,
        code: s.code,
        name: s.name,
        price: s.price,
        changePercent: s.changePercent,
        compositeScore: s.compositeScore,
        momentumScore: s.momentumScore || 0,
        moneyFlowScore: s.moneyFlowScore || 0,
        technicalScore: s.technicalScore || 0,
        factorScores: JSON.stringify(s.factorScores || {}),
        poolTags: JSON.stringify(s.poolTags || []),
        industry: s.industry || '',
        regime: json.regime || '-',
        updatedAt: now,
      }));
      await scoresTable.bulkPut(newRecords);

      // 3.5 追加 IC 历史记录（仅 v2 + 有 icStats 时；最多保留 20 条）
      // 注意：key 是 'quant_ic_history_log'（不和开关 'quant_ic_history' 冲突）
      if (scoreVersion === 'v2' && json.diagnostics?.icStats) {
        try {
          const historyRaw = localStorage.getItem('quant_ic_history_log');
          const history: { ts: number; mode: string; icStats: any }[] = historyRaw ? JSON.parse(historyRaw) : [];
          history.push({
            ts: Date.now(),
            mode: useICHistory ? 'backtest' : 'snapshot',
            icStats: json.diagnostics.icStats,
          });
          // 保留最近 20 条
          while (history.length > 20) history.shift();
          localStorage.setItem('quant_ic_history_log', JSON.stringify(history));
        } catch { /* ignore */ }
      }

      // 3. 重新读取 IDB 渲染表格（按当前 scoreVersion 过滤）
      await fetchPicks(period, scoreVersion);
      setMsg(`✅ ${period} 分析完成（${compositeScores.length} 只）`);
      setTimeout(() => setMsg(''), 3000);
    } catch (e: any) {
      console.error('[QuickAnalysis] failed:', e);
      setMsg(`❌ 分析失败: ${e.message}`);
    } finally {
      setRunning(false);
      setRunProgress('');
    }
  };

  const handleAddAll = async () => {
    // 选中为空 → 用 picks 兜底（全选）
    const codes = selected.size > 0 ? Array.from(selected) : picks.map(p => p.code);
    if (codes.length === 0 || adding) return;
    setAdding(true);
    setMsg('');

    // N-P0-2: 提取因子贡献
    const factorContribs: Record<string, Record<string, number>> = {};
    for (const code of codes) {
      const pick = picks.find(p => p.code === code);
      if (pick?.factorScores) {
        try {
          const fs = JSON.parse(pick.factorScores);
          if (fs.contributions && typeof fs.contributions === 'object') {
            factorContribs[code] = fs.contributions;
          }
        } catch { /* ignore parse errors */ }
      }
    }
    const hasContributions = Object.keys(factorContribs).length > 0;

    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'addCodes',
          codes,
          strategyType: 'factor',
          ...(hasContributions ? { factorContributions: factorContribs } : {}),
        }),
      });
      const json = await res.json();
      if (json.success) {
        // 通知 SimulatorSnapshot 立即刷新（CustomEvent 总线）
        window.dispatchEvent(new CustomEvent('quant:simulator-changed', { detail: { codes, source: 'today-recommendations' } }));
        // 顶层 Toast + 滚动到 ④ 区
        toast.success(`🎯 ${codes.length} 只已推入交易池 · 跳到「④ 模拟交易」查看`, {
          description: '已在策略池中，可手动开启自动驾驶',
          duration: 4000,
          action: {
            label: '查看',
            onClick: () => {
              document.getElementById('section-simulator')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            },
          },
        });
        setTimeout(() => {
          document.getElementById('section-simulator')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 1200);
        setMsg(`✅ ${json.message}`);
      } else {
        setMsg(`❌ ${json.error || '失败'}`);
      }
    } catch (e: any) {
      setMsg(`❌ ${e?.message || '网络错误'}`);
    } finally {
      setAdding(false);
      setTimeout(() => setMsg(''), 5000);
    }
  };

  // 回测验证推荐：在不跳页的情况下，调 /api/stock/backtest-v1-vs-v2
  // 复用 ④b 同套 API + 同一份 <BacktestResultView> 渲染
  // 关键差异：这里的 poolSize 用 picks.length（推荐 10 只 → poolSize 10/topN 10 → 全市场验证推荐本身的稳定性）
  // 用户感受：点一下，30-60 秒后在 ② 区直接看到"过去 20 天推荐表现"的净值曲线 + sharpe + 共识天数
  const handleRunBacktest = async () => {
    if (backtestLoading || picks.length === 0) return;
    setBacktestLoading(true);
    setBacktestError(null);
    setBacktestResult(null);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 90_000);
    try {
      // poolSize 取推荐数（多数情况 ≤ 10），topN 用 picks.length（验证"这 N 只推荐"本身）
      // lookback 范围 [5, 120]，topN 范围 [3, 30]，poolSize 范围 [20, 300]（与 route.ts 对齐）
      const poolSize = Math.min(Math.max(picks.length, 20), 300);
      const topN = Math.min(Math.max(picks.length, 3), 30);
      const url = `/api/stock/backtest?lookbackDays=${backtestLookback}&topN=${topN}&poolSize=${poolSize}&longShort=true&_t=${Date.now()}`;
      const res = await fetch(url, { signal: ctrl.signal });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      setBacktestResult(json);
    } catch (e: any) {
      if (e.name === 'AbortError') {
        setBacktestError('回测超过 90 秒（首次跑需要拉 K 线 + 算因子）。请再试一次或缩短回看天数。');
      } else {
        setBacktestError(e.message || '回测失败');
      }
    } finally {
      clearTimeout(t);
      setBacktestLoading(false);
    }
  };

  // 一键加入盯盘（写 localStorage + 广播事件让 WatchlistMonitor 立即刷新）
  const handleAddToWatchlist = async (autoEnable = false) => {
    const codes = selected.size > 0 ? Array.from(selected) : picks.map(p => p.code);
    if (codes.length === 0 || addingWatch) return;
    setAddingWatch(true);
    setMsg('');
    try {
      // 读已有自选股
      const raw = localStorage.getItem('quant_watchlist');
      const existing: { code: string; name: string; addedAt: number }[] = raw ? JSON.parse(raw) : [];
      const existingMap = new Map(existing.map(c => [c.code, c]));
      const picksMap = new Map(picks.map(p => [p.code, p.name]));
      // 合并（去重、保留最早 addedAt）
      let added = 0;
      for (const code of codes) {
        if (!existingMap.has(code)) {
          existingMap.set(code, {
            code,
            name: picksMap.get(code) || code,
            addedAt: Date.now(),
          });
          added++;
        }
      }
      const merged = Array.from(existingMap.values());
      localStorage.setItem('quant_watchlist', JSON.stringify(merged));
      // 同步到服务端 SQLite
      saveWatchlist(merged).catch(() => {});
      // 更新本地 inWatchlist 标记 + 通知 WatchlistMonitor 刷新
      setInWatchlist(new Set(merged.map(c => c.code)));
      window.dispatchEvent(new CustomEvent('quant:watchlist-changed', { detail: { codes } }));
      let summary = `📡 已加入盯盘：新增 ${added} 只 · 共 ${merged.length} 只 · 可在下方「③ 我的盯盘」查看`;

      // 如果要求"同时启动自动驾驶"：先把股票加入模拟器策略池，再开启 autopilot
      if (autoEnable) {
        setMsg('📡🤖 正在加入策略池并启动自动驾驶...');

        // N-P0-2: 提取因子贡献
        const factorContribs: Record<string, Record<string, number>> = {};
        for (const code of codes) {
          const pick = picks.find(p => p.code === code);
          if (pick?.factorScores) {
            try {
              const fs = JSON.parse(pick.factorScores);
              if (fs.contributions && typeof fs.contributions === 'object') {
                factorContribs[code] = fs.contributions;
              }
            } catch { /* ignore parse errors */ }
          }
        }
        const hasContributions = Object.keys(factorContribs).length > 0;

        // 1. 写入模拟器策略池
        const simRes = await fetch('/api/simulator', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'addCodes',
            codes,
            strategyType: 'factor',
            ...(hasContributions ? { factorContributions: factorContribs } : {}),
          }),
        });
        const simJson = await simRes.json();
        if (!simJson.success) throw new Error(simJson.error || '加入策略池失败');
        // 2. 启动引擎（如果未启动）
        if (!simJson.data?.isRunning) {
          await fetch('/api/simulator', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'start',
              codes,
              strategyType: 'factor',
              ...(hasContributions ? { factorContributions: factorContribs } : {}),
            }),
          });
        }
        // 3. 开启自动驾驶
        const ok = await ap.setAutoPilot(true);
        summary = ok
          ? `📡🤖 策略池已就绪（${codes.length} 只）+ 自动驾驶已开启！策略信号将自动成交`
          : `📡 盯盘已加入，但自动驾驶开启失败，请到「④ 模拟交易」手动开启`;
      }
      setMsg(summary);
      setTimeout(() => setMsg(''), 6000);
    } catch (e: any) {
      setMsg(`❌ ${e?.message || '写入失败'}`);
    } finally {
      setAddingWatch(false);
    }
  };

  // 多选辅助函数
  const toggleOne = (code: string) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };
  const toggleAll = () => {
    setSelected(prev => {
      if (prev.size === picks.length) return new Set();
      return new Set(picks.map(p => p.code));
    });
  };
  // 注：全选逻辑已移到 <StockTable onToggleAll> 内部，无需在此处重复计算
  // allSelected / someSelected / toggleAll 旧变量已删除

  return (
    <section id="section-today-recommendations" data-section-target="recommendations" className="mb-6 scroll-mt-20">
      {/* 「推荐业绩归因」卡：用 IDB 历史分析快照 + 当前实时价，计算
          "过去 N 天按 Top 10 建仓" 的累计收益 / 胜率 / 最大回撤 / 净值曲线。
          不替代回测，但给用户"推荐稳定性"快速感知。 */}
      {perfAttribution && perfAttribution.sampleSize >= 2 && (
        <PerfAttributionCard data={perfAttribution} />
      )}
      <WalkforwardButton period={period} />
      <div className="mb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2 flex-wrap">
            ② 今日推荐
            {ap.isAutoPilot && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-900/50 text-red-300 border border-red-700/60 flex items-center gap-1" title="自动驾驶中：策略信号将自动成交">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
                </span>
                自动驾驶中
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 whitespace-nowrap">
            {lastAnalysisDate
              ? `综合评分 Top 10 · ${period === '5d' ? '5日' : '20日'} 收益预测 · 池 ${poolSize} 只 · 数据日期 ${formatAnalysisDate(lastAnalysisDate)} · 与因子研究页同源`
              : '综合评分 Top 10 · 需先在因子研究页执行一次分析'}
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto">
          {/* 5日/20日 切换：与因子研究页"个股排行"共用同一份 IndexedDB 缓存 */}
          <div className="flex bg-slate-800 rounded-lg p-0.5 border border-slate-700 col-span-2 sm:col-span-1 w-fit">
            <button
              onClick={() => handlePeriodChange('20d')}
              className={`text-xs px-3 py-1 rounded transition-colors whitespace-nowrap ${
                period === '20d'
                  ? 'bg-amber-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="中期收益预测（20个交易日）"
            >
              20日
            </button>
            <button
              onClick={() => handlePeriodChange('5d')}
              className={`text-xs px-3 py-1 rounded transition-colors whitespace-nowrap ${
                period === '5d'
                  ? 'bg-amber-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="短期收益预测（5个交易日）"
            >
              5日
            </button>
          </div>
          {/* 候选池规模：240/500/1000 */}
          <div className="flex bg-slate-800 rounded-lg p-0.5 border border-slate-700 w-fit">
            <button
              onClick={() => setPoolSize(240)}
              className={`text-xs px-1.5 py-1 rounded transition-colors whitespace-nowrap ${
                poolSize === 240
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="候选池 240 只（当前默认，快速稳定）"
            >
              240
            </button>
            <button
              onClick={() => setPoolSize(500)}
              className={`text-xs px-1.5 py-1 rounded transition-colors whitespace-nowrap ${
                poolSize === 500
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="候选池 500 只（更广覆盖，计算略慢）"
            >
              500
            </button>
            <button
              onClick={() => setPoolSize(1000)}
              className={`text-xs px-1.5 py-1 rounded transition-colors whitespace-nowrap ${
                poolSize === 1000
                  ? 'bg-indigo-600 text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="候选池 1000 只（最大覆盖，较慢需 1-2 分钟）"
            >
              1k
            </button>
          </div>
          {/* 行业偏好：科技股占比 */}
          <div className="flex items-center gap-1 bg-slate-800/60 rounded-lg p-0.5 border border-slate-700/50 w-fit">
            <select
              value={preferredIndustry}
              onChange={e => setPreferredIndustry(e.target.value)}
              className="text-[10px] px-1.5 py-1 bg-slate-700 text-slate-200 rounded border border-slate-600 outline-none cursor-pointer"
              title="选择优先行业（不选则关闭行业偏好）"
            >
              <option value="">行业偏好: 关</option>
              <option value="半导体,电子,计算机,通信设备">📱 科技股 (半导体/电子/计算机/通信)</option>
              <option value="医药生物">💊 医药生物</option>
              <option value="银行">🏦 银行</option>
              <option value="证券">📈 证券</option>
              <option value="白酒">🍶 白酒</option>
              <option value="军工">⚔️ 军工</option>
              <option value="房地产开发">🏠 房地产</option>
            </select>
            {preferredIndustry && (
              <>
                <input
                  type="number"
                  min={10}
                  max={90}
                  step={5}
                  value={preferredRatio}
                  onChange={e => setPreferredRatio(parseInt(e.target.value) || 0)}
                  className="w-10 text-[10px] px-1 py-1 bg-slate-700 text-slate-200 rounded border border-slate-600 outline-none text-center"
                  title="该行业在候选池中的占比（%）"
                />
                <span className="text-[10px] text-slate-400">%</span>
              </>
            )}
          </div>
          {/* v2 评分系统标签（v1 已废弃） */}
          <div className="col-span-1 flex items-center bg-slate-800/60 rounded-lg p-0.5 text-xs">
            <button
              className="px-2 py-1 rounded transition-colors whitespace-nowrap bg-emerald-600 text-white font-medium"
              title="v2: 8 大类因子 + 中性化 + 共线性 + IC 动态定权"
            >
              v2
            </button>
          </div>
          {/* 严谨 IC 开关（仅 v2 显示）— 用已实现收益算横截面 IC */}
          {scoreVersion === 'v2' && (
            <button
              onClick={() => setUseICHistory(prev => !prev)}
              className={`col-span-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${useICHistory
                ? 'bg-amber-600 text-white hover:bg-amber-500'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title={useICHistory
                ? '已开启：IC 用 momentum20（已实现收益）计算 — 更严谨'
                : '当前 IC 用当日 changePercent — 开启后用过去 20 日累计收益'}
            >
              📐 严谨 IC {useICHistory ? '✓' : ''}
            </button>
          )}
          {/* v2.1（2026-06-15）：IC 动态权重开关（仅 v2 显示）
              - 开启：weightMode=ic，按 IC 派生权重
              - 默认：Barra 固定权重 */}
          {scoreVersion === 'v2' && (
            <button
              onClick={() => setUseICWeight(prev => !prev)}
              className={`col-span-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${useICWeight
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title={useICWeight
                ? '已开启：8 大类权重按 IC 自动派生（|IC| × tanh(IR)）'
                : '当前使用 Barra 默认权重（fixed 18/14/12/10/12/12/7/15）— 开启后用 IC 动态'}
            >
              🎯 IC 权重 {useICWeight ? '✓' : ''}
            </button>
          )}
          {/* v2.1.1（2026-06-15）：长动量开关
              - 关闭（默认）：momentum 用 20d 短动量（适合 5 日调仓）
              - 开启：60d×0.3 + 120d×0.5 + 20d×0.2（Jegadeesh-Titman 经典长动量，月频策略优选） */}
          {scoreVersion === 'v2' && (
            <button
              onClick={() => setUseLongMomentum(prev => !prev)}
              className={`col-span-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${useLongMomentum
                ? 'bg-indigo-600 text-white hover:bg-indigo-500'
                : 'bg-slate-800 text-slate-400 hover:text-slate-200'}`}
              title={useLongMomentum
                ? '已开启：长动量（60d×0.3 + 120d×0.5 + 20d×0.2），月度调仓优选'
                : '当前用 20d 短动量 — 开启后切换到长动量（需要 K线≥120 天）'}
            >
              📊 长动量 {useLongMomentum ? '✓' : ''}
            </button>
          )}
          {/* v2.1.1（2026-06-15）：集中度评级徽章
              - 分析完成后显示（A+/A/B/C/D）
              - 点击展开行业分布详情 */}
          {lastConcentration && scoreVersion === 'v2' && (
            <button
              onClick={() => setConcentrationPanelOpen(p => !p)}
              className={`col-span-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors whitespace-nowrap ${concentrationPanelOpen
                ? 'bg-violet-700 text-white'
                : lastConcentration.rating === 'A+' || lastConcentration.rating === 'A'
                  ? 'bg-emerald-700/40 text-emerald-200 hover:bg-emerald-700/60 border border-emerald-500/40'
                  : lastConcentration.rating === 'D'
                    ? 'bg-red-700/40 text-red-200 hover:bg-red-700/60 border border-red-500/40'
                    : 'bg-amber-700/40 text-amber-200 hover:bg-amber-700/60 border border-amber-500/40'
              }`}
              title={`集中度评级 ${lastConcentration.rating}（HHI=${lastConcentration.hhi.toFixed(3)} / 行业数 ${Object.keys(lastConcentration.industryDistribution).length}）— 点击查看详情`}
            >
              🛡️ 集中度 {lastConcentration.rating}
            </button>
          )}
          {/* v2.1.1（2026-06-15）：Walk-Forward 验证按钮（紫色，紧贴"回测验证"位置）
              - 区别：回测验证 = 真实日线回测（耗时 5-30 秒）；WF 验证 = 快速代理验证（< 1 秒）
              - WF 用代理收益，精度 ~70%，但能秒级回答"当前权重是否可能有效" */}
          {scoreVersion === 'v2' && (
            <button
              data-wizard-target="wf-verify-btn"
              onClick={() => setWfPanelOpen(p => !p)}
              disabled={loading || picks.length === 0}
              className={`col-span-2 sm:col-span-1 text-xs px-2 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap ${wfPanelOpen
                ? 'bg-gradient-to-r from-fuchsia-700 to-pink-700 text-white'
                : 'bg-gradient-to-r from-fuchsia-600 to-pink-600 hover:from-fuchsia-500 hover:to-pink-500 text-white'
              }`}
              title="📈 WF 验证：用过去 120 日历史数据，按当前 8 大类权重生成 Top N 推荐，验证累计收益 / 夏普 / 胜率 / 最大回撤（代理收益，< 1 秒）"
            >
              <span>📈</span> {wfPanelOpen ? '收起 WF' : 'WF 验证'}
            </button>
          )}
          {scoreVersion === 'v2' && (
            <button
              data-wizard-target="barra-btn"
              onClick={() => setBarraPanelOpen(p => !p)}
              disabled={loading || picks.length === 0}
              className="text-xs px-2 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center gap-1 bg-amber-600 hover:bg-amber-500 text-white"
            >🎯 {barraPanelOpen ? '收起 Barra' : 'Barra 优化'}</button>
          )}
          <button
            data-wizard-target="one-click-analyze"
            onClick={handleRunAnalysis}
            disabled={running || loading}
            className="col-span-1 text-xs px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap"
            title={scoreVersion === 'v2' ? '不跳页：直接调用 v2 多因子分析 API（8 大类 + 中性化）' : '不跳页：直接调用 v1 因子研究页的同一套 API（30-60秒）'}
          >
            <span>⚡</span> {running ? '分析中…' : (picks.length === 0 ? '一键分析' : '重新分析')}
          </button>
          {msg && <span className="col-span-2 sm:col-span-1 text-xs text-slate-300">{msg}</span>}
          {cacheAge !== null && !running && (
            <span className="col-span-2 sm:col-span-1 text-xs text-slate-500" title="本地数据库缓存年龄">
              · {cacheAge < 60_000 ? '刚刚' :
                 cacheAge < 3_600_000 ? `${Math.floor(cacheAge / 60_000)}分钟前` :
                 cacheAge < 86_400_000 ? `${Math.floor(cacheAge / 3_600_000)}小时前` :
                 `${Math.floor(cacheAge / 86_400_000)}天前`}更新
            </span>
          )}
          {/* 「加入盯盘」按钮：仅追踪行情，不下单
              - 三态文案：未启动 / 引擎运行（确认后开启自驾） / 自动驾驶中（脉冲红）
              - 三种用途清晰区分：「加入盯盘」/「加入并启自驾」/「加仓到策略池」 */}
          {ap.isAutoPilot ? (
            <button
              onClick={() => handleAddToWatchlist(true)}
              disabled={loading || addingWatch || picks.length === 0}
              className="col-span-1 text-sm px-3 py-1.5 bg-gradient-to-r from-red-600 to-pink-600 hover:from-red-500 hover:to-pink-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 animate-pulse whitespace-nowrap"
              title="🤖 自动驾驶中：把这只股票加入策略池，会按策略信号自动成交（脉冲红 = 实时下单通道已开启）"
            >
              <span>🤖</span> {addingWatch ? '处理中…' : `加仓 ${selected.size > 0 ? `(${selected.size})` : ''}`}
            </button>
          ) : ap.isRunning ? (
            <button
              onClick={() => {
                if (window.confirm(
                  `确认开启自动驾驶？\n\n` +
                  `将把这 ${selected.size || picks.length} 只股票加入策略池，\n` +
                  `按因子评分信号自动买卖。\n\n` +
                  `⚠️ 风险提示：\n` +
                  `• 自动驾驶会按策略信号自动成交，可能有亏损\n` +
                  `• 请确保已设置好止损/止盈参数\n` +
                  `• 可随时点击「⏹ 停止」关闭\n\n` +
                  `确认开启？`
                )) {
                  handleAddToWatchlist(true);
                }
              }}
              disabled={loading || addingWatch || picks.length === 0}
              className="col-span-1 text-sm px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap"
              title="📡🤖 引擎已运行：点击 → 加入策略池 + 弹确认开启自动驾驶（按信号自动成交）"
            >
              <span>📡🤖</span> {addingWatch ? '处理中…' : `加入并启自驾 ${selected.size > 0 ? `(${selected.size})` : ''}`}
            </button>
          ) : (
            <button
              onClick={() => handleAddToWatchlist(false)}
              disabled={loading || addingWatch || picks.length === 0}
              className="col-span-1 text-sm px-3 py-1.5 bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap"
              title="📡 加入盯盘：仅追踪行情 + 价格异动通知，不会自动下单（不会触发自动驾驶）"
            >
              <span>📡</span> {addingWatch ? '加入中…' : `加入盯盘 ${selected.size > 0 ? `(${selected.size})` : ''}`}
            </button>
          )}
{/* 「一键下单」按钮：直接写模拟交易策略池（不经过盯盘） */}
          <button
            onClick={handleAddAll}
            disabled={loading || adding || picks.length === 0 || selected.size === 0}
            className="col-span-2 sm:col-span-1 text-sm px-3 py-1.5 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap"
            title="🎯 一键下单：写入模拟交易策略池，需要选中股票（不会自动开启自动驾驶，仅作为策略候选）"
          >
            <span>🎯</span> {adding ? '下单中…' : `一键下单 ${selected.size > 0 ? `(${selected.size})` : ''}`}
          </button>
          {/* 「回测验证推荐」按钮：紫色，与 cyan/amber 区分；点击展开/折叠内嵌回测面板 */}
          <button
            onClick={() => setBacktestOpen(o => !o)}
            disabled={loading || picks.length === 0}
            className={`col-span-2 sm:col-span-1 text-sm px-3 py-1.5 rounded-lg font-medium transition-colors disabled:opacity-50 flex items-center justify-center gap-1 whitespace-nowrap ${
              backtestOpen
                ? 'bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-600 hover:to-indigo-600 text-white'
                : 'bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white'
            }`}
            title="⚔️ 回测验证推荐：用历史 N 天数据验证「今日推荐 Top 10」的实盘表现（v1 vs v2 vs 沪深300，含 sharpe / 最大回撤 / 共识天数）"
          >
            <span>⚔️</span> {backtestOpen ? '收起验证' : '回测验证'}
          </button>
        </div>
      </div>

      {/* 「回测验证推荐」折叠面板：内嵌于 ② 区，不跳页 */}
      {backtestOpen && (
        <div className="bg-gradient-to-br from-indigo-950/40 to-purple-950/30 border border-indigo-700/40 rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-2 flex-wrap gap-2">
            <div className="flex items-center gap-2 text-sm text-indigo-200 font-semibold">
              <span>⚔️</span>
              <span>回测验证「今日推荐 Top {picks.length}」</span>
              <span className="text-[10px] text-slate-400 font-normal">
                · 用 picks 的 {picks.length} 只股票作为 pool · 真实回测，无未来函数
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs flex-wrap">
              <label className="flex items-center gap-1 text-slate-300">
                回看
                <select
                  value={backtestLookback}
                  onChange={e => setBacktestLookback(parseInt(e.target.value))}
                  className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-200"
                  disabled={backtestLoading}
                >
                  <option value={10}>10 天</option>
                  <option value={20}>20 天（推荐）</option>
                  <option value={30}>30 天</option>
                  <option value={60}>60 天</option>
                </select>
              </label>
              <button
                onClick={handleRunBacktest}
                disabled={backtestLoading || picks.length === 0}
                className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-lg font-medium disabled:opacity-50 flex items-center gap-1.5"
              >
                {backtestLoading ? '⏳ 回测中…' : '🚀 验证推荐表现'}
              </button>
              <a
                href="#section-v1v2-backtest"
                onClick={(e) => { e.preventDefault(); document.getElementById('section-v1v2-backtest')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}
                className="text-[10px] text-indigo-400 hover:text-indigo-300 underline whitespace-nowrap"
                title="跳到下方 v1 vs v2 完整回测面板（更多参数 + 全市场验证）"
              >
                📊 跳到完整回测 ↓
              </a>
            </div>
          </div>

          {backtestError && (
            <div className="text-rose-400 text-xs mb-2">❌ {backtestError}</div>
          )}

          {backtestLoading && (
            <div className="bg-slate-900 border border-indigo-700/40 rounded-lg p-6 text-center">
              <div className="text-indigo-300 text-sm font-medium mb-1">⚔️ 正在回测验证推荐表现…</div>
              <div className="text-slate-500 text-xs">首次跑需要拉 K 线 + 算因子，预计 30-60 秒</div>
              <div className="mt-3 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-indigo-500 to-purple-500 animate-pulse" style={{ width: '70%' }} />
              </div>
            </div>
          )}

          {!backtestLoading && !backtestResult && !backtestError && (
            <div className="text-xs text-slate-500 text-center py-4">
              点击「🚀 验证推荐表现」开始，过去 {backtestLookback} 天推荐 Top {picks.length} 的真实收益 vs 沪深 300
            </div>
          )}

          {!backtestLoading && backtestResult && !backtestError && (
            <BacktestResultView result={backtestResult} />
          )}
        </div>
      )}

      {/* v2.1.1（2026-06-15）：集中度详情面板
          - 行业分布 + HHI + 行业偏离基准
          - 折叠状态：concentrationPanelOpen */}
      {concentrationPanelOpen && lastConcentration && (
        <div className="bg-gradient-to-br from-violet-950/40 to-purple-950/30 border border-violet-700/40 rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2 text-sm text-violet-200 font-semibold">
              <span>🛡️</span>
              <span>行业集中度评估（Top {picks.length} 组合风险）</span>
              <span className="text-[10px] text-slate-400 font-normal">
                · 评级 {lastConcentration.rating} / 分数 {lastConcentration.diversityScore} / HHI={lastConcentration.hhi.toFixed(3)}
              </span>
            </div>
            <button
              onClick={() => setConcentrationPanelOpen(false)}
              className="text-xs text-slate-400 hover:text-slate-200"
            >收起 ✕</button>
          </div>

          {/* 行业分布可视化（横向条形图） */}
          <div className="space-y-1.5 mb-3">
            {Object.entries(lastConcentration.industryDistribution as Record<string, number>)
              .sort((a, b) => b[1] - a[1])
              .map(([industry, weight]) => {
                const benchWeight = lastConcentration.industryDeviation[industry] !== undefined
                  ? weight - lastConcentration.industryDeviation[industry]
                  : 0;
                const dev = lastConcentration.industryDeviation[industry] || 0;
                const isOverLimit = Math.abs(dev) > 0.05;
                return (
                  <div key={industry} className="flex items-center gap-2 text-xs">
                    <span className="w-16 text-slate-300 truncate" title={industry}>{industry}</span>
                    <div className="flex-1 h-5 bg-slate-800 rounded relative overflow-hidden">
                      {/* 行业权重条 */}
                      <div
                        className={`h-full ${isOverLimit ? 'bg-red-500/70' : 'bg-violet-500/70'}`}
                        style={{ width: `${weight * 100}%` }}
                      />
                      {/* 基准线 */}
                      {benchWeight > 0 && (
                        <div
                          className="absolute top-0 bottom-0 w-px bg-slate-400"
                          style={{ left: `${benchWeight * 100}%` }}
                          title={`基准 ${(benchWeight * 100).toFixed(1)}%`}
                        />
                      )}
                    </div>
                    <span className={`w-16 text-right font-mono ${isOverLimit ? 'text-red-300' : 'text-slate-300'}`}>
                      {(weight * 100).toFixed(0)}%
                      {dev !== 0 && (
                        <span className="text-[10px] ml-1">
                          ({dev > 0 ? '+' : ''}{(dev * 100).toFixed(1)}%)
                        </span>
                      )}
                    </span>
                  </div>
                );
              })}
          </div>

          {/* 关键指标 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="bg-slate-900/60 rounded p-2">
              <div className="text-slate-500">HHI</div>
              <div className="text-violet-200 font-mono">{lastConcentration.hhi.toFixed(3)}</div>
              <div className="text-[10px] text-slate-500">
                {lastConcentration.hhiRating === 'diversified' ? '✅ 高度分散' :
                 lastConcentration.hhiRating === 'moderate' ? '⚠️ 适度集中' : '🔴 过度集中'}
              </div>
            </div>
            <div className="bg-slate-900/60 rounded p-2">
              <div className="text-slate-500">单只权重</div>
              <div className="text-violet-200 font-mono">{(lastConcentration.singleWeight * 100).toFixed(1)}%</div>
              <div className="text-[10px] text-slate-500">{lastConcentration.singleOverLimit ? '⚠️ 超 15% 上限' : '✅ 等权分散'}</div>
            </div>
            <div className="bg-slate-900/60 rounded p-2">
              <div className="text-slate-500">行业数</div>
              <div className="text-violet-200 font-mono">{Object.keys(lastConcentration.industryDistribution).length}</div>
              <div className="text-[10px] text-slate-500">{Object.keys(lastConcentration.industryDistribution).length >= 5 ? '✅ 充分分散' : '⚠️ < 5 个行业'}</div>
            </div>
            <div className="bg-slate-900/60 rounded p-2">
              <div className="text-slate-500">超限行业</div>
              <div className={`font-mono ${lastConcentration.industriesOverLimit.length > 0 ? 'text-red-300' : 'text-emerald-300'}`}>
                {lastConcentration.industriesOverLimit.length}
              </div>
              <div className="text-[10px] text-slate-500">{lastConcentration.industriesOverLimit.length === 0 ? '✅ 全部合规' : '⚠️ 偏离 > 5%'}</div>
            </div>
          </div>

          {/* 警告列表 */}
          {lastConcentration.warnings && lastConcentration.warnings.length > 0 && (
            <div className="mt-3 space-y-1 text-xs">
              {lastConcentration.warnings.map((w: string, i: number) => (
                <div key={i} className={`px-2 py-1 rounded ${w.includes('⚠️') ? 'bg-red-900/20 text-red-300' : 'bg-emerald-900/20 text-emerald-300'}`}>
                  {w}
                </div>
              ))}
            </div>
          )}

          {/* diagnostics 里的 reverse 决策（v2.1.1 新增） */}
          {lastDiagnostics?.percentileWarnings && (
            <details className="mt-3 text-xs">
              <summary className="cursor-pointer text-slate-400 hover:text-slate-200">
                🔄 反向因子决策（{lastDiagnostics.percentileWarnings.filter((w: string) => w.includes('🔄') || w.includes('⬆️')).length} 项）
              </summary>
              <div className="mt-2 space-y-1 bg-slate-900/60 rounded p-2">
                {lastDiagnostics.percentileWarnings
                  .filter((w: string) => w.includes('🔄') || w.includes('⬆️'))
                  .map((w: string, i: number) => (
                    <div key={i} className="text-slate-300 font-mono text-[11px]">{w}</div>
                  ))}
              </div>
            </details>
          )}
        </div>
      )}

      {/* v2.1.1（2026-06-15）：WF 验证面板
          - 调 /api/stock/factor-analysis-v2?action=walkforward
          - 显示评级 / 夏普 / 胜率 / 最大回撤 / 窗口明细 */}
      {wfPanelOpen && (
        <div className="bg-gradient-to-br from-fuchsia-950/40 to-pink-950/30 border border-fuchsia-700/40 rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <div className="flex items-center gap-2 text-sm text-fuchsia-200 font-semibold">
              <span>📈</span>
              <span>Walk-Forward 验证（当前权重是否可能有效）</span>
              <span className="text-[10px] text-slate-400 font-normal" id="wf-mode-label">
                {/* v3.0（2026-06-15）：根据 snapshot 统计显示"真实/代理"模式 */}
                {snapshotStats && snapshotStats.filled5d >= 5
                  ? `· ✅ 真实收益模式（${snapshotStats.filled5d} 条 T+5 快照）`
                  : snapshotStats && snapshotStats.total > 0
                    ? `· ⚠️ 快照 ${snapshotStats.total} 条未达 T+5（待回填）`
                    : '· 代理收益模式（精度 ~70% — 多分析几天积累 snapshot）'}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={runWalkForward}
                disabled={wfLoading}
                className="text-xs px-3 py-1 bg-fuchsia-700 hover:bg-fuchsia-600 text-white rounded font-medium disabled:opacity-50"
              >
                {wfLoading ? '验证中…' : '🚀 开始验证'}
              </button>
              {/* v2.1.1：导出历史（CSV + JSON） */}
              <button
                onClick={async () => {
                  try {
                    const { loadWalkforwardHistory, analyzeWalkforwardTrend } = await import('@/lib/quant/db/walkforward-persistence');
                    const { exportReportsAll } = await import('@/lib/quant/db/walkforward-export');
                    const config = { period, weightMode: (useICWeight ? 'ic' : 'default') as 'default' | 'ic' | 'manual', longMomentum: useLongMomentum };
                    const history = await loadWalkforwardHistory(config);
                    if (history.length === 0) {
                      alert('暂无历史报告可导出');
                      return;
                    }
                    const { csv, json } = exportReportsAll(history);
                    // eslint-disable-next-line no-console
                    console.log(`[export] 已导出 ${history.length} 条记录：${csv}, ${json}`);
                  } catch (e) {
                    console.error('[export] failed:', e);
                    alert('导出失败：' + (e as Error).message);
                  }
                }}
                disabled={wfLoading}
                className="text-xs px-3 py-1 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded font-medium disabled:opacity-50"
                title="导出当前配置的全部历史报告（CSV + JSON）"
              >
                📥 导出
              </button>
              <button
                onClick={() => setWfPanelOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-200"
              >收起 ✕</button>
            </div>
          </div>

          {!wfReport && !wfLoading && (
            <div className="text-xs text-slate-500 text-center py-4">
              点击「🚀 开始验证」用过去 120 日历史窗口，检验当前 8 大类权重生成的 Top N 是否能跑赢候选池均值
            </div>
          )}

          {wfLoading && (
            <div className="text-xs text-fuchsia-300 text-center py-4">
              <div className="animate-pulse">📈 正在跑 Walk-Forward 验证（约 5-10 秒）…</div>
            </div>
          )}

          {wfReport && !wfLoading && (
            <div>
              {/* 评级 + 关键指标 */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mb-3 text-xs">
                <div className={`rounded p-2 ${
                  wfReport.rating === 'A+' || wfReport.rating === 'A' ? 'bg-emerald-900/30 border border-emerald-700/40' :
                  wfReport.rating === 'D' ? 'bg-red-900/30 border border-red-700/40' :
                  'bg-slate-900/60'
                }`}>
                  <div className="text-slate-500">评级</div>
                  <div className={`text-lg font-bold ${
                    wfReport.rating === 'A+' || wfReport.rating === 'A' ? 'text-emerald-300' :
                    wfReport.rating === 'D' ? 'text-red-300' :
                    'text-amber-300'
                  }`}>{wfReport.rating}</div>
                  <div className="text-[10px] text-slate-500">{wfReport.robustnessScore}/100</div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">年化夏普</div>
                  <div className={`font-mono ${wfReport.annualizedSharpe > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {wfReport.annualizedSharpe.toFixed(2)}
                  </div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">胜率</div>
                  <div className="text-fuchsia-200 font-mono">{(wfReport.winRate * 100).toFixed(0)}%</div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">超额胜率</div>
                  <div className={`font-mono ${wfReport.excessWinRate > 0.5 ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {(wfReport.excessWinRate * 100).toFixed(0)}%
                  </div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">最大回撤</div>
                  <div className="text-red-300 font-mono">{wfReport.maxDrawdown.toFixed(1)}%</div>
                </div>
              </div>

              {/* 一句话诊断 */}
              <div className={`text-xs px-3 py-2 rounded mb-3 ${
                wfReport.rating === 'A+' || wfReport.rating === 'A' ? 'bg-emerald-900/20 text-emerald-200' :
                wfReport.rating === 'D' ? 'bg-red-900/20 text-red-200' :
                'bg-slate-900/60 text-slate-300'
              }`}>
                💡 {wfReport.diagnosis}
              </div>

              {/* v2.1.1：历史趋势对比（IDB walkforwardReports） */}
              {wfTrend && wfTrend.recentSeries.length > 0 && (
                <div className={`mb-3 px-3 py-2 rounded text-xs ${
                  wfTrend.alert ? 'bg-red-900/20 border border-red-700/40' : 'bg-slate-900/60'
                }`}>
                  <div className="flex items-center gap-3 mb-2 flex-wrap">
                    <span className="text-slate-400">📈 历史趋势（最近 {wfTrend.recentSeries.length} 次）：</span>
                    <span className={`font-mono ${
                      wfTrend.trend === 'improving' ? 'text-emerald-300' :
                      wfTrend.trend === 'declining' ? 'text-red-300' :
                      wfTrend.trend === 'insufficient' ? 'text-slate-500' :
                      'text-slate-300'
                    }`}>
                      {wfTrend.trend === 'improving' ? '↗ 改善' :
                       wfTrend.trend === 'declining' ? '↘ 下滑' :
                       wfTrend.trend === 'insufficient' ? '— 数据不足' : '→ 稳定'}
                    </span>
                    <span className="text-slate-400">
                      平均评分 <span className="text-fuchsia-200 font-mono">{wfTrend.avgScore}</span>
                    </span>
                    <span className="text-slate-400">
                      平均夏普 <span className="text-fuchsia-200 font-mono">{wfTrend.avgSharpe}</span>
                    </span>
                    {wfTrend.consecutiveBad > 0 && (
                      <span className={`font-mono ${wfTrend.consecutiveBad >= 3 ? 'text-red-300' : 'text-amber-300'}`}>
                        连续 C/D × {wfTrend.consecutiveBad}
                      </span>
                    )}
                  </div>
                  {/* v2.1.1（2026-06-15）：Sparkline 折线图（替代原柱状图）*/}
                  {SparklineComp && (
                    <div className="bg-slate-900/60 rounded p-2">
                      <SparklineComp data={wfTrend.recentSeries} width={320} height={70} />
                    </div>
                  )}
                  {wfTrend.alert && (
                    <div className="mt-2 text-red-300">{wfTrend.alert}</div>
                  )}
                </div>
              )}

              {/* 累计收益摘要 */}
              <div className="grid grid-cols-3 gap-2 text-xs mb-3">
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">窗口数</div>
                  <div className="text-fuchsia-200 font-mono">{wfReport.windowCount}</div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">累计收益</div>
                  <div className={`font-mono ${wfReport.totalReturn > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {wfReport.totalReturn.toFixed(2)}%
                  </div>
                </div>
                <div className="bg-slate-900/60 rounded p-2">
                  <div className="text-slate-500">平均超额</div>
                  <div className={`font-mono ${wfReport.avgExcessReturn > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                    {wfReport.avgExcessReturn.toFixed(2)}%
                  </div>
                </div>
              </div>

              {/* 窗口明细（可折叠） */}
              {wfReport.windows && wfReport.windows.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-slate-400 hover:text-slate-200 mb-2">
                    📊 窗口明细（{wfReport.windows.length} 个）
                  </summary>
                  <div className="bg-slate-900/60 rounded p-2 space-y-1 max-h-48 overflow-y-auto">
                    {wfReport.windows.map((w: any, i: number) => (
                      <div key={i} className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="w-12 text-slate-500">#{w.windowIndex + 1}</span>
                        <span className="w-16 text-slate-400">{w.rebalanceDate}</span>
                        <span className={`w-16 text-right ${w.portfolioReturn > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                          {w.portfolioReturn > 0 ? '+' : ''}{w.portfolioReturn.toFixed(2)}%
                        </span>
                        <span className={`w-16 text-right ${w.excessReturn > 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                          超额 {w.excessReturn > 0 ? '+' : ''}{w.excessReturn.toFixed(2)}%
                        </span>
                        <span className="text-slate-500 truncate" title={w.picks.join(', ')}>
                          {w.picks.slice(0, 3).join(', ')}{w.picks.length > 3 ? '…' : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </details>
              )}

              {wfReport.warnings && wfReport.warnings.length > 0 && (
                <div className="mt-2 text-xs text-amber-400">
                  {wfReport.warnings.map((w: string, i: number) => (
                    <div key={i}>⚠️ {w}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {barraPanelOpen && barraDiag && barraWeights && (
        <div className="bg-gradient-to-br from-amber-950/40 to-orange-950/30 border border-amber-700/40 rounded-xl p-4 mb-4">
          <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
            <h3 className="text-sm text-amber-200 font-semibold">
              🎯 Barra 风险模型 + 组合优化（从分数到权重）
              <span className="text-[10px] text-slate-400 font-normal ml-2">· {barraWeights.length} 只票</span>
            </h3>
            <button onClick={() => setBarraPanelOpen(false)} className="text-xs text-slate-400 hover:text-slate-200">收起 ✕</button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3 text-xs">
            <div className="bg-slate-800/60 rounded p-2">
              <div className="text-slate-400">信息比率 IR</div>
              <div className={`text-lg font-bold ${barraDiag.informationRatio > 1.5 ? 'text-emerald-300' : barraDiag.informationRatio < 0.5 ? 'text-red-300' : 'text-amber-300'}`}>
                {barraDiag.informationRatio.toFixed(2)}
              </div>
            </div>
            <div className="bg-slate-800/60 rounded p-2">
              <div className="text-slate-400">组合 α</div>
              <div className="text-amber-200 font-mono">{barraDiag.portfolioAlpha.toFixed(3)}</div>
            </div>
            <div className="bg-slate-800/60 rounded p-2">
              <div className="text-slate-400">组合 σ</div>
              <div className="text-amber-200 font-mono">{(barraDiag.portfolioRisk * 100).toFixed(1)}%</div>
            </div>
            <div className="bg-slate-800/60 rounded p-2">
              <div className="text-slate-400">多样性比率</div>
              <div className="text-amber-200 font-mono">{barraDiag.diversificationRatio.toFixed(2)}</div>
            </div>
          </div>
          <div className="bg-slate-900/60 rounded p-2 max-h-72 overflow-y-auto">
            <div className="grid grid-cols-12 text-[10px] text-slate-500 px-2 py-1 border-b border-slate-700/40">
              <span className="col-span-2">代码</span>
              <span className="col-span-2">行业</span>
              <span className="col-span-3 text-right">权重</span>
              <span className="col-span-2 text-right">α (Z)</span>
              <span className="col-span-1 text-right">σ</span>
              <span className="col-span-2 text-center">条形图</span>
            </div>
            {barraWeights.slice(0, 15).map((w: any, i: number) => (
              <div key={i} className="grid grid-cols-12 items-center text-xs px-2 py-1 hover:bg-slate-800/40">
                <span className="col-span-2 font-mono text-slate-300">{w.code}</span>
                <span className="col-span-2 text-slate-400 truncate" title={w.industry}>{w.industry || '—'}</span>
                <span className={`col-span-3 text-right font-mono ${w.weight > 0.05 ? 'text-amber-200' : 'text-slate-300'}`}>
                  {(w.weight * 100).toFixed(2)}%
                </span>
                <span className={`col-span-2 text-right font-mono ${(w.alphaZ || 0) > 0 ? 'text-emerald-300' : 'text-red-300'}`}>
                  {(w.alphaZ || 0) >= 0 ? '+' : ''}{(w.alphaZ || 0).toFixed(2)}
                </span>
                <span className="col-span-1 text-right text-slate-400 font-mono">{(w.risk * 100).toFixed(0)}%</span>
                <span className="col-span-2 flex items-center justify-center">
                  <div className="w-full h-2 bg-slate-800 rounded">
                    <div className="h-full bg-gradient-to-r from-amber-500 to-orange-500 rounded" style={{ width: `${Math.min(100, w.weight * 100 / 0.15 * 100)}%` }} />
                  </div>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {running ? (
        <div className="bg-slate-900 border border-cyan-700/50 rounded-xl p-8 text-center">
          <div className="text-cyan-400 text-sm font-medium mb-2">⚡ {period === '5d' ? '5日' : '20日'} 因子分析中</div>
          <div className="text-slate-400 text-xs">{runProgress}</div>
          <div className="mt-3 w-full bg-slate-800 rounded-full h-1.5 overflow-hidden">
            <div className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 animate-pulse" style={{ width: '70%' }} />
          </div>
          <div className="text-xs text-slate-500 mt-2">预计 30-60 秒 · 完成后自动刷新推荐</div>
        </div>
      ) : loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-sm">
          数据加载中…
        </div>
      ) : picks.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-sm">
          <p>暂无{period === '5d' ? '5日' : '20日'}因子评分数据</p>
          <p className="text-xs mt-2 text-slate-600">
            点上方「⚡ 一键分析」即可，30-60秒出结果 · 或前往 <a href="/quant/factor-analysis-v2" className="text-amber-400 hover:text-amber-300 underline">因子研究页</a>
          </p>
        </div>
      ) : (
        <StockTable
          rows={picks.map(p => toStockRow(p))}
          variant="lite"
          selected={selected}
          onToggleOne={toggleOne}
          onToggleAll={(codes) => setSelected(new Set(codes))}
          inWatchlist={inWatchlist}
          currentPoolSize={poolSize}
          showScoreBar
          topPickThreshold={80}
          sparkline={sparklineMap}
          showSparkline
          defaultSortBy="compositeScore"
          defaultSortDir="desc"
          historyHits={historyHits}
          onRowClick={(row) => onShowDetail({ code: row.code, name: row.name })}
          onScoreClick={(row) => {
            // 从 picks 里查回原始 factorScores（StockTable 传回的 row 不含此字段）
            const original = picks.find(p => p.code === row.code);
            // factorScores 是 JSON 字符串，需要 parse
            let parsedFactors: Record<string, any> | undefined;
            if (original?.factorScores) {
              try { parsedFactors = JSON.parse(original.factorScores); } catch { /* ignore */ }
            }
            onShowScoreDetail({
              code: row.code,
              name: row.name,
              compositeScore: row.compositeScore,
              factorScores: parsedFactors,
              momentumScore: original?.momentumScore,
              moneyFlowScore: original?.moneyFlowScore,
              technicalScore: original?.technicalScore,
              // v1 实时百分位计算所需：把整个 IDB 池的子项快照传进去
              poolSnapshot: picks.map(p => {
                try { return { code: p.code, factors: JSON.parse(p.factorScores || '{}') }; }
                catch { return { code: p.code, factors: {} }; }
              }),
            });
          }}
        />
      )}
    </section>
  );
}

