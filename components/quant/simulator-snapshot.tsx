'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { toast } from 'sonner';
import { Download, Upload, AlertTriangle } from 'lucide-react';
import { ErrorBoundary } from '@/components/error-boundary';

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

// ==================== 持仓行（含迷你 sparkline + 加仓/减仓/清仓） ====================

interface PositionRowPos {
  code: string;
  name?: string;
  volume: number;
  avgCost: number;
  currentPrice: number;
  unrealizedPnL: number;
  unrealizedPnLPct: number;
}

function PositionRow({
  pos,
  acting,
  onOrder,
}: {
  pos: PositionRowPos;
  acting: boolean;
  onOrder: (code: string, direction: 'long' | 'short', volume: number) => Promise<void>;
}) {
  // 单行持仓的可调股数（A 股 100 整数倍，默认 100）
  const [vol, setVol] = useState<number>(100);
  // 当前实时价（用于估算金额）
  const price = pos.currentPrice;

  const incVol = () => setVol(v => Math.min(99_900, v + 100));   // 上限 999 手
  const decVol = () => setVol(v => Math.max(100, v - 100));

  const handleBuy = () => onOrder(pos.code, 'long', vol);
  const handleSell = () => onOrder(pos.code, 'short', vol);

  // 清仓：弹 confirm（沿用项目"具体数字"确认模式，避免误操作）
  const handleClear = () => {
    const ok = window.confirm(
      `🧹 确认清仓 ${pos.name || pos.code}？\n\n` +
      `当前持仓：${pos.volume} 股\n` +
      `最新价：¥${fmtPrice(price)}\n` +
      `持仓市值：¥${fmtMoney(price * pos.volume)}\n` +
      `浮盈/亏：${pos.unrealizedPnL >= 0 ? '+' : ''}¥${fmtMoney(Math.abs(pos.unrealizedPnL))}（${pos.unrealizedPnLPct >= 0 ? '+' : ''}${pos.unrealizedPnLPct.toFixed(2)}%）\n\n` +
      `将按市价卖出全部 ${pos.volume} 股，确认执行？`
    );
    if (!ok) return;
    onOrder(pos.code, 'short', pos.volume);
  };

  const sellExceedsHolding = vol > pos.volume;

  return (
    <div className={`bg-slate-950/40 border rounded-lg p-2.5 transition-all ${
      acting ? 'border-cyan-700/60 bg-cyan-950/20' : 'border-slate-800/60'
    }`}>
      {/* 上排：股票信息 + sparkline + 实时价/盈亏 */}
      <div className="flex items-center justify-between text-sm">
        <div className="flex-1 min-w-0">
          <div className="text-white font-medium truncate">{pos.name || pos.code}</div>
          <div className="text-xs text-slate-500">{pos.code} · {pos.volume} 股 · 成本 {fmtPrice(pos.avgCost)}</div>
        </div>
        <div className="w-20 mx-2 shrink-0">
          <MiniSparkline code={pos.code} />
        </div>
        <div className="text-right shrink-0">
          <div className="text-white font-semibold">{fmtPrice(pos.currentPrice)}</div>
          <div className={`text-xs font-bold flex items-center gap-1 justify-end ${pos.unrealizedPnL >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            <span>{pos.unrealizedPnL >= 0 ? '↑' : '↓'}</span>
            <span>{fmtMoney(Math.abs(pos.unrealizedPnL))}</span>
            <span className="text-[10px] opacity-80">({pos.unrealizedPnLPct >= 0 ? '+' : ''}{pos.unrealizedPnLPct.toFixed(2)}%)</span>
          </div>
        </div>
      </div>

      {/* 下排：股数步进器 + 买入/卖出/清仓 */}
      <div className="flex items-center gap-2 mt-2 pt-2 border-t border-slate-800/40">
        {/* 步进器 */}
        <div className="flex items-center bg-slate-900 border border-slate-700/60 rounded overflow-hidden h-6">
          <button
            onClick={decVol}
            disabled={acting || vol <= 100}
            className="w-7 h-6 text-slate-300 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none"
            title="减少 100 股"
            type="button"
          >
            −
          </button>
          <input
            type="number"
            value={vol}
            onChange={e => {
              const n = parseInt(e.target.value || '0', 10);
              if (isNaN(n)) { setVol(100); return; }
              // 强制 100 整数倍（向上取整）
              setVol(Math.max(100, Math.min(99_900, Math.ceil(n / 100) * 100)));
            }}
            disabled={acting}
            className="w-14 h-6 text-center text-xs bg-transparent text-slate-200 border-x border-slate-700/60 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
            step={100}
            min={100}
            max={99900}
            title="调整股数（100 整数倍）"
          />
          <button
            onClick={incVol}
            disabled={acting || vol >= 99_900}
            className="w-7 h-6 text-slate-300 hover:bg-slate-700 disabled:opacity-30 disabled:cursor-not-allowed text-sm leading-none"
            title="增加 100 股"
            type="button"
          >
            +
          </button>
        </div>
        <span className="text-[10px] text-slate-500 mr-0.5" title={`估算金额 ¥${(price * vol).toFixed(0)}`}>
          ¥{(price * vol / 1000).toFixed(1)}k
        </span>

        {/* 买入 */}
        <button
          onClick={handleBuy}
          disabled={acting}
          className="flex-1 h-6 text-[11px] font-medium rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-40 disabled:cursor-not-allowed text-white flex items-center justify-center gap-1"
          title={`按市价买入 ${vol} 股 ${pos.name || pos.code}（估算 ¥${(price * vol).toFixed(0)}）`}
          type="button"
        >
          {acting ? <span className="animate-pulse">⏳</span> : <>🟢 买入</>}
        </button>

        {/* 卖出 */}
        <button
          onClick={handleSell}
          disabled={acting || sellExceedsHolding}
          className={`flex-1 h-6 text-[11px] font-medium rounded text-white flex items-center justify-center gap-1 disabled:cursor-not-allowed ${
            sellExceedsHolding
              ? 'bg-slate-700 opacity-40'
              : 'bg-emerald-600 hover:bg-emerald-500'
          } ${acting ? 'opacity-40' : ''}`}
          title={sellExceedsHolding
            ? `持仓仅 ${pos.volume} 股，无法卖出 ${vol} 股`
            : `按市价卖出 ${vol} 股 ${pos.name || pos.code}`}
          type="button"
        >
          {acting ? <span className="animate-pulse">⏳</span> : <>🔴 卖出</>}
        </button>

        {/* 清仓 */}
        <button
          onClick={handleClear}
          disabled={acting}
          className="h-6 w-7 text-[11px] font-medium rounded bg-slate-700 hover:bg-slate-600 disabled:opacity-40 text-slate-200 border border-slate-600 flex items-center justify-center"
          title={`清仓全部 ${pos.volume} 股`}
          type="button"
        >
          🧹
        </button>
      </div>
    </div>
  );
}

/**
 * 5日价格走势迷你 SVG 折线（80x24）
 * - 调用 /api/stock/kline?code=xxx&period=day&limit=5
 * - 缓存 5min（避免每 10s 重复请求）
 * - 涨=rose 红，跌=emerald 绿
 */
const _sparklineCache = new Map<string, { data: number[]; ts: number }>();
const SPARKLINE_TTL = 5 * 60 * 1000;

function MiniSparkline({ code }: { code: string }) {
  const [points, setPoints] = useState<number[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    const cached = _sparklineCache.get(code);
    if (cached && Date.now() - cached.ts < SPARKLINE_TTL) {
      setPoints(cached.data);
      setLoading(false);
      return;
    }
    fetch(`/api/stock/kline?code=${encodeURIComponent(code)}&period=day&limit=5`)
      .then(r => r.ok ? r.json() : { data: [] })
      .then(j => {
        if (cancelled) return;
        const closes: number[] = (j?.data || []).map((b: any) => Number(b.close)).filter((n: number) => !isNaN(n) && n > 0);
        if (closes.length >= 2) {
          _sparklineCache.set(code, { data: closes, ts: Date.now() });
          setPoints(closes);
        } else {
          setPoints([]);
        }
        setLoading(false);
      })
      .catch(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [code]);

  if (loading) {
    return <div className="h-6 flex items-center justify-center text-[10px] text-slate-600">...</div>;
  }
  if (points.length < 2) {
    return <div className="h-6 flex items-center justify-center text-[10px] text-slate-600">—</div>;
  }
  const W = 80, H = 24;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const stepX = W / (points.length - 1);
  const path = points.map((y, i) => {
    const x = i * stepX;
    const ny = H - ((y - min) / range) * H;
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${ny.toFixed(1)}`;
  }).join(' ');
  const isUp = points[points.length - 1] >= points[0];
  const stroke = isUp ? '#fb7185' : '#34d399'; // A 股：涨红跌绿
  return (
    <svg width={W} height={H} className="block">
      <path d={path} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={0} cy={H - ((points[0] - min) / range) * H} r="1.5" fill={stroke} />
      <circle cx={(points.length - 1) * stepX} cy={H - ((points[points.length - 1] - min) / range) * H} r="2" fill={stroke} />
    </svg>
  );
}


// ==================== ④ 模拟交易 ====================

/**
 * 30 天净值迷你 sparkline（账户卡片内）
 * ------------------------------------------------------------------
 * 纯 SVG 自渲染，零依赖。60×20 紧凑布局，A 股配色：
 *   - 涨（净值为正）：rose
 *   - 跌（净值为负）：emerald
 * 数据 ≥ 2 个点才渲染。
 */
function EquitySparkline({ points }: { points: number[] }) {
  if (!points || points.length < 2) return null;
  const W = 240, H = 40;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const range = max - min || 1;
  const step = W / (points.length - 1);
  const path = points.map((p, i) => {
    const x = i * step;
    const y = H - 4 - ((p - min) / range) * (H - 8);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const isUp = points[points.length - 1] >= points[0];
  const stroke = isUp ? '#fb7185' : '#34d399';
  return (
    <svg width={W} height={H} className="w-full h-10">
      <path d={path} fill="none" stroke={stroke} strokeWidth="1.5" strokeLinejoin="round" />
      {/* 起止圆点 */}
      <circle cx={0} cy={H - 4 - ((points[0] - min) / range) * (H - 8)} r="2" fill={stroke} />
      <circle cx={W} cy={H - 4 - ((points[points.length - 1] - min) / range) * (H - 8)} r="3" fill={stroke} />
    </svg>
  );
}

/**
 * 导出账户快照为 CSV 文件
 * ------------------------------------------------------------------
 * 包含 2 个 section：
 *   1. 持仓明细（代码/名称/数量/成本价/当前价/市值/浮盈/盈亏率）
 *   2. 净值曲线（YYYY-MM-DD, equity）
 * 浏览器原生 Blob + a.download，零依赖。
 */
function exportAccountCsv(
  account: AccountSnapshot | null,
  equitySpark: { points: number[]; totalReturn: number } | null,
) {
  if (!account) return;
  const lines: string[] = [];
  const today = new Date().toISOString().slice(0, 10);

  // Section 1: 持仓明细
  lines.push(`# 账户快照 - ${today}`);
  lines.push(`# 总资产,${account.totalAssets.toFixed(2)}`);
  lines.push(`# 现金,${(account.balance ?? 0).toFixed(2)}`);
  lines.push(`# 策略池,${account.tradingCodes?.length ?? 0} 只`);
  lines.push('');
  lines.push('=== 持仓明细 ===');
  lines.push('代码,名称,数量,成本价,当前价,市值,浮盈,盈亏率%');
  for (const p of account.positions || []) {
    const pnlPct = p.avgCost > 0 ? ((p.currentPrice - p.avgCost) / p.avgCost * 100).toFixed(2) : '0.00';
    lines.push([
      p.code,
      p.name || '',
      p.volume,
      p.avgCost.toFixed(2),
      p.currentPrice.toFixed(2),
      p.marketValue.toFixed(2),
      p.unrealizedPnL.toFixed(2),
      pnlPct,
    ].join(','));
  }

  // Section 2: 净值曲线（从 IDB equityPoints 拉，按日期排序）
  lines.push('');
  lines.push('=== 净值曲线（30 天） ===');
  lines.push('日期,净值');
  // 我们只拿到 sparkline 的数字数组，日期用相对偏移近似（最近 N 天）
  if (equitySpark && equitySpark.points.length > 0) {
    const pts = equitySpark.points;
    pts.forEach((eq, i) => {
      // 日期从 (N-1) 天前倒推到今天
      const d = new Date();
      d.setDate(d.getDate() - (pts.length - 1 - i));
      const dateStr = d.toISOString().slice(0, 10);
      lines.push(`${dateStr},${eq.toFixed(2)}`);
    });
  }

  const csv = '\ufeff' + lines.join('\n'); // BOM 兼容 Excel 中文
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `账户快照_${today}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function SimulatorSnapshot() {
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(false);

  // ============ 30 天净值迷你 sparkline ============
  // 从 IDB equityPoints 读最近 30 天 → 在账户卡片内显示迷你曲线
  const [equitySpark, setEquitySpark] = useState<{ points: number[]; totalReturn: number } | null>(null);
  const loadEquitySpark = useCallback(async () => {
    try {
      const { db } = await import('@/lib/quant/db/database');
      const table = db.equityPoints;
      if (!table) return;
      const rows = await table.toArray();
      if (rows.length === 0) return;
      // 按日期聚合（同一天取最后一个）
      const byDate: Record<string, number> = {};
      rows.forEach(r => { byDate[r.date] = r.equity; });
      const sorted = Object.entries(byDate)
        .sort((a, b) => a[0].localeCompare(b[0]))
        .slice(-30)
        .map(([_, eq]) => eq);
      if (sorted.length >= 2) {
        const totalReturn = ((sorted[sorted.length - 1] - sorted[0]) / sorted[0]) * 100;
        setEquitySpark({ points: sorted, totalReturn });
      }
    } catch { /* ignore */ }
  }, []);

  // ============ 资金变动闪烁动画 ============
  // 跟踪总资产、总盈亏的变化 → 变化时显示闪烁高亮（1.2s）
  const prevTotalAssets = useRef<number | null>(null);
  const prevTotalPnL = useRef<number | null>(null);
  const [flashAssets, setFlashAssets] = useState<'up' | 'down' | null>(null);
  const [flashPnl, setFlashPnl] = useState<'up' | 'down' | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/simulator');
      const json = await res.json();
      if (json.success) {
        const d = json.data;
        const rawPositions: Array<{ code: string; name?: string; volume: number; avgCost: number; currentPrice: number; marketValue: number; unrealizedPnL: number; [k: string]: any }> = d.account.positions || [];
        // 名称兜底：API 返回的 positions 大多没 name，从 realtime 拉一次补全
        let positionNameMap: Record<string, string> = {};
        if (rawPositions.length > 0) {
          try {
            const r = await fetch(`/api/stock/realtime?codes=${encodeURIComponent(rawPositions.map(p => p.code).join(','))}`);
            const j = await r.json();
            if (j?.data) {
              for (const q of j.data) positionNameMap[q.code] = q.name;
            }
          } catch { /* ignore */ }
        }
        const newTotalAssets = d.account.totalAssets;
        const newTotalPnL = d.account.totalPnL;
        // 触发闪烁
        if (prevTotalAssets.current !== null && newTotalAssets !== prevTotalAssets.current) {
          const dir: 'up' | 'down' = newTotalAssets > prevTotalAssets.current ? 'up' : 'down';
          setFlashAssets(dir);
          if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
          flashTimerRef.current = setTimeout(() => setFlashAssets(null), 1200);
        }
        if (prevTotalPnL.current !== null && newTotalPnL !== prevTotalPnL.current) {
          const dir: 'up' | 'down' = newTotalPnL > prevTotalPnL.current ? 'up' : 'down';
          setFlashPnl(dir);
          if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
          flashTimerRef.current = setTimeout(() => setFlashPnl(null), 1200);
        }
        prevTotalAssets.current = newTotalAssets;
        prevTotalPnL.current = newTotalPnL;
        setAccount({
          balance: d.account.cash,
          frozen: d.account.frozen,
          totalAssets: d.account.totalAssets,
          totalPnL: d.account.totalPnL,
          positions: rawPositions.map(p => ({
            ...p,
            name: p.name || positionNameMap[p.code] || p.code,
            unrealizedPnLPct: p.avgCost > 0 ? ((p.currentPrice - p.avgCost) / p.avgCost) * 100 : 0,
          })),
          isRunning: d.isRunning,
          isAutoPilot: d.isAutoPilot,
          tradingCodes: d.tradingCodes,
        });
      }
    } catch (e) { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    refresh();
    loadEquitySpark();
    const id = setInterval(refresh, 10_000);
    return () => clearInterval(id);
  }, [refresh, loadEquitySpark]);

  // 监听 ② 推入交易池事件，立即刷新（不等 10s 轮询）
  useEffect(() => {
    const handler = () => { refresh(); };
    window.addEventListener('quant:simulator-changed', handler);
    return () => window.removeEventListener('quant:simulator-changed', handler);
  }, [refresh]);

  // ============ 持仓行手动下单（加仓/减仓/清仓）============
  // per-row acting 状态，避免点 A 时 B 也不能点
  const [actingByCode, setActingByCode] = useState<Record<string, boolean>>({});
  const submitOrder = useCallback(async (code: string, direction: 'long' | 'short', volume: number) => {
    if (actingByCode[code]) return;
    if (volume < 100 || volume % 100 !== 0) {
      toast.error('股数必须是 100 的整数倍（A 股 1 手 = 100 股）');
      return;
    }
    if (volume > 1_000_000) {
      toast.error('单次下单最多 10000 手（100 万股）');
      return;
    }
    // 减仓风控：不可超过当前持仓
    if (direction === 'short') {
      const pos = account?.positions.find(p => p.code === code);
      if (!pos || pos.volume < volume) {
        toast.error(`持仓不足：当前 ${pos?.volume ?? 0} 股，无法卖出 ${volume} 股`);
        return;
      }
    }
    setActingByCode(prev => ({ ...prev, [code]: true }));
    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'order', code, direction, volume, type: 'market' }),
      });
      const json = await res.json();
      const order = json?.data?.order;
      const pos = account?.positions.find(p => p.code === code);
      const name = pos?.name || code;
      if (json.success && order?.status === 'filled') {
        const filledPrice = order.price || pos?.currentPrice || 0;
        const amount = (filledPrice * volume).toFixed(0);
        toast.success(
          `${direction === 'long' ? '🟢 买入' : '🔴 卖出'} ${name} ${volume} 股 @ ¥${filledPrice.toFixed(2)}（¥${amount}）`,
          { duration: 2200 }
        );
        // 广播让 PnL 闪光、订单流、WatchlistMonitor 全部立即刷新
        window.dispatchEvent(new CustomEvent('quant:simulator-changed', { detail: { code, direction, volume, source: 'position-row' } }));
        setTimeout(refresh, 500);
      } else if (order?.status === 'rejected') {
        toast.error('下单被拒: ' + (order.reason || '风控拦截'));
      } else {
        toast.error('下单失败: ' + (json.error || '未知错误'));
      }
    } catch (e: any) {
      toast.error('网络错误: ' + e?.message);
    } finally {
      setActingByCode(prev => ({ ...prev, [code]: false }));
    }
  }, [actingByCode, account?.positions, refresh]);

  const handleToggle = async (action: 'start' | 'autopilot' | 'stop' | 'reset', enabled?: boolean) => {
    if (acting) return;
    // 开启自动驾驶：弹风险确认
    if (action === 'autopilot' && enabled === true) {
      const ok = window.confirm(
        `🤖 确认开启自动驾驶？\n\n` +
        `当前策略池：${account?.tradingCodes.length ?? 0} 只\n` +
        `总资产：${fmtMoney(account?.totalAssets ?? 0)}\n\n` +
        `开启后，系统将按因子评分信号自动买卖，\n` +
        `每 10 秒检查一次信号。\n\n` +
        `⚠️ 风险提示：\n` +
        `• 自动驾驶会真实下单（模拟盘），可能有亏损\n` +
        `• 请确认已设置好止损参数\n` +
        `• 可随时点击「⏹ 停止」关闭\n\n` +
        `确认开启？`
      );
      if (!ok) return;
    }
    setActing(true);
    try {
      const body: any = { action };
      if (action === 'autopilot') body.enabled = enabled;
      if (action === 'start') {
        // 冷启动：start action 强制要 codes（API 400），策略池为空则拒绝并提示
        if (!account?.tradingCodes || account.tradingCodes.length === 0) {
          setActing(false);
          alert('⚠️ 策略池为空\n\n请先到上方「② 今日推荐」点击「🤖 启自驾并加入」添加股票后，再点此启动引擎。');
          return;
        }
        // 有股票：透传 codes + 默认 factor 策略
        body.codes = account.tradingCodes.slice(0, 10);
        body.strategyType = 'factor';
      }
      if (action === 'reset') body.initialCash = 1000000;
      await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      setTimeout(refresh, 500);
    } finally {
      setActing(false);
    }
  };

  if (loading) {
    return (
      <section className="mb-6" data-section-target="trading">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-slate-100">④ 模拟交易</h2>
          <SimulatorBackupPanel onChanged={refresh} />
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-sm">加载账户…</div>
      </section>
    );
  }

  const pnlPct = account && account.totalAssets > 0 ? ((account.totalAssets - 1_000_000) / 1_000_000) * 100 : 0;
  const totalPnl = account ? account.totalAssets - 1_000_000 : 0;

  return (
    // id 锚点：② 推入交易池后滚动到此处（scroll-mt-20 留出 TopBar 高度）
    <section id="section-simulator" className="mb-6 scroll-mt-20">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            ④ 模拟交易
            {account?.isAutoPilot && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-red-900/50 text-red-300 border border-red-700/60 flex items-center gap-1" title="策略信号自动成交中">
                <span className="relative flex h-1.5 w-1.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-red-500" />
                </span>
                自动驾驶
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {account?.isRunning
              ? (account.isAutoPilot
                  ? `🤖 自动驾驶中 · 策略池 ${account.tradingCodes.length} 只 · 策略信号将自动成交`
                  : `▶ 引擎运行 · 手动模式 · 策略池 ${account.tradingCodes.length} 只`)
              : '⏹ 引擎未启动 · 点上方按钮启动'}
          </p>
        </div>
        <div className="flex gap-2">
          <SimulatorBackupPanel onChanged={refresh} />
          {account?.isRunning && (
            <button
              onClick={() => handleToggle('autopilot', !account.isAutoPilot)}
              disabled={acting}
              className={`text-sm px-3 py-1.5 rounded font-medium transition-colors ${
                account.isAutoPilot
                  ? 'bg-red-600 hover:bg-red-500 text-white border border-red-500 animate-pulse'
                  : 'bg-gradient-to-r from-emerald-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 text-white border border-transparent'
              } disabled:opacity-50 flex items-center gap-1`}
              title={account.isAutoPilot ? '关闭自动驾驶（保留引擎运行）' : '开启自动驾驶：策略信号自动成交'}
            >
              {account.isAutoPilot ? '⏸ 关闭自动驾驶' : '🤖 开启自动驾驶'}
            </button>
          )}
          {account?.isRunning ? (
            <button
              onClick={() => handleToggle('stop')}
              disabled={acting}
              className="text-sm px-3 py-1.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white rounded"
            >
              ⏹ 停止
            </button>
          ) : (
            <button
              onClick={() => handleToggle('start')}
              disabled={acting}
              className="text-sm px-3 py-1.5 bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white rounded flex items-center gap-1"
              title={account?.tradingCodes && account.tradingCodes.length > 0
                ? `启动引擎，策略池 ${account.tradingCodes.length} 只将自动监控信号`
                : '启动引擎需要先在「② 今日推荐」添加股票'}
            >
              ▶ 启动引擎
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        {/* 账户概览 */}
        <div className={`bg-slate-900 border rounded-xl p-4 transition-all duration-300 ${
          flashAssets === 'up' ? 'border-rose-500 shadow-lg shadow-rose-500/30' :
          flashAssets === 'down' ? 'border-emerald-500 shadow-lg shadow-emerald-500/30' :
          'border-slate-800'
        }`}>
          <h3 className="text-xs text-slate-500 mb-2 flex items-center justify-between">
            <span>账户总览</span>
            {flashAssets && (
              <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-semibold animate-pulse ${
                flashAssets === 'up' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}>
                {flashAssets === 'up' ? '↑ 上涨' : '↓ 下跌'}
              </span>
            )}
          </h3>
          <div className={`text-2xl font-bold text-white mb-1 transition-all ${
            flashAssets === 'up' ? 'scale-105 text-rose-200' : flashAssets === 'down' ? 'scale-105 text-emerald-200' : ''
          }`}>
            {fmtMoney(account?.totalAssets ?? 0)}
          </div>
          <div className={`text-sm font-semibold mb-3 flex items-center gap-1 ${totalPnl >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            <span>{totalPnl >= 0 ? '+' : ''}{fmtMoney(totalPnl)} ({fmtPct(pnlPct)})</span>
            {flashPnl && (
              <span className={`text-[10px] px-1 rounded animate-pulse ${
                flashPnl === 'up' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
              }`}>
                {flashPnl === 'up' ? '↑' : '↓'}
              </span>
            )}
          </div>
          <div className="space-y-1 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">可用</span><span className="text-white">{fmtMoney(account?.balance ?? 0)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">冻结</span><span className="text-white">{fmtMoney(account?.frozen ?? 0)}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">持仓</span><span className="text-white">{account?.positions.length ?? 0} 只</span></div>
            <div className="flex justify-between"><span className="text-slate-500">策略池</span><span className="text-white">{account?.tradingCodes.length ?? 0} 只</span></div>
          </div>
          {/* 30 天净值迷你 sparkline（从 IDB equityPoints 读） */}
          {equitySpark && equitySpark.points.length >= 2 && (
            <div className="mt-3 pt-3 border-t border-slate-800">
              <div className="flex items-center justify-between text-[10px] text-slate-500 mb-1">
                <span>📈 30 天净值</span>
                <span className={equitySpark.totalReturn >= 0 ? 'text-rose-400' : 'text-emerald-400'}>
                  {equitySpark.totalReturn >= 0 ? '+' : ''}{equitySpark.totalReturn.toFixed(2)}%
                </span>
              </div>
              <EquitySparkline points={equitySpark.points} />
            </div>
          )}
          {/* 一键导出 CSV 按钮 */}
          <div className="mt-3 pt-3 border-t border-slate-800 flex gap-2">
            <button
              onClick={() => exportAccountCsv(account, equitySpark)}
              disabled={!account}
              className="text-[10px] px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors flex items-center gap-1 disabled:opacity-40"
              title="导出当前持仓 + 30天净值曲线为 CSV 文件"
            >
              📤 导出 CSV
            </button>
          </div>
        </div>

        {/* 持仓 */}
        <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div data-wizard-target="position-row" className="flex items-center justify-between mb-3">
            <h3 className="text-xs text-slate-500">当前持仓（{account?.positions.length ?? 0}）</h3>
            {account && account.positions.length > 0 && (
              <div className="flex items-center gap-2 text-xs">
                {/* 一键止损：平掉亏损最大 3 只 */}
                {account.positions.filter(p => p.unrealizedPnL < 0).length > 0 && (
                  <button
                    onClick={async () => {
                      const losers = [...account.positions]
                        .filter(p => p.unrealizedPnL < 0)
                        .sort((a, b) => a.unrealizedPnLPct - b.unrealizedPnLPct)
                        .slice(0, 3);
                      const ok = window.confirm(
                        `⚠️ 一键止损确认\n\n` +
                        `将平仓亏损最大的 ${losers.length} 只：\n` +
                        losers.map(p => `  • ${p.name || p.code} (${p.unrealizedPnLPct.toFixed(2)}%)`).join('\n') +
                        `\n\n止损后预计可减少浮亏 ${fmtMoney(losers.reduce((s, p) => s + p.unrealizedPnL, 0))}。\n` +
                        `确认执行？`
                      );
                      if (!ok) return;
                      setActing(true);
                      try {
                        for (const p of losers) {
                          await fetch('/api/simulator', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ action: 'order', code: p.code, direction: 'short', volume: p.volume, type: 'market' }),
                          });
                        }
                        setTimeout(refresh, 500);
                      } finally { setActing(false); }
                    }}
                    disabled={acting}
                    className="text-[10px] px-2 py-0.5 bg-red-900/40 text-red-300 border border-red-700/50 rounded hover:bg-red-900/60 disabled:opacity-50"
                    title="一键平掉亏损最大的 3 只持仓"
                  >
                    🛑 一键止损
                  </button>
                )}
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-1">
                    <span className="text-slate-500">总盈亏</span>
                    <span className={`font-semibold ${totalPnl >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {totalPnl >= 0 ? '+' : ''}{fmtMoney(totalPnl)}
                    </span>
                  </div>
                  <span className={`px-1.5 py-0.5 rounded text-[10px] ${
                    (account.positions.filter(p => p.unrealizedPnL >= 0).length) > (account.positions.length / 2)
                      ? 'bg-rose-900/40 text-rose-300' : 'bg-emerald-900/40 text-emerald-300'
                  }`}>
                    盈 {(account.positions.filter(p => p.unrealizedPnL >= 0).length)} / 亏 {(account.positions.filter(p => p.unrealizedPnL < 0).length)}
                  </span>
                </div>
              </div>
            )}
          </div>
          {account?.positions.length === 0 ? (
            <div className="text-center py-8 text-slate-500 text-sm">
              暂无持仓 · 从「今日推荐」一键加入，或自选股手动买入
            </div>
          ) : (
            <div className="space-y-3">
              {/* 持仓盈亏可视化条：总盈亏 % 用横向条形展示 */}
              {account && account.positions.length > 0 && (() => {
                // 找出最大正向/负向盈亏%，归一化用于条宽
                const pnls = account.positions.map(p => p.unrealizedPnLPct);
                const maxAbs = Math.max(...pnls.map(Math.abs), 1);
                // 按盈亏%降序（亏最多的排前面，提醒用户）
                const sortedPnls = [...account.positions].sort((a, b) => a.unrealizedPnLPct - b.unrealizedPnLPct);
                return (
                  <div className="bg-slate-950/50 rounded-lg p-3 border border-slate-800/50">
                    <div className="text-[10px] text-slate-500 mb-2 flex items-center justify-between">
                      <span>📊 持仓盈亏分布（按盈亏% 排序）</span>
                      <span>范围：{Math.min(...pnls).toFixed(1)}% ~ +{Math.max(...pnls).toFixed(1)}%</span>
                    </div>
                    <div className="space-y-1.5">
                      {sortedPnls.map(p => {
                        const pnlPct = p.unrealizedPnLPct;
                        // 条宽：盈亏百分比 / 最大绝对值 × 50%（半边）
                        const barWidth = Math.min(50, (Math.abs(pnlPct) / maxAbs) * 50);
                        // 盈亏颜色：亏=emerald 绿（A股习惯），盈=rose 红
                        const isProfit = pnlPct >= 0;
                        return (
                          <div key={p.code} className="flex items-center gap-2 text-xs">
                            <div className="w-20 truncate text-slate-300" title={`${p.name || p.code} (${p.code})`}>
                              {p.name || p.code}
                            </div>
                            <div className="flex-1 flex items-center">
                              {/* 中轴线 */}
                              <div className="w-1/2 flex justify-end">
                                {isProfit && (
                                  <div
                                    className="h-4 bg-gradient-to-r from-rose-600 to-rose-400 rounded-r"
                                    style={{ width: `${barWidth}%` }}
                                    title={`+${pnlPct.toFixed(2)}%`}
                                  />
                                )}
                              </div>
                              <div className="w-px h-4 bg-slate-600" />
                              <div className="w-1/2">
                                {!isProfit && (
                                  <div
                                    className="h-4 bg-gradient-to-l from-emerald-600 to-emerald-400 rounded-r"
                                    style={{ width: `${barWidth}%` }}
                                    title={`${pnlPct.toFixed(2)}%`}
                                  />
                                )}
                              </div>
                            </div>
                            <div className={`w-16 text-right font-mono text-[11px] font-semibold ${isProfit ? 'text-rose-400' : 'text-emerald-400'}`}>
                              {isProfit ? '+' : ''}{pnlPct.toFixed(2)}%
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* 原持仓列表（精简：只显示关键字段） */}
              <div className="space-y-2 mt-3">
                {account?.positions.map(p => (
                  <PositionRow
                    key={p.code}
                    pos={p}
                    acting={!!actingByCode[p.code]}
                    onOrder={submitOrder}
                  />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}



// ==================== 状态备份导入导出 ====================

function SimulatorBackupPanel({ onChanged }: { onChanged?: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [msgKind, setMsgKind] = useState<'ok' | 'err'>('ok');
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleExport() {
    setBusy(true);
    setMsg('');
    try {
      const res = await fetch('/api/quant/simulator-state', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error || `HTTP ${res.status}`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      // 优先用服务器返回的 filename
      const cd = res.headers.get('Content-Disposition') || '';
      const m = cd.match(/filename="([^"]+)"/);
      a.download = m ? m[1] : `quant-state-${Date.now()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setMsg('✅ 已导出');
      setMsgKind('ok');
      setTimeout(() => setMsg(''), 2000);
    } catch (err: any) {
      setMsg(`❌ 导出失败：${err.message}`);
      setMsgKind('err');
    } finally {
      setBusy(false);
    }
  }

  function handleImportClick() {
    fileInputRef.current?.click();
  }

  async function handleImportFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';  // 清空，允许重新选同一文件
    if (!file) return;
    if (!file.name.endsWith('.json')) {
      setMsg('❌ 请选择 .json 文件');
      setMsgKind('err');
      return;
    }
    if (!confirm('导入会覆盖/合并当前账户的服务器状态。\n点击"确定"开始导入。')) return;
    setBusy(true);
    setMsg('');
    try {
      const text = await file.text();
      const payload = JSON.parse(text);
      const state = payload?.state;
      if (!state || !state.userId) {
        throw new Error('文件格式不正确：缺少 state.userId');
      }
      const strategy = confirm('合并到当前账户？\n- 点"取消"= 覆盖当前账户\n- 点"确定"= 合并（保留现有订单/成交）') ? 'merge' : 'overwrite';
      const res = await fetch('/api/quant/simulator-state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ state, mergeStrategy: strategy }),
      });
      const j = await res.json();
      if (!j.success) throw new Error(j.error || '导入失败');
      setMsg(`✅ ${j.message}，刷新中…`);
      setMsgKind('ok');
      setTimeout(() => {
        onChanged?.();
      }, 600);
    } catch (err: any) {
      setMsg(`❌ 导入失败：${err.message}`);
      setMsgKind('err');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative flex items-center gap-1">
      <button
        onClick={handleExport}
        disabled={busy}
        title="导出当前账户的全部状态（账户/持仓/订单/成交）"
        className="text-[10px] px-2 py-1 rounded border border-slate-700 hover:border-blue-500 text-slate-300 hover:text-blue-400 disabled:opacity-50 flex items-center gap-1 transition-colors"
      >
        ⬇ 导出
      </button>
      <button
        onClick={handleImportClick}
        disabled={busy}
        title="从 JSON 文件恢复状态（需用同一个用户的邀请码登录）"
        className="text-[10px] px-2 py-1 rounded border border-slate-700 hover:border-amber-500 text-slate-300 hover:text-amber-400 disabled:opacity-50 flex items-center gap-1 transition-colors"
      >
        ⬆ 导入
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleImportFile}
        style={{ display: 'none' }}
      />
      {msg && (
        <span className={`absolute top-full right-0 mt-1 text-[10px] px-2 py-0.5 rounded whitespace-nowrap z-50 ${
          msgKind === 'ok' ? 'bg-emerald-900/80 text-emerald-200' : 'bg-red-900/80 text-red-200'
        }`}>
          {msg}
        </span>
      )}
    </div>
  );
}
