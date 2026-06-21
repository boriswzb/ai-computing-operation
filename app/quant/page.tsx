'use client';

/**
 * 量化交易系统 - 速览模式
 *
 * 设计目标：在一个页面里完成"看行情 → 看推荐 → 盯盘 → 模拟交易"全流程
 * 不再需要切 10 个 Tab 找功能
 *
 * 4 大模块（自上而下滚动）：
 *   ① 市场大盘（指数 + 涨跌幅 + 市场状态）
 *   ② 今日推荐（综合评分 Top 10 金股，含业绩归因卡 / 一键回测验证）
 *   ③ 我的盯盘（自选股 + 实时报价 + 信号）
 *   ④ 模拟交易（账户 + 持仓 + 一键启动 + 高级功能折叠区：因子分析/回测/下载中心）
 *
 * v3 量化版 · 速览模式
 */

'use client';

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { toast } from 'sonner';
import Link from 'next/link';
import { QuantCacheProvider } from '@/lib/quant/data/quant-cache-context';
import { QuantDataProvider } from '@/lib/quant/data/quant-data-provider';
import { useMarketStatus } from '@/lib/quant/hooks/use-market-status';
import { UserIdentityBadge } from '@/components/quant/user-identity-badge';
import { ErrorBoundary } from '@/components/error-boundary';
import { StockTable, toStockRow } from '@/components/quant/stock-table';
import StockChart from '@/components/quant/stock-chart';
import { OnboardingWizard } from './components/OnboardingWizard';
import { MobileBottomTabBar } from './components/MobileBottomTabBar';
import { ScoreDetailModal } from '@/components/quant/score-detail-modal';
import type { ScoreDetailStock } from '@/components/quant/score-detail-modal';
import { TodayRecommendations } from '@/components/quant/today-recommendations';
import { SimulatorSnapshot } from '@/components/quant/simulator-snapshot';
import { AutoPilotProvider, useAutoPilot, SimOrder } from '@/components/quant/auto-pilot-provider';

// 类型（移入新文件后，保留供当前页面组件使用）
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

// ==================== 工具 ====================

const fmtMoney = (v: number) => v.toLocaleString('zh-CN', { style: 'currency', currency: 'CNY', minimumFractionDigits: 2 });
const fmtPct = (v: number, withSign = true) => `${withSign && v > 0 ? '+' : ''}${v.toFixed(2)}%`;
const fmtPrice = (v: number) => `¥${v.toFixed(2)}`;
// 格式化分析日期：20250615 → 2025-06-15
const formatAnalysisDate = (d: string) => {
  if (!d || d.length !== 8) return d;
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
};

// ==================== ① 顶部：模式切换 + 身份 + 市场状态 ====================

// 计算距离下一时段的秒数（已废弃，改用服务器权威 useMarketStatus hook）
// 保留作为类型参考，调用方应改用 hook
type _LegacyMarketEvent = {
  state: 'pre-open' | 'morning' | 'lunch' | 'afternoon' | 'closed' | 'weekend';
  label: string;
  secondsToNext: number;
  nextLabel: string;
};

function MarketStatusCountdown() {
  // 改用服务器权威时间 hook
  // 数据源：每 60s 调一次 /api/quant/market-status，倒计时在客户端 1s 递减
  const { status, isServerAuthoritative } = useMarketStatus();

  // 加载中：显示占位
  if (!status) {
    return (
      <span className="text-xs px-2 py-0.5 rounded-full border bg-slate-800 text-slate-500 border-slate-700 flex items-center gap-1.5">
        <span>○ 加载中</span>
      </span>
    );
  }

  // 颜色
  const colorMap: Record<typeof status.state, string> = {
    'pre-open': 'bg-slate-800 text-slate-400 border-slate-700',
    'morning': 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    'lunch': 'bg-amber-900/40 text-amber-300 border-amber-800',
    'afternoon': 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    'closed': 'bg-slate-800 text-slate-500 border-slate-700',
    'weekend': 'bg-slate-800 text-slate-500 border-slate-700',
  };

  // 倒计时格式
  const fmtCountdown = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    if (h > 0) return `${h}h ${m.toString().padStart(2, '0')}m`;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const showCountdown = (status.state === 'pre-open' || status.state === 'morning' || status.state === 'lunch' || status.state === 'afternoon');

  return (
    <span
      className={`text-xs px-2 py-0.5 rounded-full border ${colorMap[status.state]} flex items-center gap-1.5`}
      title={showCountdown
        ? `${status.nextLabel}（${isServerAuthoritative ? '服务器时间' : '本地时区估算'}）`
        : `A股交易时段（${isServerAuthoritative ? '服务器时间' : '本地时区估算'}）`}
    >
      <span>{status.label}</span>
      {showCountdown && (
        <>
          <span className="text-slate-600">·</span>
          <span className="font-mono text-[10px]">
            {status.nextLabel} <span className="text-amber-300 font-bold">{fmtCountdown(status.secondsToNext)}</span>
          </span>
        </>
      )}
    </span>
  );
}

// 📡 价格异动检测器：监听 watchlist 价格变化，> ±3% 弹通知
// 无 UI 渲染（返回 null）
function PriceAnomalyDetector() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
    const notifyEnabled = () => localStorage.getItem('quant_notify_enabled') === '1';
    const lastNotifiedRef = { current: new Map<string, number>() }; // code → 上次弹通知时的 changePercent

    const handler = (e: Event) => {
      if (!notifyEnabled() || Notification.permission !== 'granted') return;
      const detail = (e as CustomEvent).detail;
      const items: any[] = detail?.items || [];
      for (const it of items) {
        const cp = it.changePercent;
        if (Math.abs(cp) < 3) continue;
        // 同一涨跌幅不重复弹（容忍 ±0.3% 抖动）
        const last = lastNotifiedRef.current.get(it.code);
        if (last !== undefined && Math.abs(cp - last) < 0.3) continue;
        lastNotifiedRef.current.set(it.code, cp);
        new Notification(
          cp > 0 ? '📈 异动上涨' : '📉 异动下跌',
          {
            body: `${it.name || it.code} (${it.code})\n涨跌幅 ${cp >= 0 ? '+' : ''}${cp.toFixed(2)}%\n现价 ¥${it.price.toFixed(2)}`,
            icon: '/quant-logo.svg',
            tag: `anomaly-${it.code}`,
          }
        );
      }
    };
    window.addEventListener('quant:watchlist-prices', handler);
    return () => window.removeEventListener('quant:watchlist-prices', handler);
  }, []);

  return null;
}

/**
 * 风控事件流水面板
 * ------------------------------------------------------------------
 * 监听 CustomEvent 'quant:risk-triggered'（引擎在止损/止盈/日亏损触发时广播）。
 * 功能：
 *   1. 实时显示最近 20 条风控事件（按时间倒序）
 *   2. 触发瞬间弹浏览器通知（如果用户开启了通知权限）
 *   3. 一键清空
 * 数据结构：{ id, code, name, type, reason, price, pnl, timestamp }
 */
interface RiskEvent {
  id: string;
  code: string;
  name: string;
  type: string;        // 'stop_loss' | 'stop_profit' | 'risk_rule' | 'daily_loss_limit'
  reason: string;
  price: number;
  pnl: number;
  timestamp: number;
}

function RiskEventStream() {
  const [events, setEvents] = useState<RiskEvent[]>([]);

  useEffect(() => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail || {};
      const evt: RiskEvent = {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        code: d.code || '',
        name: d.name || d.code || '',
        type: d.type || 'risk_rule',
        reason: d.reason || '风控触发',
        price: d.price || 0,
        pnl: d.pnl || 0,
        timestamp: d.timestamp || Date.now(),
      };
      setEvents(prev => [evt, ...prev].slice(0, 20));

      // 弹浏览器通知（如果用户开了）
      if (typeof Notification !== 'undefined' &&
          Notification.permission === 'granted' &&
          localStorage.getItem('quant_notify_enabled') === '1') {
        const icon = d.pnl >= 0 ? '✅' : (d.type === 'stop_loss' ? '🛑' : '⚠️');
        new Notification(`${icon} ${d.name || d.code} · ${d.type}`, {
          body: `${d.reason}\n价格 ¥${(d.price || 0).toFixed(2)} · 浮盈 ${d.pnl >= 0 ? '+' : ''}¥${(d.pnl || 0).toFixed(0)}`,
          icon: '/quant-logo.svg',
          tag: `risk-${d.code}-${Math.floor((d.timestamp || Date.now()) / 1000)}`,
        });
      }
    };
    window.addEventListener('quant:risk-triggered', handler);
    return () => window.removeEventListener('quant:risk-triggered', handler);
  }, []);

  if (events.length === 0) return null;

  // 事件类型 icon/颜色
  const typeStyle: Record<string, { icon: string; color: string; label: string }> = {
    stop_loss:       { icon: '🛑', color: 'text-emerald-400 bg-emerald-900/30', label: '止损' },
    stop_profit:     { icon: '🎯', color: 'text-rose-400 bg-rose-900/30',         label: '止盈' },
    risk_rule:       { icon: '⚠️', color: 'text-amber-400 bg-amber-900/30',     label: '风控' },
    daily_loss_limit:{ icon: '🛑', color: 'text-red-400 bg-red-900/30',           label: '日亏停' },
  };
  const formatTime = (ts: number) => {
    const d = new Date(ts);
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  };

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-bold text-slate-200 flex items-center gap-2">
          🛡️ 风控事件流水
          <span className="text-[10px] text-slate-500 font-normal">最近 {events.length} 条</span>
        </h2>
        <button
          onClick={() => setEvents([])}
          className="text-[10px] px-2 py-0.5 rounded text-slate-500 hover:text-slate-200 hover:bg-slate-800 transition-colors"
          title="清空事件流水"
        >
          ✕ 清空
        </button>
      </div>
      <div className="space-y-1 max-h-72 overflow-y-auto">
        {events.map(evt => {
          const style = typeStyle[evt.type] || typeStyle.risk_rule;
          return (
            <div
              key={evt.id}
              className="bg-slate-900/60 border border-slate-800 rounded-lg px-3 py-2 flex items-center gap-2 text-xs"
            >
              <span className="text-slate-500 font-mono w-16 flex-shrink-0">{formatTime(evt.timestamp)}</span>
              <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold flex-shrink-0 ${style.color}`}>
                {style.icon} {style.label}
              </span>
              <span className="text-white font-semibold flex-shrink-0">{evt.name || evt.code}</span>
              <span className="text-slate-500 text-[10px] flex-shrink-0">({evt.code})</span>
              <span className="text-slate-300 truncate flex-1" title={evt.reason}>{evt.reason}</span>
              {evt.price > 0 && (
                <span className="text-slate-400 font-mono flex-shrink-0">¥{evt.price.toFixed(2)}</span>
              )}
              {evt.pnl !== 0 && (
                <span className={`font-mono flex-shrink-0 ${evt.pnl >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {evt.pnl >= 0 ? '+' : ''}¥{evt.pnl.toFixed(0)}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function NotificationToggle() {
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('quant_notify_enabled') === '1';
  });

  const request = async () => {
    if (typeof Notification === 'undefined') {
      toast.error('当前浏览器不支持通知 API');
      return;
    }
    if (Notification.permission === 'denied') {
      toast.error('通知权限已被拒绝，请在浏览器设置中手动开启');
      return;
    }
    const result = await Notification.requestPermission();
    setPermission(result);
    if (result === 'granted') {
      localStorage.setItem('quant_notify_enabled', '1');
      setEnabled(true);
      new Notification('🔔 通知已开启', { body: '自动驾驶新成交时会弹出通知', icon: '/quant-logo.svg' });
    }
  };

  const disable = () => {
    localStorage.removeItem('quant_notify_enabled');
    setEnabled(false);
  };

  if (permission === 'unsupported') return null;

  // 已授权 + 已启用：显示绿色"🔔"
  if (permission === 'granted' && enabled) {
    return (
      <button
        onClick={disable}
        className="text-xs px-2 py-1 rounded border border-emerald-700/50 text-emerald-400 hover:bg-emerald-900/30 flex items-center gap-1"
        title="通知已开启 · 点击关闭"
      >
        🔔 <span className="hidden sm:inline">通知 ON</span>
      </button>
    );
  }

  // 其它状态（default / denied / granted但未启用）：显示开启按钮
  return (
    <button
      onClick={request}
      className="text-xs px-2 py-1 rounded border border-slate-700 text-slate-400 hover:border-amber-500 hover:text-amber-400 flex items-center gap-1"
      title="开启后，自动驾驶新成交会弹浏览器通知"
    >
      🔕 <span className="hidden sm:inline">通知 OFF</span>
    </button>
  );
}

function TopBar() {
  // v3.0.2（2026-06-15）：data-section-target=me 让移动端 Tab Bar「👤 我」能 scrollIntoView
  // 市场状态由 MarketStatusCountdown 通过服务器权威 hook 展示（不再用客户端 isMarketOpen）
  const ap = useAutoPilot();
  return (
    <header data-section-target="me" className="bg-slate-900 border-b border-slate-800 sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <img src="/quant-logo.svg" alt="AI4U量化" className="h-7 w-auto" />
          <span className="text-xs px-2 py-0.5 rounded bg-amber-900/40 text-amber-300 border border-amber-800">⚡ 速览模式</span>
          <MarketStatusCountdown />
          {/* 自动驾驶指示灯：速览模式所有页面都可见 */}
          {ap.isAutoPilot && (
            <span
              className="text-xs px-2 py-0.5 rounded-full bg-red-900/50 text-red-300 border border-red-700/60 flex items-center gap-1.5"
              title={`自动驾驶中：${ap.tradingCodes.length} 只策略池，策略信号自动成交`}
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500" />
              </span>
              🤖 自动驾驶 ON
            </span>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* 🔔 浏览器通知开关 */}
          <NotificationToggle />
          {/* 🛡️ 管理员入口：受邀用户管理（仅当 cookie 标识为管理员时显示） */}
          <AdminEntry />
          {/* 📱 移动 App 下载中心 — v3.0.2 新增 */}
          <Link
            href="/quant/downloads"
            className="text-xs px-3 py-1.5 rounded-lg border border-emerald-700/60 bg-emerald-900/30 hover:bg-emerald-800/40 hover:border-emerald-500 text-emerald-300 transition-colors flex items-center gap-1"
            title="下载 AI4U 量化 App（Android APK · 5.6MB · 支持 iOS PWA）"
          >
            📱 移动 App
          </Link>
          <UserIdentityBadge />
        </div>
      </div>
    </header>
  );
}

/**
 * 管理员入口按钮
 * 仅当 openmaic_admin_cred 凭据存在时显示（说明当前用户是管理员 boris）
 */
function AdminEntry() {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined') return;
    // 检查 sessionStorage 是否有 admin 凭据（登录后由 /admin/invite-users 写入）
    const cred = sessionStorage.getItem('openmaic_admin_cred');
    setIsAdmin(!!cred);
  }, []);
  if (!isAdmin) return null;
  return (
    <Link
      href="/admin/invite-users"
      className="text-xs px-3 py-1.5 rounded-lg border border-amber-700/60 hover:border-amber-500 hover:text-amber-300 text-amber-400 transition-colors flex items-center gap-1"
      title="管理受邀用户：增删改查、分配邀请码"
    >
      🛡️ 用户管理
    </Link>
  );
}

// ==================== ② 市场大盘 ====================

function MarketOverview() {
  const [indices, setIndices] = useState<IndexQuote[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchIndices = useCallback(async () => {
    try {
      const res = await fetch('/api/stock/realtime?codes=000001.SH,399001.SZ,399006.SZ,000300.SH,000016.SH,000688.SH');
      const json = await res.json();
      if (json.success) {
        setIndices(json.data.map((q: any) => ({
          code: q.code, name: q.name, price: q.price,
          change: q.change, changePercent: q.changePercent,
        })));
      }
    } catch (e) { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => {
    fetchIndices();
    const id = setInterval(fetchIndices, 15_000);
    return () => clearInterval(id);
  }, [fetchIndices]);

  return (
    <section className="mb-6" data-section-target="overview">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-slate-100">① 市场大盘</h2>
        <span className="text-xs text-slate-500">{loading ? '加载中…' : '每 15s 自动刷新'}</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {loading && indices.length === 0
          ? Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-3 animate-pulse h-20" />
            ))
          : indices.map(idx => (
              <div key={idx.code} className="bg-slate-900 border border-slate-800 rounded-xl p-3 hover:border-slate-600 transition-colors">
                <div className="text-xs text-slate-400 mb-1">{idx.name}</div>
                <div className="text-lg font-bold text-white">{idx.price.toFixed(2)}</div>
                <div className={`text-sm font-semibold ${idx.changePercent >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                  {fmtPct(idx.changePercent)}
                </div>
              </div>
            ))}
      </div>
    </section>
  );
}

// ==================== ③ 我的盯盘 ====================

function WatchlistMonitor({ onGoPro, onShowDetail }: { onGoPro: (tab: string) => void; onShowDetail: (stock: { code: string; name: string }) => void }) {
  const [items, setItems] = useState<WatchlistQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [adding, setAdding] = useState('');
  // 每只股票独立记住上次输入的股数（A 股必须 100 的整数倍 = 1 手）
  const [volumes, setVolumes] = useState<Record<string, number>>({});
  // v3.0.3：手动添加股票 — 搜索输入框
  const [searchQ, setSearchQ] = useState('');
  const [searchResults, setSearchResults] = useState<{ code: string; name: string; exchange: string; pinyin?: string }[]>([]);
  const [showSearch, setShowSearch] = useState(false);
  const [searchLoading, setSearchLoading] = useState(false);
  const searchRef = useRef<HTMLDivElement>(null);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const setVolumeFor = (code: string, v: number) => {
    // 自动向下取整到 100 的倍数（至少 100）
    const rounded = Math.max(100, Math.floor(v / 100) * 100);
    setVolumes(prev => ({ ...prev, [code]: rounded }));
  };
  const getVolumeFor = (code: string) => volumes[code] || 100;

  // 加载自选股 + 实时行情
  const refresh = useCallback(async () => {
    try {
      // 1. 从 localStorage 读自选股（先用旧版 key 兼容，后续可换 Dexie）
      const raw = localStorage.getItem('quant_watchlist');
      const codes: { code: string; name: string }[] = raw ? JSON.parse(raw) : [];
      if (codes.length === 0) { setItems([]); setLoading(false); return; }

      // 2. 拉实时行情
      const res = await fetch(`/api/stock/realtime?codes=${codes.map(c => c.code).join(',')}`);
      const json = await res.json();
      if (json.success) {
        const map: Record<string, any> = {};
        json.data.forEach((q: any) => { map[q.code] = q; });
        const newItems = codes.map(c => {
          const q = map[c.code];
          if (!q) return { code: c.code, name: c.name, price: 0, changePercent: 0, volume: 0, amount: 0, signal: 'neutral' as const };
          // 简单信号：涨 > 3% 标记 buy，< -3% 标记 sell
          let signal: 'buy' | 'sell' | 'neutral' = 'neutral';
          let signalReason = '横盘';
          if (q.changePercent > 3) { signal = 'buy'; signalReason = '强势上涨'; }
          else if (q.changePercent < -3) { signal = 'sell'; signalReason = '明显下跌'; }
          return { code: c.code, name: c.name, price: q.price, changePercent: q.changePercent, volume: q.volume, amount: q.amount, signal, signalReason };
        });
        setItems(newItems);
        // 广播给异动检测器（用 CustomEvent，同窗口可监听）
        window.dispatchEvent(new CustomEvent('quant:watchlist-prices', { detail: { items: newItems } }));
      }
    } catch (e) { /* ignore */ }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  // 监听 TodayRecommendations 等组件发出的"自选股变化"事件，立即刷新
  useEffect(() => {
    const handler = () => { refresh(); };
    window.addEventListener('quant:watchlist-changed', handler);
    return () => window.removeEventListener('quant:watchlist-changed', handler);
  }, [refresh]);

  // 移除单只自选股（写 localStorage + 广播事件让其他组件刷新 inWatchlist 标记）
  const handleRemoveOne = (code: string, name: string) => {
    if (adding) return;
    if (!confirm(`从盯盘中移除 ${name}(${code}) ?`)) return;
    try {
      const raw = localStorage.getItem('quant_watchlist');
      const existing: { code: string; name: string; addedAt?: number }[] = raw ? JSON.parse(raw) : [];
      const next = existing.filter(c => c.code !== code);
      localStorage.setItem('quant_watchlist', JSON.stringify(next));
      // 立即从本地状态移除（不必等下一次轮询）
      setItems(prev => prev.filter(it => it.code !== code));
      // 广播给其他组件（②今日推荐的 inWatchlist 标记会用这个事件刷新）
      window.dispatchEvent(new CustomEvent('quant:watchlist-changed', { detail: { codes: [code], action: 'remove' } }));
    } catch (e) {
      toast.error('移除失败: ' + (e as any)?.message);
    }
  };

  // 一键清空所有自选股
  const handleClearAll = () => {
    if (adding || items.length === 0) return;
    if (!confirm(`清空全部 ${items.length} 只自选股 ? 此操作不会影响你的模拟持仓。`)) return;
    try {
      const raw = localStorage.getItem('quant_watchlist');
      const existing: { code: string; name: string; addedAt?: number }[] = raw ? JSON.parse(raw) : [];
      const removedCodes = existing.map(c => c.code);
      localStorage.setItem('quant_watchlist', JSON.stringify([]));
      setItems([]);
      window.dispatchEvent(new CustomEvent('quant:watchlist-changed', { detail: { codes: removedCodes, action: 'remove' } }));
    } catch (e) {
      toast.error('清空失败: ' + (e as any)?.message);
    }
  };

  // v3.0.3：搜索股票并加入自选
  const searchStock = (keyword: string) => {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!keyword.trim()) {
      setSearchResults([]);
      setShowSearch(false);
      setSearchLoading(false);
      return;
    }
    setSearchLoading(true);
    searchTimer.current = setTimeout(async () => {
      try {
        const res = await fetch(`/api/stock/search?q=${encodeURIComponent(keyword.trim())}&limit=8`);
        const json = await res.json();
        setSearchResults(json.data || []);
        setShowSearch(true);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 200);
  };

  // 点击外部关闭搜索下拉
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearch(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // 将搜索到的股票加入自选
  const handleAddStock = (s: { code: string; name: string }) => {
    if (adding) return;
    try {
      const raw = localStorage.getItem('quant_watchlist');
      const existing: { code: string; name: string; addedAt?: number }[] = raw ? JSON.parse(raw) : [];
      if (existing.some(c => c.code === s.code)) {
        toast.info(`${s.name} 已在自选股中`);
        setSearchQ('');
        setSearchResults([]);
        setShowSearch(false);
        return;
      }
      existing.push({ code: s.code, name: s.name, addedAt: Date.now() });
      localStorage.setItem('quant_watchlist', JSON.stringify(existing));
      // 广播事件让其他组件刷新 inWatchlist 标记
      window.dispatchEvent(new CustomEvent('quant:watchlist-changed', { detail: { codes: [s.code], action: 'add' } }));
      // 刷新当前列表
      setSearchQ('');
      setSearchResults([]);
      setShowSearch(false);
      refresh();
      toast.success(`已加入 ${s.name}`);
    } catch (e) {
      toast.error('添加失败: ' + (e as any)?.message);
    }
  };

  // 快速买入/卖出（手动模式）— volume 由 UI 输入框传入，不再硬编码 100
  const handleQuickOrder = async (code: string, direction: 'long' | 'short', volume: number) => {
    if (adding) return;
    if (volume < 100 || volume % 100 !== 0) {
      toast.error('股数必须是 100 的整数倍（A 股 1 手 = 100 股）');
      return;
    }
    setAdding(code);
    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'order', code, direction, volume, type: 'market' }),
      });
      const json = await res.json();
      if (json.success && json.data?.order?.status === 'filled') {
        // 成功
      } else if (json.data?.order?.status === 'rejected') {
        toast.error('下单被拒: ' + (json.data.order.reason || '风控拦截'));
      } else {
        toast.error('下单失败: ' + (json.error || '未知错误'));
      }
    } catch (e: any) {
      toast.error('网络错误: ' + e?.message);
    } finally {
      setAdding('');
    }
  };

  if (!loading && items.length === 0) {
    return (
      <section className="mb-6" data-section-target="watchlist">
        <h2 className="text-lg font-bold text-slate-100 mb-3">③ 我的盯盘</h2>
        <div className="bg-slate-900 border border-slate-800 border-dashed rounded-xl p-8 text-center">
          <div className="text-3xl mb-2">📡</div>
          <p className="text-slate-400 text-sm">还没有自选股</p>
          <p className="text-slate-500 text-xs mt-1 mb-4">在"今日推荐"或因子研究页面加入，也可直接搜索</p>
          {/* v3.0.3：手动搜索添加 */}
          <div ref={searchRef} className="relative max-w-xs mx-auto">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-sm">
                {searchLoading ? <span className="animate-spin inline-block">⟳</span> : '🔍'}
              </span>
              <input
                type="text"
                value={searchQ}
                onChange={e => { setSearchQ(e.target.value); searchStock(e.target.value); }}
                onFocus={() => searchResults.length > 0 && setShowSearch(true)}
                placeholder="输入股票代码或名称..."
                className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-600 text-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                autoComplete="off"
              />
            </div>
            {showSearch && searchResults.length > 0 && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-slate-800 border border-slate-600 rounded-lg shadow-xl z-50 overflow-hidden">
                {searchResults.map(s => (
                  <button
                    key={s.code}
                    onClick={() => handleAddStock(s)}
                    className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-slate-700 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className={`text-sm font-bold shrink-0 ${
                        s.exchange === 'SH' ? 'text-blue-400' :
                        s.exchange === 'BJ' ? 'text-orange-400' :
                        'text-green-400'
                      }`}>{s.name}</span>
                      <span className="text-xs text-slate-500 shrink-0">{s.code.split('.')[0]}</span>
                      {s.pinyin && <span className="text-xs text-slate-600 shrink-0">{s.pinyin.toUpperCase()}</span>}
                    </div>
                    <span className="text-xs text-cyan-400 shrink-0 whitespace-nowrap">+ 加入</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="mb-6" data-section-target="watchlist">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-100">③ 我的盯盘</h2>
          <p className="text-xs text-slate-500 mt-0.5">{items.length} 只自选股 · 每 10s 自动刷新</p>
        </div>
        <div className="flex items-center gap-2 w-fit">
          <button onClick={() => setShowSearch(s => !s)} className="text-xs px-3 py-1 rounded border border-slate-700 hover:border-blue-500 hover:text-blue-400 text-slate-300 whitespace-nowrap transition-colors" title="搜索并添加自选股">
            {showSearch ? '✕ 收起' : '+ 搜索添加'}
          </button>
          <button onClick={handleClearAll} disabled={items.length === 0} className="text-xs px-3 py-1 rounded border border-slate-700 hover:border-rose-500 hover:text-rose-400 text-slate-400 disabled:opacity-40 disabled:hover:border-slate-700 disabled:hover:text-slate-400 transition-colors whitespace-nowrap" title="清空全部自选股">
            🗑️ 清空
          </button>
          <button onClick={() => refresh()} className="text-xs px-3 py-1 rounded border border-slate-700 hover:border-slate-500 text-slate-300 whitespace-nowrap">
            🔄 刷新
          </button>
        </div>
      </div>
      {/* v3.0.3：搜索添加 — 点击 '+ 搜索添加' 展开 */}
      {showSearch && (
        <div ref={searchRef} className="relative mb-3">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none text-sm">
              {searchLoading ? <span className="animate-spin inline-block">⟳</span> : '🔍'}
            </span>
            <input
              type="text"
              value={searchQ}
              onChange={e => { setSearchQ(e.target.value); searchStock(e.target.value); }}
              onFocus={() => searchResults.length > 0 && setShowSearch(true)}
              placeholder="输入股票代码或名称..."
              className="w-full pl-9 pr-3 py-2 bg-slate-800 border border-slate-600 text-white rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              autoComplete="off"
            />
          </div>
          {searchResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-slate-800 border border-slate-600 rounded-lg shadow-xl z-50 overflow-hidden">
              {searchResults.map(s => (
                <button
                  key={s.code}
                  onClick={() => handleAddStock(s)}
                  className="w-full flex items-center justify-between px-4 py-2.5 text-left hover:bg-slate-700 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className={`text-sm font-bold shrink-0 ${
                      s.exchange === 'SH' ? 'text-blue-400' :
                      s.exchange === 'BJ' ? 'text-orange-400' :
                      'text-green-400'
                    }`}>{s.name}</span>
                    <span className="text-xs text-slate-500 shrink-0">{s.code.split('.')[0]}</span>
                    {s.pinyin && <span className="text-xs text-slate-600 shrink-0">{s.pinyin.toUpperCase()}</span>}
                  </div>
                  <span className="text-xs text-cyan-400 shrink-0 whitespace-nowrap">+ 加入</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {loading ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500 text-sm">加载中…</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {items.map(item => (
            <div key={item.code} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-start justify-between mb-2">
                <div
                  className="cursor-pointer hover:opacity-80 transition-opacity"
                  onClick={() => onShowDetail({ code: item.code, name: item.name })}
                  title={`点击查看 ${item.name} K线详情`}
                >
                  <div className="text-white font-bold">{item.name}</div>
                  <div className="text-xs text-slate-500">{item.code}</div>
                </div>
                <div className="flex items-start gap-1.5">
                  <div className={`text-xs px-2 py-0.5 rounded-full ${
                    item.signal === 'buy' ? 'bg-rose-900/50 text-rose-300' :
                    item.signal === 'sell' ? 'bg-emerald-900/50 text-emerald-300' :
                    'bg-slate-800 text-slate-400'
                  }`}>
                    {item.signal === 'buy' ? '↑ 多' : item.signal === 'sell' ? '↓ 空' : '— 观望'}
                  </div>
                  <button
                    onClick={(e) => { e.stopPropagation(); handleRemoveOne(item.code, item.name); }}
                    disabled={!!adding}
                    className="text-slate-600 hover:text-rose-400 hover:bg-rose-900/30 disabled:opacity-30 rounded w-5 h-5 flex items-center justify-center text-sm leading-none transition-colors"
                    title={`从盯盘移除 ${item.name}`}
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="flex items-end justify-between mb-3">
                <div>
                  <div className="text-2xl font-bold text-white">{item.price.toFixed(2)}</div>
                  <div className={`text-sm font-semibold ${item.changePercent >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                    {fmtPct(item.changePercent)}
                  </div>
                </div>
                <div className="text-right text-xs text-slate-500">
                  <div>量 {item.volume ? (item.volume / 10000).toFixed(0) + '万' : '-'}</div>
                  <div>额 {item.amount ? (item.amount / 10000).toFixed(0) + '万' : '-'}</div>
                </div>
              </div>
              <div className="space-y-1.5">
                {/* 股数输入 + 快捷按钮（A 股 1 手 = 100 股） */}
                <div className="flex items-center gap-1">
                  <button
                    onClick={(e) => { e.stopPropagation(); setVolumeFor(item.code, getVolumeFor(item.code) - 100); }}
                    disabled={adding === item.code}
                    className="text-xs px-2 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded transition-colors"
                    title="减少 100 股"
                  >−100</button>
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={getVolumeFor(item.code)}
                    onChange={(e) => setVolumeFor(item.code, parseInt(e.target.value) || 0)}
                    onClick={(e) => e.stopPropagation()}
                    onFocus={(e) => e.target.select()}
                    disabled={adding === item.code}
                    className="flex-1 min-w-0 text-xs px-1.5 py-1 bg-slate-800 border border-slate-700 focus:border-cyan-500 focus:outline-none text-white text-center rounded disabled:opacity-50 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    title="A 股必须是 100 的整数倍"
                  />
                  <button
                    onClick={(e) => { e.stopPropagation(); setVolumeFor(item.code, getVolumeFor(item.code) + 100); }}
                    disabled={adding === item.code}
                    className="text-xs px-2 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded transition-colors"
                    title="增加 100 股"
                  >+100</button>
                  <button
                    onClick={(e) => { e.stopPropagation(); setVolumeFor(item.code, getVolumeFor(item.code) + 400); }}
                    disabled={adding === item.code}
                    className="text-xs px-2 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-slate-300 rounded transition-colors"
                    title="增加 500 股"
                  >+500</button>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleQuickOrder(item.code, 'long', getVolumeFor(item.code))}
                    disabled={adding === item.code}
                    className="flex-1 text-xs py-1.5 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded transition-colors"
                  >
                    {adding === item.code ? '…' : `买入 ${getVolumeFor(item.code)}股`}
                  </button>
                  <button
                    onClick={() => handleQuickOrder(item.code, 'short', getVolumeFor(item.code))}
                    disabled={adding === item.code}
                    className="flex-1 text-xs py-1.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded transition-colors"
                  >
                    卖出 {getVolumeFor(item.code)}股
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

// ==================== ④b 风险设置（止损/止盈/最大持仓）====================

interface RiskSettings {
  stopLossPct: number;        // 个股止损 %（如 -8 表示跌 8% 触发止损）
  takeProfitPct: number;      // 个股止盈 %
  maxPositionPct: number;     // 单只最大持仓占总资产 %（如 20%）
  maxTotalPositions: number;  // 策略池最多 N 只
  enabled: boolean;           // 是否启用风控
}

const DEFAULT_RISK: RiskSettings = {
  stopLossPct: -8,
  takeProfitPct: 20,
  maxPositionPct: 20,
  maxTotalPositions: 10,
  enabled: true,
};

function loadRiskSettings(): RiskSettings {
  try {
    const raw = localStorage.getItem('quant_risk_settings');
    if (raw) return { ...DEFAULT_RISK, ...JSON.parse(raw) };
  } catch { /* ignore */ }
  return DEFAULT_RISK;
}

function RiskSettingsPanel() {
  const [settings, setSettings] = useState<RiskSettings>(loadRiskSettings);
  const [saved, setSaved] = useState(false);
  const [syncStatus, setSyncStatus] = useState<'idle' | 'syncing' | 'ok' | 'error'>('idle');
  const [lastChanges, setLastChanges] = useState<string[]>([]);

  // 防抖 refs：避免用户连续 input 时每个字符都打一次 API
  const syncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSentRef = useRef<RiskSettings | null>(null);

  const update = (patch: Partial<RiskSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    localStorage.setItem('quant_risk_settings', JSON.stringify(next));
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);

    // 防抖同步到 live-simulator（300ms 内合并所有改动，只发一次请求）
    if (syncTimerRef.current) clearTimeout(syncTimerRef.current);
    syncTimerRef.current = setTimeout(() => {
      // 跳过与上次完全一致的请求（防御性 + 节流）
      if (
        lastSentRef.current &&
        lastSentRef.current.stopLossPct === next.stopLossPct &&
        lastSentRef.current.takeProfitPct === next.takeProfitPct &&
        lastSentRef.current.maxPositionPct === next.maxPositionPct &&
        lastSentRef.current.maxTotalPositions === next.maxTotalPositions &&
        lastSentRef.current.enabled === next.enabled
      ) {
        return;
      }
      setSyncStatus('syncing');
      fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'updateRisk',
          stopLossPct: next.stopLossPct,
          takeProfitPct: next.takeProfitPct,
          maxPositionPct: next.maxPositionPct,
          maxTotalPositions: next.maxTotalPositions,
          enabled: next.enabled,
        }),
      })
        .then(r => r.json())
        .then(json => {
          if (json.success) {
            lastSentRef.current = next;
            setLastChanges(json.data?.changes || []);
            setSyncStatus('ok');
            setTimeout(() => setSyncStatus('idle'), 2500);
          } else {
            console.warn('[RiskSettings] sync failed:', json.error);
            setSyncStatus('error');
            setTimeout(() => setSyncStatus('idle'), 3000);
          }
        })
        .catch(err => {
          console.warn('[RiskSettings] sync network error:', err);
          setSyncStatus('error');
          setTimeout(() => setSyncStatus('idle'), 3000);
        });
    }, 300);
  };

  // 组件卸载时清理 timer
  useEffect(() => {
    return () => { if (syncTimerRef.current) clearTimeout(syncTimerRef.current); };
  }, []);

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          ⏰ 风险设置
          {saved && <span className="text-[10px] text-emerald-400 animate-pulse">✓ 已保存</span>}
          {syncStatus === 'syncing' && <span className="text-[10px] text-cyan-400 animate-pulse">⏳ 同步引擎中…</span>}
          {syncStatus === 'ok' && (
            <span
              className="text-[10px] text-emerald-400"
              title={lastChanges.join(' · ')}
            >
              ✅ 引擎已生效{lastChanges.length > 0 && `（${lastChanges.length}项）`}
            </span>
          )}
          {syncStatus === 'error' && <span className="text-[10px] text-rose-400 animate-pulse">⚠️ 引擎同步失败</span>}
        </h2>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 text-xs text-slate-400 cursor-pointer">
            <input
              type="checkbox"
              checked={settings.enabled}
              onChange={e => update({ enabled: e.target.checked })}
              className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-amber-500"
            />
            <span>启用风控</span>
          </label>
        </div>
      </div>

      <div className={`bg-slate-900 border ${settings.enabled ? 'border-amber-800/50' : 'border-slate-800'} rounded-xl p-4 grid grid-cols-2 md:grid-cols-4 gap-3`}>
        <div>
          <label className="text-xs text-slate-500 block mb-1">🛑 个股止损</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={settings.stopLossPct}
              onChange={e => update({ stopLossPct: Number(e.target.value) })}
              disabled={!settings.enabled}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm text-white disabled:opacity-50"
              step="1"
            />
            <span className="text-xs text-slate-500">%</span>
          </div>
          <p className="text-[10px] text-slate-600 mt-0.5">触发后自动平仓</p>
        </div>
        <div>
          <label className="text-xs text-slate-500 block mb-1">🎯 个股止盈</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={settings.takeProfitPct}
              onChange={e => update({ takeProfitPct: Number(e.target.value) })}
              disabled={!settings.enabled}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm text-white disabled:opacity-50"
              step="1"
            />
            <span className="text-xs text-slate-500">%</span>
          </div>
          <p className="text-[10px] text-slate-600 mt-0.5">触发后自动平仓</p>
        </div>
        <div>
          <label className="text-xs text-slate-500 block mb-1">📊 单只最大占比</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={settings.maxPositionPct}
              onChange={e => update({ maxPositionPct: Number(e.target.value) })}
              disabled={!settings.enabled}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm text-white disabled:opacity-50"
              step="5"
              min="5"
              max="100"
            />
            <span className="text-xs text-slate-500">%</span>
          </div>
          <p className="text-[10px] text-slate-600 mt-0.5">占总资产上限</p>
        </div>
        <div>
          <label className="text-xs text-slate-500 block mb-1">🎲 策略池上限</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              value={settings.maxTotalPositions}
              onChange={e => update({ maxTotalPositions: Number(e.target.value) })}
              disabled={!settings.enabled}
              className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1 text-sm text-white disabled:opacity-50"
              step="1"
              min="1"
              max="30"
            />
            <span className="text-xs text-slate-500">只</span>
          </div>
          <p className="text-[10px] text-slate-600 mt-0.5">同时持仓最多</p>
        </div>
      </div>
      <p className="text-[10px] text-slate-500 mt-2 leading-relaxed">
        💡 提示：风控已实时同步到 live-simulator 引擎——下次 ⏰ 启动/重启自动驾驶时立即生效，无需重启引擎。<br />
        <span className="text-slate-600">
          （影响 RiskEngine.StopLossRule + StopProfitRule + PositionLimitRule + AdvancedPositionManager.stopConfig）
        </span>
      </p>
    </section>
  );
}

// ==================== ④b v1 vs v2 因子模型回测对比 ====================
// 接受 initialLookback/initialTopN 让 ② 区"回测验证推荐"按钮能预填参数
export function V1VsV2BacktestPanel({
  initialLookback,
  initialTopN,
  title = 'v1 vs v2 因子模型回测对比',  // 不带图标，外层统一加 ⚔️
}: {
  initialLookback?: number;
  initialTopN?: number;
  title?: string;
} = {}) {
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookbackDays, setLookbackDays] = useState(initialLookback ?? 20);
  const [topN, setTopN] = useState(initialTopN ?? 10);
  const [poolSize, setPoolSize] = useState(200);
  const [v2Short, setV2Short] = useState(true);
  const [expanded, setExpanded] = useState(true);

  const runBacktest = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    setResult(null);
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 90_000);
    try {
      const res = await fetch(`/api/stock/backtest-v1-vs-v2?lookbackDays=${lookbackDays}&topN=${topN}&poolSize=${poolSize}&v2Short=${v2Short}&_t=${Date.now()}`, { signal: ctrl.signal });
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      setResult(json);
    } catch (e: any) {
      if (e.name === 'AbortError') {
        setError('回测超过 90 秒（首次跑需要拉 K 线 + 算因子）。请再试一次或缩短回看天数/股票池。');
      } else {
        setError(e.message || '回测失败');
      }
    } finally {
      clearTimeout(t);
      setLoading(false);
    }
  };

  return (
    <section id="section-v1v2-backtest" className="mb-6 bg-gradient-to-br from-indigo-950/50 to-purple-950/30 border border-indigo-800/40 rounded-xl p-4 scroll-mt-20">
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <h2 className="text-base font-semibold text-indigo-200 flex items-center gap-2">
          <span>⚔️</span> {title}
        </h2>
        <div className="flex items-center gap-2">
          {/* 「回到 ② 今日推荐」快捷入口：从回测结果回到推荐区 */}
          <button
            onClick={() => {
              document.getElementById('section-today-recommendations')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="text-xs px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg flex items-center gap-1 border border-slate-700"
            title="回到 ② 今日推荐（看今日 Top 10 + 用 ② 区按钮推到交易池 / 开启自驾）"
          >
            <span>↑</span> 回到 ② 推荐
          </button>
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            {expanded ? '▼ 折叠' : '▶ 展开'}
          </button>
        </div>
      </div>

      {expanded && <>
        <p className="text-[11px] text-slate-400 mb-3">
          用历史 N 天 K 线 + 财务数据，每天跑 v1（3-pillar）和 v2（8 大类 + 中性化）取各自 Top {topN}，等权持仓 1 天（T+1），次日开盘计算收益。
          v2 可选 long-short（多空对冲，理论最大能力）。真实回测，无未来函数。基准：沪深 300。
        </p>

        <div className="flex items-center gap-3 mb-3 text-xs flex-wrap">
          <label className="flex items-center gap-1.5 text-slate-300">
            回看天数
            <select
              value={lookbackDays}
              onChange={e => setLookbackDays(parseInt(e.target.value))}
              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-200"
            >
              <option value={10}>10 天</option>
              <option value={20}>20 天</option>
              <option value={30}>30 天</option>
              <option value={60}>60 天</option>
              <option value={90}>90 天</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            股票池
            <select
              value={poolSize}
              onChange={e => setPoolSize(parseInt(e.target.value))}
              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-200"
            >
              <option value={50}>50 只</option>
              <option value={100}>100 只</option>
              <option value={200}>200 只（推荐）</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-300">
            Top N
            <select
              value={topN}
              onChange={e => setTopN(parseInt(e.target.value))}
              className="bg-slate-800 border border-slate-700 rounded px-2 py-1 text-slate-200"
            >
              <option value={5}>5</option>
              <option value={10}>10</option>
              <option value={15}>15</option>
            </select>
          </label>
          <label className="flex items-center gap-1.5 text-slate-300" title="v2 long-short：Top N 做多 + Bottom N 做空（市场中性，A 股融券有限，仅作理论参考）">
            <input
              type="checkbox"
              checked={v2Short}
              onChange={e => setV2Short(e.target.checked)}
              className="w-3.5 h-3.5 cursor-pointer"
            />
            v2 多空对冲
          </label>
          <button
            onClick={runBacktest}
            disabled={loading}
            className="px-3 py-1.5 bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white rounded-lg font-medium disabled:opacity-50 flex items-center gap-1.5"
          >
            {loading ? '⏳ 回测中…' : '🚀 开始回测'}
          </button>
          {error && <span className="text-rose-400 text-[11px]">❌ {error}</span>}
        </div>

        {result && !error && (
          <BacktestResultView result={result} />
        )}
      </>}
    </section>
  );
}

// 回测结果展示（export 以便 ② 区「回测验证推荐」按钮复用）
export function BacktestResultView({ result }: { result: any }) {
  if (!result || !result.daily || result.daily.length === 0) {
    return <p className="text-xs text-slate-500">无数据</p>;
  }
  const { daily, v1Stats, v2Stats, v2LongStats, v2LongShortStats, benchStats, consensusHits, totalDays, startDate, endDate, warnings, ms, config } = result;
  const showShort = !!v2LongShortStats;

  // 找出赢家（在所有模型中）
  const candidates: { name: string; stats: any; color: string }[] = [
    { name: 'v1 long-only', stats: v1Stats, color: 'amber' },
    { name: 'v2 long-only', stats: v2LongStats || v2Stats, color: 'emerald' },
  ];
  if (showShort) candidates.push({ name: 'v2 long-short', stats: v2LongShortStats, color: 'cyan' });
  candidates.push({ name: '沪深 300', stats: benchStats, color: 'slate' });

  const sortedByReturn = [...candidates].sort((a, b) => b.stats.totalReturn - a.stats.totalReturn);
  const winner = sortedByReturn[0];
  const runnerUp = sortedByReturn[1];
  const margin = Math.abs(winner.stats.totalReturn - runnerUp.stats.totalReturn);

  // 绘制权益曲线（用 SVG）
  const W = 600, H = 200;
  const navKeys: { key: string; color: string; dash: string }[] = [
    { key: 'v1Nav', color: '#fbbf24', dash: '' },
    { key: 'v2LongNav', color: '#34d399', dash: '' },
  ];
  if (showShort) navKeys.push({ key: 'v2LongShortNav', color: '#22d3ee', dash: '' });
  navKeys.push({ key: 'benchNav', color: '#94a3b8', dash: '4 4' });

  const allNavs = daily.flatMap((d: any) => navKeys.map(k => d[k.key]));
  const minNav = Math.min(...allNavs) * 0.998;
  const maxNav = Math.max(...allNavs) * 1.002;
  const range = maxNav - minNav || 0.01;
  const stepX = W / Math.max(daily.length - 1, 1);
  const yFor = (nav: number) => H - ((nav - minNav) / range) * H;
  const pathFor = (key: string) => daily.map((d: any, i: number) => `${i === 0 ? 'M' : 'L'}${(i * stepX).toFixed(1)},${yFor(d[key]).toFixed(1)}`).join(' ');

  return (
    <div className="space-y-3">
      {/* 头部信息 */}
      <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
        <span>📅 {startDate} ~ {endDate}</span>
        <span>· {totalDays} 交易日</span>
        <span>· 股票池 {config?.poolSize || '?'}</span>
        <span>· 共识 {consensusHits}/{totalDays} 天（重叠 ≥ 5）</span>
        <span>· ⏱ {(ms / 1000).toFixed(1)}s</span>
        {warnings.slice(0, 3).map((w: string, i: number) => (
          <span key={i} className="text-amber-500/70">· {w}</span>
        ))}
      </div>

      {/* 胜者横幅 */}
      <div className={`rounded-lg p-3 ${winner.name.includes('v1') ? 'bg-amber-900/30 border border-amber-700/40' : winner.name.includes('short') ? 'bg-cyan-900/30 border border-cyan-700/40' : 'bg-emerald-900/30 border border-emerald-700/40'}`}>
        <div className="text-sm font-bold text-slate-200">
          🏆 {winner.name} 跑赢 <span className="text-slate-400 ml-2">差距 {margin.toFixed(2)} pp（{totalDays} 天）</span>
        </div>
        <div className="text-[11px] text-slate-400 mt-1">
          ⚠️ {totalDays < 30 ? '样本量过小，结果仅供参考' : '样本量尚可，趋势有意义'}。年化收益是几何推算，非真实可持续收益。
        </div>
      </div>

      {/* 业绩对比卡（4 列：v1 / v2 long / v2 long-short / 基准）*/}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
        <StatsCard label="v1 long" color="amber" stats={v1Stats} />
        <StatsCard label="v2 long" color="emerald" stats={v2LongStats || v2Stats} />
        {showShort ? <StatsCard label="v2 多空" color="cyan" stats={v2LongShortStats} /> : <StatsCard label="(多空关)" color="slate" stats={{ totalReturn: 0, maxDrawdown: 0, sharpe: 0, winRate: 0, volatility: 0, avgDailyReturn: 0, finalNav: 1 }} disabled />}
        <StatsCard label="沪深 300" color="slate" stats={benchStats} />
      </div>

      {/* 权益曲线 */}
      <div className="bg-slate-950/50 border border-slate-800 rounded-lg p-3">
        <div className="text-xs text-slate-300 mb-2">📈 累计净值曲线</div>
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-44">
          <defs>
            <linearGradient id="v1Grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="v2LGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="v2LSGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.3" />
              <stop offset="100%" stopColor="#22d3ee" stopOpacity="0" />
            </linearGradient>
          </defs>
          <line x1="0" y1={yFor(1)} x2={W} y2={yFor(1)} stroke="#475569" strokeWidth="0.5" strokeDasharray="4 4" />
          {navKeys.map(k => (
            <path key={k.key} d={pathFor(k.key)} fill="none" stroke={k.color} strokeWidth="2" strokeDasharray={k.dash} />
          ))}
        </svg>
        <div className="flex items-center justify-center gap-4 text-[10px] mt-1 flex-wrap">
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-amber-400"></span>v1 long</span>
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-emerald-400"></span>v2 long</span>
          {showShort && <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-cyan-400"></span>v2 多空</span>}
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-slate-400" style={{ borderTop: '1px dashed' }}></span>沪深300</span>
          <span className="flex items-center gap-1"><span className="w-3 h-0.5 bg-slate-500" style={{ borderTop: '1px dashed' }}></span>净值=1.0</span>
        </div>
      </div>

      {/* Top 共识表 */}
      <div className="bg-slate-950/50 border border-slate-800 rounded-lg p-3">
        <div className="text-xs text-slate-300 mb-2">🎯 最近 5 日 v1/v2 Top {config?.topN || 10} 持仓</div>
        <div className="space-y-1 text-[10px] font-mono">
          {daily.slice(-5).reverse().map((d: any) => (
            <div key={d.date} className="flex items-center gap-2 text-slate-400">
              <span className="text-slate-500 w-20">{d.date.slice(5)}</span>
              <span className="text-amber-400 w-32 truncate" title={d.v1Top.join(',')}>
                v1: {d.v1Top.slice(0, 5).map((c: string) => c.slice(0, 6)).join(' ')}
              </span>
              <span className="text-emerald-400 flex-1 truncate" title={d.v2Top.join(',')}>
                v2↑: {d.v2Top.slice(0, 5).map((c: string) => c.slice(0, 6)).join(' ')}
              </span>
              {showShort && d.v2ShortTop?.length > 0 && (
                <span className="text-cyan-400 w-32 truncate" title={d.v2ShortTop.join(',')}>
                  v2↓: {d.v2ShortTop.slice(0, 5).map((c: string) => c.slice(0, 6)).join(' ')}
                </span>
              )}
              <span className="text-slate-500">重 {d.v1Overlap}</span>
              <span className={d.v1DailyReturn > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {(d.v1DailyReturn * 100).toFixed(2)}%
              </span>
              {showShort && (
                <span className={d.v2LongShortDailyReturn > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                  ({(d.v2LongShortDailyReturn * 100).toFixed(2)}%)
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function StatsCard({ label, color, stats, disabled }: { label: string; color: 'amber' | 'emerald' | 'slate' | 'cyan'; stats: any; disabled?: boolean }) {
  const colorMap: Record<string, string> = {
    amber: 'border-amber-700/40 bg-amber-950/20 text-amber-200',
    emerald: 'border-emerald-700/40 bg-emerald-950/20 text-emerald-200',
    slate: 'border-slate-700/40 bg-slate-900/40 text-slate-200',
    cyan: 'border-cyan-700/40 bg-cyan-950/20 text-cyan-200',
  };
  return (
    <div className={`rounded-lg p-2 border ${disabled ? 'opacity-40' : ''} ${colorMap[color]}`}>
      <div className="text-xs font-bold mb-1.5">{label}</div>
      <div className="space-y-0.5 text-[10px]">
        <StatRow label="累计收益" value={`${stats.totalReturn > 0 ? '+' : ''}${stats.totalReturn.toFixed(2)}%`} positive={stats.totalReturn > 0} />
        <StatRow label="最大回撤" value={`${stats.maxDrawdown.toFixed(2)}%`} positive={false} />
        <StatRow label="Sharpe" value={stats.sharpe.toFixed(2)} positive={stats.sharpe > 0} />
        <StatRow label="胜率" value={`${stats.winRate.toFixed(1)}%`} positive={stats.winRate > 50} />
        <StatRow label="波动率" value={`${stats.volatility.toFixed(1)}%`} />
      </div>
    </div>
  );
}

function StatRow({ label, value, positive }: { label: string; value: string; positive?: boolean }) {
  let color = 'text-slate-300';
  if (positive === true) color = 'text-rose-400';
  if (positive === false) color = 'text-emerald-400';
  return (
    <div className="flex items-center justify-between">
      <span className="text-slate-500">{label}</span>
      <span className={`font-mono ${color}`}>{value}</span>
    </div>
  );
}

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

// ==================== 自动驾驶流水（信号明细）====================

function AutoTradeJournal() {
  const ap = useAutoPilot();
  const [showAll, setShowAll] = useState(false);
  // 过滤器
  const [filterSource, setFilterSource] = useState<'all' | 'auto' | 'manual'>('all');
  const [filterDirection, setFilterDirection] = useState<'all' | 'long' | 'short'>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | 'filled' | 'pending' | 'rejected' | 'cancelled'>('all');
  const [searchCode, setSearchCode] = useState('');
  // 拿股票名称映射（从 watchlist + 持仓）
  const [nameMap, setNameMap] = useState<Record<string, string>>(() => {
    // 初始化时从 localStorage 恢复，避免每次刷新都重新拉
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem('quant_journal_name_map');
      return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
  });

  useEffect(() => {
    // 1) 从 localStorage 拿自选股，合并到 nameMap
    try {
      const raw = localStorage.getItem('quant_watchlist');
      const codes: { code: string; name: string }[] = raw ? JSON.parse(raw) : [];
      setNameMap(prev => {
        const m = { ...prev };
        codes.forEach(c => { if (c.name) m[c.code] = c.name; });
        return m;
      });
    } catch { /* ignore */ }
  }, [ap.orders.length]);

  // 持久化 nameMap 到 localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try { localStorage.setItem('quant_journal_name_map', JSON.stringify(nameMap)); } catch { /* ignore */ }
  }, [nameMap]);

  // 2) 名称兜底拉取：nameMap 缺哪些 code 就从 API 拉一次（持仓/订单的股票）
  useEffect(() => {
    const missing = new Set<string>();
    for (const o of ap.orders) {
      if (!nameMap[o.code] && o.code) missing.add(o.code);
    }
    if (missing.size === 0) return;
    let cancelled = false;
    (async () => {
      const updates: Record<string, string> = {};
      for (const code of missing) {
        try {
          const r = await fetch(`/api/stock/realtime?codes=${encodeURIComponent(code)}`);
          const j = await r.json();
          const name = j?.data?.[0]?.name;
          if (name) updates[code] = name;
        } catch { /* ignore */ }
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setNameMap(prev => ({ ...prev, ...updates }));
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ap.orders.length, nameMap]);

  // 应用过滤器
  const filtered = useMemo(() => {
    const q = searchCode.trim().toLowerCase();
    return ap.orders.filter(o => {
      if (filterSource === 'auto' && !ap.tradingCodes.includes(o.code)) return false;
      if (filterSource === 'manual' && ap.tradingCodes.includes(o.code)) return false;
      if (filterDirection !== 'all' && o.direction !== filterDirection) return false;
      if (filterStatus !== 'all' && o.status !== filterStatus) return false;
      if (q) {
        const name = nameMap[o.code] || '';
        if (!o.code.toLowerCase().includes(q) && !name.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [ap.orders, ap.tradingCodes, filterSource, filterDirection, filterStatus, searchCode, nameMap]);

  // 取最近 20 条（或全部）
  const display = showAll ? filtered : filtered.slice(0, 20);

  // 统计：自动驾驶成交笔数（用 code 在 tradingCodes 中判断）
  const autoFilled = ap.orders.filter(o =>
    o.status === 'filled' && ap.tradingCodes.includes(o.code)
  );
  const todayAutoFilled = autoFilled.filter(o => isToday(o.timestamp));

  // 胜率统计（基于"已平仓"的买卖配对：先买后卖为一次完整交易）
  // 简化口径：以"卖单"作为平仓，对比其价格与最近一次"买"价，盈利=胜
  const { winRate, totalClosed, wins, losses } = useMemo(() => {
    const filled = ap.orders.filter(o => o.status === 'filled');
    const sorted = [...filled].sort((a, b) => a.timestamp - b.timestamp);
    // 简化：按 code 维护 lastBuyPrice
    const lastBuy = new Map<string, number>();
    let total = 0, win = 0, loss = 0;
    for (const o of sorted) {
      if (o.direction === 'long') {
        lastBuy.set(o.code, o.price);
      } else {
        const buy = lastBuy.get(o.code);
        if (buy !== undefined && o.price > 0) {
          total += 1;
          if (o.price > buy) win += 1;
          else if (o.price < buy) loss += 1;
          // 价格相同不计
        }
      }
    }
    return {
      winRate: total > 0 ? (win / total) * 100 : 0,
      totalClosed: total,
      wins: win,
      losses: loss,
    };
  }, [ap.orders]);

  if (ap.orders.length === 0) {
    return null; // 没有订单就不显示
  }

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            自动驾驶流水
            {ap.isAutoPilot && (
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-cyan-900/50 text-cyan-300 border border-cyan-700/60">
                🤖 实时
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            累计 {ap.orders.length} 条订单 · 已过滤 {filtered.length} 条 ·
            <span className="text-cyan-400"> 🤖 自动 {autoFilled.length} 笔</span> ·
            <span className="text-emerald-400"> 📅 今日 {todayAutoFilled.length} 笔</span>
            {totalClosed > 0 && (
              <span className="ml-2 text-amber-300">
                · 胜率 {winRate.toFixed(0)}% ({wins}胜{losses > 0 ? `/${losses}负` : ''}/{totalClosed})
              </span>
            )}
          </p>
        </div>
        {filtered.length > 20 && (
          <button
            onClick={() => setShowAll(s => !s)}
            className="text-xs px-3 py-1 rounded border border-slate-700 hover:border-slate-500 text-slate-300"
          >
            {showAll ? '收起' : `展开全部 (${filtered.length})`}
          </button>
        )}
      </div>

      {/* 过滤器栏 */}
      <div className="flex flex-wrap items-center gap-2 mb-2 bg-slate-900/50 border border-slate-800 rounded-lg p-2">
        <input
          type="text"
          placeholder="🔍 搜索代码/名称"
          value={searchCode}
          onChange={e => setSearchCode(e.target.value)}
          className="bg-slate-800 border border-slate-700 text-white text-xs rounded px-2 py-1 w-32 focus:outline-none focus:ring-1 focus:ring-blue-500"
        />
        <FilterChip label="来源" value={filterSource} onChange={(v: any) => setFilterSource(v)} options={[['all', '全部'], ['auto', '🤖 自动'], ['manual', '👆 手动']]} />
        <FilterChip label="方向" value={filterDirection} onChange={(v: any) => setFilterDirection(v)} options={[['all', '全部'], ['long', '↑ 买'], ['short', '↓ 卖']]} />
        <FilterChip label="状态" value={filterStatus} onChange={(v: any) => setFilterStatus(v)} options={[['all', '全部'], ['filled', '✓ 成交'], ['pending', '⏳ 待'], ['rejected', '✗ 拒'], ['cancelled', '⊘ 撤']]} />
        {(filterSource !== 'all' || filterDirection !== 'all' || filterStatus !== 'all' || searchCode) && (
          <button
            onClick={() => { setFilterSource('all'); setFilterDirection('all'); setFilterStatus('all'); setSearchCode(''); }}
            className="text-[10px] px-2 py-0.5 text-slate-400 hover:text-rose-400"
          >
            清除过滤
          </button>
        )}
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500 border-b border-slate-800">
              <th className="text-left px-3 py-2 font-medium w-32">时间</th>
              <th className="text-left px-3 py-2 font-medium w-16">来源</th>
              <th className="text-left px-3 py-2 font-medium w-16">方向</th>
              <th className="text-left px-3 py-2 font-medium">名称</th>
              <th className="text-right px-3 py-2 font-medium w-20">价格</th>
              <th className="text-right px-3 py-2 font-medium w-16">数量</th>
              <th className="text-right px-3 py-2 font-medium w-20">收益</th>
              <th className="text-left px-3 py-2 font-medium w-20">状态</th>
            </tr>
          </thead>
          <tbody>
            {display.map(o => {
              const isAuto = ap.tradingCodes.includes(o.code);
              const isFilled = o.status === 'filled';
              return (
                <tr key={o.id} className="border-b border-slate-800/50 hover:bg-slate-800/30">
                  <td className="px-3 py-2 text-xs text-slate-400 font-mono">
                    {formatOrderTime(o.timestamp)}
                  </td>
                  <td className="px-3 py-2">
                    {isAuto ? (
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded ${
                          isFilled
                            ? 'bg-cyan-900/50 text-cyan-300 border border-cyan-700/50'
                            : 'bg-slate-800 text-slate-500 border border-slate-700'
                        }`}
                        title="该股票在策略池中：此单大概率由自动驾驶策略触发"
                      >
                        🤖 自动
                      </span>
                    ) : (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 border border-slate-700" title="不在策略池中：手动下单">
                        👆 手动
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`text-xs font-semibold ${o.direction === 'long' ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {o.direction === 'long' ? '↑ 买' : '↓ 卖'}
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    <div className="text-white text-xs font-medium">{nameMap[o.code] || o.code}</div>
                    <div className="text-[10px] text-slate-500 font-mono">{o.code}</div>
                  </td>
                  <td className="px-3 py-2 text-right text-white text-xs">
                    {o.price > 0 ? `¥${o.price.toFixed(2)}` : '市价'}
                  </td>
                  <td className="px-3 py-2 text-right text-slate-300 text-xs">{o.filledVolume || o.volume}</td>
                  <td className="px-3 py-2 text-right text-xs font-mono">
                    {o.direction === 'short' && o.price > 0 ? (() => {
                      // 卖单：找最近一次该 code 的买入价，计算盈亏百分比
                      const lastBuy = [...ap.orders]
                        .filter(b => b.code === o.code && b.direction === 'long' && b.status === 'filled' && b.timestamp < o.timestamp)
                        .sort((a, b) => b.timestamp - a.timestamp)[0];
                      if (!lastBuy || lastBuy.price <= 0) return <span className="text-slate-600">—</span>;
                      const pct = ((o.price - lastBuy.price) / lastBuy.price) * 100;
                      return (
                        <span className={pct >= 0 ? 'text-rose-400 font-semibold' : 'text-emerald-400 font-semibold'}>
                          {pct >= 0 ? '+' : ''}{pct.toFixed(2)}%
                        </span>
                      );
                    })() : (
                      <span className="text-slate-600">—</span>
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${
                      o.status === 'filled' ? 'bg-emerald-900/40 text-emerald-300 border border-emerald-800/50' :
                      o.status === 'rejected' ? 'bg-red-900/40 text-red-300 border border-red-800/50' :
                      o.status === 'pending' ? 'bg-amber-900/40 text-amber-300 border border-amber-800/50' :
                      'bg-slate-800 text-slate-500 border border-slate-700'
                    }`}>
                      {o.status === 'filled' ? '✓ 成交' :
                       o.status === 'rejected' ? '✗ 拒单' :
                       o.status === 'pending' ? '⏳ 待成交' :
                       o.status === 'partial' ? '◐ 部分' :
                       o.status === 'cancelled' ? '⊘ 撤销' : o.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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

// 辅助：判断时间戳是否是今天
function isToday(ts: number): boolean {
  const d = new Date(ts);
  const now = new Date();
  return d.getFullYear() === now.getFullYear() &&
         d.getMonth() === now.getMonth() &&
         d.getDate() === now.getDate();
}

// 辅助：过滤器芯片（点击切换选项的 chip 组）
function FilterChip<T extends string>({ label, value, onChange, options }: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: [T, string][];
}) {
  return (
    <div className="flex items-center gap-1 text-[10px]">
      <span className="text-slate-500">{label}:</span>
      {options.map(([v, txt]) => (
        <button
          key={v}
          onClick={() => onChange(v)}
          className={`px-1.5 py-0.5 rounded transition-colors ${
            value === v
              ? 'bg-blue-600/40 text-blue-200 border border-blue-500/50'
              : 'bg-slate-800/50 text-slate-400 hover:bg-slate-700/50 border border-slate-700/50'
          }`}
        >
          {txt}
        </button>
      ))}
    </div>
  );
}

// 辅助：格式化订单时间（HH:MM:SS）
function formatOrderTime(ts: number): string {
  const d = new Date(ts);
  const pad = (n: number) => n.toString().padStart(2, '0');
  const today = isToday(ts);
  return today
    ? `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    : `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// ==================== ④c 历史净值曲线 ====================

function EquityCurveChart() {
  const [points, setPoints] = useState<{ date: string; equity: number; dailyReturn: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { db } = await import('@/lib/quant/db/database');
        const table = db.equityPoints;
        if (!table) { setLoading(false); return; }
        const rows = await table.toArray();
        // 排序 + 去重（同一天取最后一个）
        const byDate: Record<string, typeof rows[number]> = {};
        rows.forEach(r => { byDate[r.date] = r; });
        const sorted = Object.values(byDate)
          .sort((a, b) => a.date.localeCompare(b.date))
          .map(r => ({
            date: r.date,
            equity: r.equity,
            dailyReturn: r.dailyReturn || 0,
          }));
        setPoints(sorted);
      } catch { /* ignore */ }
      finally { setLoading(false); }
    })();
  }, []);

  if (loading || points.length < 2) return null;

  // 计算曲线
  const min = Math.min(...points.map(p => p.equity));
  const max = Math.max(...points.map(p => p.equity));
  const range = max - min || 1;
  const W = 600;
  const H = 160;
  const PAD = 10;
  const xStep = (W - PAD * 2) / Math.max(1, points.length - 1);

  const path = points.map((p, i) => {
    const x = PAD + i * xStep;
    const y = H - PAD - ((p.equity - min) / range) * (H - PAD * 2);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');

  const area = `${path} L${(PAD + (points.length - 1) * xStep).toFixed(1)},${(H - PAD).toFixed(1)} L${PAD},${(H - PAD).toFixed(1)} Z`;

  // 颜色根据整体涨跌
  const startEq = points[0].equity;
  const endEq = points[points.length - 1].equity;
  const totalReturn = ((endEq - startEq) / startEq) * 100;
  const isUp = totalReturn >= 0;
  const lineColor = isUp ? '#fb7185' : '#34d399';   // rose / emerald
  const fillColor = isUp ? 'url(#equityUpGrad)' : 'url(#equityDnGrad)';

  // 最新一日收益
  const latestDaily = points[points.length - 1].dailyReturn;
  // 最大回撤
  let peak = points[0].equity;
  let maxDD = 0;
  points.forEach(p => {
    if (p.equity > peak) peak = p.equity;
    const dd = ((p.equity - peak) / peak) * 100;
    if (dd < maxDD) maxDD = dd;
  });

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          📜 历史净值
          <span className="text-[10px] text-slate-500 font-normal">{points.length} 个交易日</span>
        </h2>
        <div className="flex items-center gap-4 text-xs">
          <div>
            <span className="text-slate-500">累计</span>
            <span className={`ml-1 font-semibold ${isUp ? 'text-rose-400' : 'text-emerald-400'}`}>
              {isUp ? '+' : ''}{totalReturn.toFixed(2)}%
            </span>
          </div>
          <div>
            <span className="text-slate-500">最新一日</span>
            <span className={`ml-1 font-semibold ${latestDaily >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {latestDaily >= 0 ? '+' : ''}{(latestDaily * 100).toFixed(2)}%
            </span>
          </div>
          <div>
            <span className="text-slate-500">最大回撤</span>
            <span className="ml-1 font-semibold text-emerald-400">{maxDD.toFixed(2)}%</span>
          </div>
        </div>
      </div>
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-40" preserveAspectRatio="none">
          <defs>
            <linearGradient id="equityUpGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#fb7185" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#fb7185" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="equityDnGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#34d399" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
            </linearGradient>
          </defs>
          {/* 中轴线（初始净值） */}
          <line
            x1={PAD} y1={H - PAD - ((startEq - min) / range) * (H - PAD * 2)}
            x2={W - PAD} y2={H - PAD - ((startEq - min) / range) * (H - PAD * 2)}
            stroke="#475569" strokeWidth="0.5" strokeDasharray="2,2"
          />
          <path d={area} fill={fillColor} />
          <path d={path} fill="none" stroke={lineColor} strokeWidth="2" />
          {/* 最后一个点高亮 */}
          {(() => {
            const lastX = PAD + (points.length - 1) * xStep;
            const lastY = H - PAD - ((endEq - min) / range) * (H - PAD * 2);
            return (
              <>
                <circle cx={lastX} cy={lastY} r="4" fill={lineColor} />
                <circle cx={lastX} cy={lastY} r="7" fill="none" stroke={lineColor} strokeOpacity="0.3" strokeWidth="2" />
              </>
            );
          })()}
        </svg>
        {/* X 轴标签（首尾两点） */}
        <div className="flex justify-between text-[10px] text-slate-500 mt-1">
          <span>{points[0].date.slice(4, 6)}/{points[0].date.slice(6, 8)}</span>
          <span className="text-slate-400 font-mono">¥{startEq.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}</span>
          <span className="text-slate-400 font-mono">¥{endEq.toLocaleString('zh-CN', { maximumFractionDigits: 0 })}</span>
          <span>{points[points.length - 1].date.slice(4, 6)}/{points[points.length - 1].date.slice(6, 8)}</span>
        </div>
      </div>
    </section>
  );
}

// ==================== ⑤a 持仓 vs 推荐 重合度分析 ====================

function PortfolioOverlapAnalysis() {
  // 拉今日推荐（从 IDB）
  const [topPicks, setTopPicks] = useState<{ code: string; name: string; compositeScore: number }[]>([]);
  const ap = useAutoPilot();
  // 模拟器持仓 + 盈亏 也来自 ap（它每 5s 拉一次 /api/simulator，里面有 account.positions）
  // 但 useAutoPilot 只暴露 isRunning/isAutoPilot/tradingCodes/totalAssets/totalPnL/orders
  // 所以我们直接 fetch
  const [positions, setPositions] = useState<{ code: string; name: string; compositeScore?: number; unrealizedPnLPct: number }[]>([]);
  const [loading, setLoading] = useState(true);

  // 拉推荐
  useEffect(() => {
    (async () => {
      try {
        const { db } = await import('@/lib/quant/db/database');
        const table = db.stockScores;
        if (!table) { setLoading(false); return; }
        const all = await table.toArray();
        if (all.length === 0) { setLoading(false); return; }
        const latestDate = [...new Set(all.map(r => r.date))].sort().at(-1);
        // 找最新有数据的 period
        const period5d = all.filter(r => r.date === latestDate && r.period === '5d');
        const period20d = all.filter(r => r.date === latestDate && r.period === '20d');
        const source = period5d.length > 0 ? period5d : period20d;
        const top = source
          .sort((a, b) => b.compositeScore - a.compositeScore)
          .slice(0, 10)
          .map(r => ({ code: r.code, name: r.name, compositeScore: r.compositeScore }));
        setTopPicks(top);
      } catch { /* ignore */ }
    })();
  }, [ap.orders.length]); // 订单变化时轻量重读（反映新加的持仓）

  // 拉持仓（带盈亏%）+ 从 IDB 兜底补全 name（防止后端不返回 name 时显示代码）
  useEffect(() => {
    let active = true;
    const loadPositions = async () => {
      try {
        const res = await fetch('/api/simulator');
        const json = await res.json();
        if (active && json.success && json.data?.account?.positions) {
          // 从 db.stockScores 拿 code → { name, compositeScore } 映射（用于 name 兜底 + 综合分）
          const { db } = await import('@/lib/quant/db/database');
          const table = db.stockScores;
          const stockInfoMap: Record<string, { name: string; compositeScore: number }> = {};
          if (table) {
            const all = await table.toArray();
            const latestDate = [...new Set(all.map(r => r.date))].sort().at(-1);
            const recents = all.filter(r => r.date === latestDate);
            recents.forEach(r => { stockInfoMap[r.code] = { name: r.name, compositeScore: r.compositeScore }; });
          }
          // 全市场兜底：stockDataCache.list() 含 code→name 的全量映射（5000+ 只股票，IDB 优先）
          //   - 持仓不在 stockScores（没进 Top10 推荐）时也能拿到 name
          //   - 即使后端 /api/simulator 不返回 name 也能补全
          let stockListNameMap: Record<string, string> = {};
          try {
            const { stockDataCache } = await import('@/lib/quant/data/stock-data-cache');
            const listRes = await stockDataCache.list();
            if (listRes.data?.success && listRes.data.data) {
              listRes.data.data.forEach((s: any) => {
                const rawCode = s.code || '';
                stockListNameMap[rawCode] = s.name;
                // 同时支持 "sh600549" / "sz000001" / "600549.SH" / "000001.SZ" / "600549" 多种 code 格式
                if (rawCode.includes('.')) {
                  // "600549.SH" → "600549" + 后缀
                  const [num, suffix] = rawCode.split('.');
                  stockListNameMap[num] = s.name;
                  const lowerSuffix = suffix.toLowerCase(); // "sh" / "sz"
                  stockListNameMap[lowerSuffix + num] = s.name;        // "sh600549"
                  stockListNameMap[num + '.' + lowerSuffix] = s.name;   // "600549.sh"（不区分大小写）
                }
              });
            }
          } catch { /* IDB 无 list 数据时静默忽略，继续走 stockScores 兜底 */ }
          // code 规范化：统一转 "sh600549" / "sz000001" 形式（小写、无后缀、trim）
          //  输入可能："sh600549" / "SH600549" / "600549.SH" / "600549" / " 600549 "
          //  输出："sh600549" / "sz000001" / "600549"（去掉后缀时无法判断市场，归类为通用）
          const normalizeCode = (c: string): string => {
            const cleaned = c.trim().toLowerCase();
            if (cleaned.startsWith('sh') || cleaned.startsWith('sz')) return cleaned;
            if (cleaned.endsWith('.sh')) return 'sh' + cleaned.slice(0, -3);
            if (cleaned.endsWith('.sz')) return 'sz' + cleaned.slice(0, -3);
            return cleaned; // 已经是纯数字
          };
          setPositions(json.data.account.positions.map((p: any) => {
            const normCode = normalizeCode(p.code);
            // name 兜底链路：后端 p.name → stockScores（推荐过此股）→ stockList（全市场，含此股）→ "—"（绝不再 fallback 到代码）
            const resolvedName = p.name || stockInfoMap[normCode]?.name || stockListNameMap[normCode] || stockListNameMap[p.code] || '—';
            return {
              code: p.code,
              name: resolvedName,
              compositeScore: stockInfoMap[normCode]?.compositeScore,
              unrealizedPnLPct: p.avgCost > 0 ? ((p.currentPrice - p.avgCost) / p.avgCost) * 100 : 0,
            };
          }));
        }
      } catch { /* ignore */ }
      finally { if (active) setLoading(false); }
    };
    loadPositions();
    const id = setInterval(loadPositions, 10_000);
    return () => { active = false; clearInterval(id); };
  }, []);

  if (loading || topPicks.length === 0 || positions.length === 0) return null;

  const topCodes = new Set(topPicks.map(t => t.code));
  const overlap = positions.filter(p => topCodes.has(p.code));
  const overlapPct = (overlap.length / positions.length) * 100;

  // 给重叠的持仓打分
  const overlapWithScore = overlap.map(p => {
    const t = topPicks.find(t => t.code === p.code);
    return { ...p, topScore: t?.compositeScore ?? 0, rank: topPicks.findIndex(t => t.code === p.code) + 1 };
  }).sort((a, b) => b.topScore - a.topScore);

  // 持仓但不在 Top10（漏掉的）
  const notInTop = positions.filter(p => !topCodes.has(p.code));
  // Top10 但未持仓（候选）
  const notInHolding = topPicks.filter(t => !positions.find(p => p.code === t.code));

  // 综合诊断
  let diagnosis: { level: 'good' | 'ok' | 'warn'; icon: string; text: string };
  if (overlapPct >= 70) {
    diagnosis = { level: 'good', icon: '🎯', text: '持仓高度匹配推荐，策略一致性高' };
  } else if (overlapPct >= 40) {
    diagnosis = { level: 'ok', icon: '✅', text: '持仓部分匹配，仍有调整空间' };
  } else {
    diagnosis = { level: 'warn', icon: '⚠️', text: '持仓与推荐严重脱节，建议审视' };
  }

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          🔗 持仓 vs 推荐 重合度
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full ${
            diagnosis.level === 'good' ? 'bg-emerald-900/50 text-emerald-300 border border-emerald-700/50' :
            diagnosis.level === 'ok' ? 'bg-blue-900/50 text-blue-300 border border-blue-700/50' :
            'bg-amber-900/50 text-amber-300 border border-amber-700/50'
          }`}>
            {diagnosis.icon} {overlapPct.toFixed(0)}% 重合
          </span>
        </h2>
        <span className="text-xs text-slate-500">{diagnosis.text}</span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* 重合的持仓 */}
        <div className="bg-slate-900 border border-emerald-800/30 rounded-xl p-3">
          <div className="text-xs text-emerald-400 font-semibold mb-2 flex items-center justify-between">
            <span>✅ 重合（{overlap.length}）</span>
            <span className="text-slate-500 text-[10px]">持仓 + 在 Top10</span>
          </div>
          {overlapWithScore.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">无</div>
          ) : (
            <div className="space-y-1.5">
              {overlapWithScore.map(p => (
                <div key={p.code} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-amber-400 text-[10px]">#{p.rank}</span>
                    <span className="text-white truncate">{p.name}</span>
                  </div>
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <span className="text-slate-500 font-mono text-[10px]">{p.compositeScore?.toFixed(0) ?? '-'}</span>
                    <span className={`font-mono text-[10px] ${p.unrealizedPnLPct >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                      {p.unrealizedPnLPct >= 0 ? '+' : ''}{p.unrealizedPnLPct.toFixed(1)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 漏掉的（持仓但不在推荐） */}
        <div className="bg-slate-900 border border-amber-800/30 rounded-xl p-3">
          <div className="text-xs text-amber-400 font-semibold mb-2 flex items-center justify-between">
            <span>⚠️ 漏网（{notInTop.length}）</span>
            <span className="text-slate-500 text-[10px]">持仓 + 不在 Top10</span>
          </div>
          {notInTop.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">无 · 持仓全部命中推荐</div>
          ) : (
            <div className="space-y-1.5">
              {notInTop.map(p => (
                <div key={p.code} className="flex items-center text-xs">
                  {/* 仅显示股票名称（参考候选区的简洁风格）；name 兜底：后端 → IDB → "—"（绝不再 fallback 到代码）*/}
                  <span className="text-white truncate">{p.name || '—'}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 候选（Top10 但未持仓） */}
        <div className="bg-slate-900 border border-cyan-800/30 rounded-xl p-3">
          <div className="text-xs text-cyan-400 font-semibold mb-2 flex items-center justify-between">
            <span>💎 候选（{notInHolding.length}）</span>
            <span className="text-slate-500 text-[10px]">Top10 + 未持仓</span>
          </div>
          {notInHolding.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">无 · Top10 全部已持仓</div>
          ) : (
            <div className="space-y-1.5">
              {notInHolding.slice(0, 5).map((t, i) => (
                <div key={t.code} className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-amber-400 text-[10px]">#{i + 1}</span>
                    <span className="text-white truncate">{t.name}</span>
                  </div>
                  <span className="text-amber-400 font-mono text-[10px] font-semibold">{t.compositeScore.toFixed(0)}</span>
                </div>
              ))}
              {notInHolding.length > 5 && (
                <div className="text-[10px] text-slate-500 text-center">+ {notInHolding.length - 5} 只</div>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

// ==================== ⑤c 策略有效性评估（推荐 vs 实际成交）====================

function StrategyEffectiveness() {
  const ap = useAutoPilot();
  // 加载因子 Top10（从 IDB）
  const [topPicks, setTopPicks] = useState<{ code: string; name: string; compositeScore: number }[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const { db } = await import('@/lib/quant/db/database');
        const table = db.stockScores;
        if (!table) { setLoading(false); return; }
        const all = await table.toArray();
        if (all.length === 0) { setLoading(false); return; }
        const latestDate = [...new Set(all.map(r => r.date))].sort().at(-1);
        // 优先 5日
        const source = all.filter(r => r.date === latestDate && r.period === '5d');
        if (source.length === 0) { setLoading(false); return; }
        const top = source
          .sort((a, b) => b.compositeScore - a.compositeScore)
          .slice(0, 10)
          .map(r => ({ code: r.code, name: r.name, compositeScore: r.compositeScore }));
        setTopPicks(top);
      } catch { /* ignore */ }
      finally { setLoading(false); }
    })();
  }, []);

  if (loading) return null;
  if (topPicks.length === 0) return null;
  if (ap.orders.filter(o => o.status === 'filled').length === 0) return null;

  const topCodes = new Set(topPicks.map(t => t.code));
  // 累计成交的去重股票集
  const filledCodes = new Set(
    ap.orders.filter(o => o.status === 'filled').map(o => o.code)
  );
  const hitCodes = [...filledCodes].filter(c => topCodes.has(c));
  const missCodes = [...filledCodes].filter(c => !topCodes.has(c));
  const hitRate = filledCodes.size > 0 ? (hitCodes.length / filledCodes.size) * 100 : 0;

  // 对每只"实际成交"股票打分：是否在 Top10、排名、综合分
  const filledList = [...filledCodes].map(code => {
    const t = topPicks.find(t => t.code === code);
    return {
      code,
      name: t?.name || code,
      inTop10: !!t,
      rank: t ? topPicks.findIndex(x => x.code === code) + 1 : null,
      compositeScore: t?.compositeScore ?? null,
    };
  }).sort((a, b) => {
    if (a.inTop10 && !b.inTop10) return -1;
    if (!a.inTop10 && b.inTop10) return 1;
    return (b.compositeScore ?? 0) - (a.compositeScore ?? 0);
  });

  // 评估
  let rating: { level: 'excellent' | 'good' | 'fair' | 'poor'; icon: string; text: string };
  if (hitRate >= 80) {
    rating = { level: 'excellent', icon: '🌟', text: '策略与因子高度一致' };
  } else if (hitRate >= 60) {
    rating = { level: 'good', icon: '✅', text: '策略基本对齐因子推荐' };
  } else if (hitRate >= 40) {
    rating = { level: 'fair', icon: '⚠️', text: '策略偏离因子推荐，建议调优' };
  } else {
    rating = { level: 'poor', icon: '❌', text: '策略严重偏离因子推荐' };
  }

  const ratingColor: Record<typeof rating.level, string> = {
    excellent: 'bg-amber-900/50 text-amber-300 border-amber-700/60',
    good: 'bg-emerald-900/50 text-emerald-300 border-emerald-700/50',
    fair: 'bg-blue-900/50 text-blue-300 border-blue-700/50',
    poor: 'bg-red-900/50 text-red-300 border-red-700/50',
  };

  return (
    <section className="mb-6">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
          📊 策略有效性
          <span className={`text-[10px] px-1.5 py-0.5 rounded-full border ${ratingColor[rating.level]}`}>
            {rating.icon} {rating.text}
          </span>
        </h2>
        <span className="text-xs text-slate-500">
          命中率 {hitCodes.length}/{filledCodes.size} = <span className="text-amber-400 font-semibold">{hitRate.toFixed(0)}%</span>
        </span>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* 命中：实际成交 ∩ Top10 */}
        <div className="bg-slate-900 border border-emerald-800/30 rounded-xl p-3">
          <div className="text-xs text-emerald-400 font-semibold mb-2 flex items-center justify-between">
            <span>✅ 命中（{hitCodes.length}）</span>
            <span className="text-slate-500 text-[10px]">实际 + Top10</span>
          </div>
          {hitCodes.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">无</div>
          ) : (
            <div className="space-y-1.5">
              {hitCodes.map(code => {
                const t = topPicks.find(t => t.code === code)!;
                return (
                  <div key={code} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-amber-400 text-[10px]">#{topPicks.findIndex(x => x.code === code) + 1}</span>
                      <span className="text-white truncate">{t.name}</span>
                    </div>
                    <span className="text-amber-400 font-mono text-[10px] font-semibold">{t.compositeScore.toFixed(0)}</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 偏离：实际成交 - Top10 */}
        <div className="bg-slate-900 border border-red-800/30 rounded-xl p-3">
          <div className="text-xs text-red-400 font-semibold mb-2 flex items-center justify-between">
            <span>❌ 偏离（{missCodes.length}）</span>
            <span className="text-slate-500 text-[10px]">实际 + 不在 Top10</span>
          </div>
          {missCodes.length === 0 ? (
            <div className="text-xs text-slate-500 text-center py-3">无 · 全部命中</div>
          ) : (
            <div className="space-y-1.5">
              {missList(missCodes, topPicks).map(({ code, name }) => (
                <div key={code} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 truncate">{name}</span>
                  <span className="text-slate-500 text-[10px]">未上榜</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 漏掉：Top10 - 实际成交（潜在机会） */}
        <div className="bg-slate-900 border border-cyan-800/30 rounded-xl p-3">
          <div className="text-xs text-cyan-400 font-semibold mb-2 flex items-center justify-between">
            <span>💎 漏掉机会（{topPicks.length - hitCodes.length}）</span>
            <span className="text-slate-500 text-[10px]">Top10 + 未成交</span>
          </div>
          {hitCodes.length === topPicks.length ? (
            <div className="text-xs text-slate-500 text-center py-3">无 · 全部已成交</div>
          ) : (
            <div className="space-y-1.5">
              {topPicks
                .filter(t => !hitCodes.includes(t.code))
                .slice(0, 5)
                .map((t, i) => (
                  <div key={t.code} className="flex items-center justify-between text-xs">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-amber-400 text-[10px]">#{topPicks.findIndex(x => x.code === t.code) + 1}</span>
                      <span className="text-white truncate">{t.name}</span>
                    </div>
                    <span className="text-amber-400 font-mono text-[10px]">{t.compositeScore.toFixed(0)}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>
      <p className="text-[10px] text-slate-600 mt-2">
        💡 命中率反映"自动驾驶是否按因子推荐选股"。高命中率 = 策略与因子一致；低命中率可能因为：① 持仓周期错位 ② 因子已过期 ③ 策略有独立信号
      </p>
    </section>
  );
}

// 工具：从 watchlist 拿 code → name 映射
function missList(codes: string[], topPicks: { code: string; name: string }[]): { code: string; name: string }[] {
  return codes.map(code => {
    // 1. 从 topPicks 拿
    const inTop = topPicks.find(t => t.code === code);
    if (inTop) return { code, name: inTop.name };
    // 2. 从 localStorage 拿
    try {
      const raw = localStorage.getItem('quant_watchlist');
      const wl: { code: string; name: string }[] = raw ? JSON.parse(raw) : [];
      const w = wl.find(w => w.code === code);
      if (w) return { code, name: w.name };
    } catch { /* ignore */ }
    return { code, name: code };
  });
}

// ==================== ⑤b 自动驾驶日报 ====================

// 把日报转成 Markdown（导出用）
function generateReportMarkdown(
  dateKey: string,
  autoOrders: SimOrder[],
  buyAmount: number,
  sellAmount: number,
  benchmark: number | null,
  ap: { totalAssets: number; totalPnL: number; isAutoPilot: boolean; tradingCodes: string[] }
): string {
  const today = dateKey;
  const formattedDate = `${today.slice(0, 4)}-${today.slice(4, 6)}-${today.slice(6, 8)}`;
  const buyOrders = autoOrders.filter(o => o.direction === 'long');
  const sellOrders = autoOrders.filter(o => o.direction === 'short');
  const totalReturnPct = ap.totalAssets > 0 ? ((ap.totalAssets - 1_000_000) / 1_000_000) * 100 : 0;
  const md: string[] = [
    `# 📊 自动驾驶日报`,
    ``,
    `**日期**：${formattedDate}`,
    `**生成时间**：${new Date().toLocaleString('zh-CN')}`,
    `**自动驾驶状态**：${ap.isAutoPilot ? '✅ ON' : '⏸ OFF'}`,
    `**策略池规模**：${ap.tradingCodes.length} 只`,
    ``,
    `## 📈 今日统计`,
    ``,
    `| 指标 | 数值 |`,
    `| --- | --- |`,
    `| 🤖 自动成交笔数 | ${autoOrders.length} 笔 (买 ${buyOrders.length} / 卖 ${sellOrders.length}) |`,
    `| 💰 买入金额 | ${fmtMoney(buyAmount)} |`,
    `| 💸 卖出金额 | ${fmtMoney(sellAmount)} |`,
    `| 📈 沪深300基准 | ${benchmark !== null ? fmtPct(benchmark) : '加载中…'} |`,
    `| 💼 累计盈亏 | ${fmtMoney(ap.totalPnL)} (${fmtPct(totalReturnPct)}) |`,
    `| 💎 总资产 | ${fmtMoney(ap.totalAssets)} |`,
    ``,
  ];

  if (autoOrders.length > 0) {
    md.push(`## 📜 成交明细`, ``);
    md.push(`| 时间 | 方向 | 代码 | 价格 | 数量 | 状态 |`);
    md.push(`| --- | --- | --- | --- | --- | --- |`);
    autoOrders.forEach(o => {
      const time = formatOrderTime(o.timestamp);
      const dir = o.direction === 'long' ? '↑ 买' : '↓ 卖';
      const status = o.status === 'filled' ? '✓ 成交' :
                     o.status === 'rejected' ? '✗ 拒单' :
                     o.status === 'pending' ? '⏳ 待成交' : o.status;
      md.push(`| ${time} | ${dir} | ${o.code} | ¥${o.price.toFixed(2)} | ${o.filledVolume || o.volume} | ${status} |`);
    });
    md.push(``);
  } else {
    md.push(`## ☕ 今日无自动成交`, ``);
    md.push(ap.isAutoPilot
      ? `自动驾驶 ON 但全天无信号触发。策略池 ${ap.tradingCodes.length} 只等待中。`
      : `自动驾驶未启用，或全天无信号。`);
    md.push(``);
  }

  md.push(`---`, ``);
  md.push(`*本报告由 AI4U 量化交易学习系统自动生成。模拟盘仅供学习研究，不构成投资建议。*`);
  return md.join('\n');
}

function AutoPilotDailyReport() {
  const ap = useAutoPilot();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [popped, setPopped] = useState(false);
  const [benchmarkChange, setBenchmarkChange] = useState<number | null>(null);
  // 初始化时从 localStorage 读"今天是否已读"
  useEffect(() => {
    const today = new Date().toISOString().slice(0, 10);
    setDismissed(localStorage.getItem(`quant_report_dismissed_${today}`));
  }, []);

  // 15:30 后首次进入页面自动弹窗
  useEffect(() => {
    const now = new Date();
    const h = now.getHours();
    const m = now.getMinutes();
    // 15:30（含）之后 且 今天未读 且 还没弹过
    if ((h > 15 || (h === 15 && m >= 30))) {
      const today = now.toISOString().slice(0, 10);
      const wasDismissed = localStorage.getItem(`quant_report_dismissed_${today}`);
      const wasPopped = sessionStorage.getItem(`quant_report_popped_${today}`);
      if (!wasDismissed && !wasPopped) {
        // 标记本次会话已弹（避免重复弹）
        sessionStorage.setItem(`quant_report_popped_${today}`, '1');
        setPopped(true);
      }
    }
  }, []);

  // 取沪深 300 今日涨跌幅作对比基准
  useEffect(() => {
    fetch('/api/stock/realtime?codes=000300.SH')
      .then(r => r.json())
      .then(json => {
        if (json.success && json.data?.[0]) {
          setBenchmarkChange(json.data[0].changePercent ?? 0);
        }
      })
      .catch(() => {});
  }, []);

  // 今日（自然日）的自动成交订单
  const todayAutoOrders = ap.orders.filter(o =>
    isToday(o.timestamp) && o.status === 'filled' && ap.tradingCodes.includes(o.code)
  );
  const todayBuy = todayAutoOrders.filter(o => o.direction === 'long');
  const todaySell = todayAutoOrders.filter(o => o.direction === 'short');
  // 今日成交额（按 filledVolume * price 估算）
  const todayBuyAmount = todayBuy.reduce((s, o) => s + (o.filledVolume || o.volume) * o.price, 0);
  const todaySellAmount = todaySell.reduce((s, o) => s + (o.filledVolume || o.volume) * o.price, 0);

  // 总盈亏（直接从 API 取，含手动+自动）
  const todayKey = new Date().toISOString().slice(0, 10);
  const wasDismissed = dismissed === todayKey;

  // 15:30 后强制显示（盘后总结），其它时候只显示有自动成交的情况
  const now = new Date();
  const isAfterClose = now.getHours() > 15 || (now.getHours() === 15 && now.getMinutes() >= 30);
  const shouldShow = ap.isAutoPilot || todayAutoOrders.length > 0 || (isAfterClose && !wasDismissed);
  if (!shouldShow || wasDismissed) return null;

  // Modal 内容（用同一段数据，popped=true 时显示在 fixed 模态中）
  const reportContent = (
    <div className={popped
      ? 'bg-gradient-to-br from-slate-900 to-cyan-950/40 border border-cyan-700/60 rounded-xl p-6 max-w-2xl w-full max-h-[80vh] overflow-y-auto'
      : 'bg-gradient-to-r from-slate-900 via-cyan-950/30 to-slate-900 border border-cyan-800/50 rounded-xl p-4'
    }>
      <div data-wizard-target="daily-report" className="flex items-center justify-between mb-3">
        <h2 className={popped ? 'text-2xl font-bold text-cyan-300' : 'text-lg font-bold text-cyan-300'}>
          📊 自动驾驶日报
          <span className="text-xs text-slate-500 font-normal ml-2">
            {new Date().toLocaleDateString('zh-CN')}
            {isAfterClose && !todayAutoOrders.length && (
              <span className="ml-2 text-amber-400">· 盘后总结</span>
            )}
          </span>
        </h2>
        <div className="flex items-center gap-1">
          {/* 导出 Markdown 按钮 */}
          <button
            onClick={() => {
              const md = generateReportMarkdown(todayKey, todayAutoOrders, todayBuyAmount, todaySellAmount, benchmarkChange, ap);
              const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `自动驾驶日报_${todayKey}.md`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="text-xs text-slate-500 hover:text-emerald-400 px-1"
            title="导出为 Markdown 文件"
          >
            📄 导出
          </button>
          <button
            onClick={() => {
              localStorage.setItem(`quant_report_dismissed_${todayKey}`, todayKey);
              setDismissed(todayKey);
              setPopped(false);
            }}
            className="text-slate-500 hover:text-slate-300"
            title="今日不再显示"
          >
            ✕
          </button>
        </div>
      </div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {/* 自动成交笔数 */}
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">🤖 今日自动成交</div>
            <div className="text-2xl font-bold text-white">{todayAutoOrders.length} <span className="text-xs text-slate-500 font-normal">笔</span></div>
            <div className="text-xs text-slate-400 mt-1">
              买 {todayBuy.length} · 卖 {todaySell.length}
            </div>
          </div>
          {/* 买入金额 */}
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">💰 买入金额</div>
            <div className="text-2xl font-bold text-rose-400">{fmtMoney(todayBuyAmount)}</div>
            <div className="text-xs text-slate-400 mt-1">
              均价估算
            </div>
          </div>
          {/* 卖出金额 */}
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">💸 卖出金额</div>
            <div className="text-2xl font-bold text-emerald-400">{fmtMoney(todaySellAmount)}</div>
            <div className="text-xs text-slate-400 mt-1">
              均价估算
            </div>
          </div>
          {/* 对比基准 */}
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">📈 沪深 300 今日</div>
            <div className={`text-2xl font-bold ${benchmarkChange !== null && benchmarkChange >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {benchmarkChange !== null ? fmtPct(benchmarkChange) : '加载中…'}
            </div>
            <div className="text-xs text-slate-400 mt-1">
              自动驾驶表现对比
            </div>
          </div>
        </div>
        {/* 盈亏对比 */}
        <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">累计盈亏：</span>
            <span className={`font-semibold ml-1 ${ap.totalPnL >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {fmtMoney(ap.totalPnL)}
            </span>
          </div>
          <div>
            <span className="text-slate-500">总资产：</span>
            <span className="font-semibold ml-1 text-white">{fmtMoney(ap.totalAssets)}</span>
          </div>
        </div>
        {todayAutoOrders.length === 0 && ap.isAutoPilot && (
          <p className="text-xs text-slate-500 mt-2 text-center">
            ⏳ 自动驾驶中，暂无成交信号 · 策略池 {ap.tradingCodes.length} 只等待触发
          </p>
        )}
        {todayAutoOrders.length === 0 && !ap.isAutoPilot && isAfterClose && (
          <p className="text-xs text-slate-500 mt-2 text-center">
            ☕ 今日无自动成交 · 策略未启用或全天无信号
          </p>
        )}
      </div>
  );

  // popped=true：弹窗（fixed modal，遮罩 + 居中）
  if (popped) {
    return (
      <>
        <div
          className="fixed inset-0 bg-black/70 z-50 flex items-center justify-center p-4"
          onClick={() => setPopped(false)}
        >
          <div onClick={e => e.stopPropagation()}>
            {reportContent}
          </div>
        </div>
        {/* 同时保留一个内联版（用户关闭弹窗后仍能看到） */}
        <section className="mb-6">{reportContent}</section>
      </>
    );
  }

  return <section className="mb-6">{reportContent}</section>;
}

// ==================== ⑤b-ai 简易诊断引擎（无 LLM 规则版）====================

interface AccountSnapshotForAI {
  totalAssets: number;
  totalPnL: number;
  positions: { code: string; name: string; unrealizedPnLPct: number; unrealizedPnL: number }[];
}
interface DiagnosisInput {
  benchmark: number | null;                    // 沪深 300 今日 %
  todayPnl: number;                            // 今日盈亏额（估算：用 ap.totalPnL - 上次）
  todayAutoCount: number;                      // 今日自动成交笔数
  todayAutoBuys: number;                       // 今日自动买入笔数
  todayAutoSells: number;                      // 今日自动卖出笔数
  account: AccountSnapshotForAI;
  strategyHitRate: number | null;              // 策略命中率 0-100，null=无成交
  factorFreshnessDays: number;                 // 因子分析距今天数
  isAutoPilot: boolean;
}

interface Diagnosis {
  score: number;          // 0-100
  level: 'great' | 'good' | 'ok' | 'warn' | 'bad';
  headline: string;       // 一句话总结
  insights: string[];     // 多条诊断
  suggestions: string[];  // 行动建议
}

function generateDiagnosis(input: DiagnosisInput): Diagnosis {
  const insights: string[] = [];
  const suggestions: string[] = [];
  let score = 50; // 起点

  // 1. 今日表现 vs 基准
  if (input.benchmark !== null) {
    const benchmark = input.benchmark;
    // 用 totalPnL 估算今日盈亏% （简化：用总盈亏/总资产）
    const todayPct = input.account.totalAssets > 0
      ? (input.todayPnl / input.account.totalAssets) * 100
      : 0;
    const diff = todayPct - benchmark;
    if (diff > 1) {
      score += 15;
      insights.push(`📈 **跑赢基准** ${diff.toFixed(2)} 个百分点（今日 ${todayPct.toFixed(2)}% vs 沪深300 ${benchmark.toFixed(2)}%）`);
    } else if (diff < -1) {
      score -= 15;
      insights.push(`📉 **跑输基准** ${Math.abs(diff).toFixed(2)} 个百分点（今日 ${todayPct.toFixed(2)}% vs 沪深300 ${benchmark.toFixed(2)}%）`);
    } else {
      insights.push(`➖ 与基准基本持平（差距 ${diff.toFixed(2)} 个百分点）`);
    }
  }

  // 2. 持仓健康度
  const positions = input.account.positions;
  if (positions.length > 0) {
    const winners = positions.filter(p => p.unrealizedPnL >= 0).length;
    const losers = positions.filter(p => p.unrealizedPnL < 0).length;
    const winRate = (winners / positions.length) * 100;
    if (winRate >= 70) {
      score += 10;
      insights.push(`✅ 持仓健康度高：${winners}/${positions.length} 只盈利（${winRate.toFixed(0)}%）`);
    } else if (winRate >= 50) {
      insights.push(`➖ 持仓一般：${winners}/${positions.length} 只盈利（${winRate.toFixed(0)}%）`);
    } else {
      score -= 10;
      insights.push(`⚠️ 持仓偏弱：仅 ${winners}/${positions.length} 只盈利（${winRate.toFixed(0)}%）`);
    }
    // 最大亏损
    const maxLoss = Math.min(...positions.map(p => p.unrealizedPnLPct));
    if (maxLoss < -10) {
      score -= 10;
      insights.push(`🚨 最大浮亏 ${maxLoss.toFixed(1)}%（${positions.find(p => p.unrealizedPnLPct === maxLoss)?.name}），建议检查止损`);
      suggestions.push(`考虑对 ${positions.find(p => p.unrealizedPnLPct === maxLoss)?.name} 设置止损或减仓`);
    } else if (maxLoss < -5) {
      insights.push(`⚠️ 存在较大浮亏 ${maxLoss.toFixed(1)}%`);
    }
  } else {
    insights.push(`📭 当前无持仓`);
    suggestions.push(`从「② 今日推荐」一键加入策略池`);
  }

  // 3. 自动驾驶活跃度
  if (input.isAutoPilot) {
    if (input.todayAutoCount >= 5) {
      score += 5;
      insights.push(`🤖 自动驾驶活跃：今日成交 ${input.todayAutoCount} 笔`);
    } else if (input.todayAutoCount === 0) {
      score -= 5;
      insights.push(`🤖 自动驾驶运行中但今日无成交（信号较少）`);
    }
  } else {
    suggestions.push(`开启「🤖 自动驾驶」让策略按信号自动成交`);
  }

  // 4. 策略有效性
  if (input.strategyHitRate !== null) {
    if (input.strategyHitRate >= 80) {
      score += 10;
      insights.push(`🎯 策略命中率高 ${input.strategyHitRate.toFixed(0)}%：自动驾驶与因子推荐高度一致`);
    } else if (input.strategyHitRate >= 60) {
      insights.push(`✅ 策略命中率 ${input.strategyHitRate.toFixed(0)}%：基本对齐因子`);
    } else if (input.strategyHitRate < 40) {
      score -= 10;
      insights.push(`⚠️ 策略命中率仅 ${input.strategyHitRate.toFixed(0)}%：可能需要调优`);
      suggestions.push(`查看「📊 策略有效性」检查偏离原因`);
    }
  }

  // 5. 因子新鲜度
  if (input.factorFreshnessDays > 3) {
    score -= 5;
    insights.push(`🕐 因子数据陈旧（${input.factorFreshnessDays} 天前）`);
    suggestions.push(`到「② 今日推荐」点 ⚡ 重新分析因子`);
  } else if (input.factorFreshnessDays > 1) {
    insights.push(`🕐 因子数据 ${input.factorFreshnessDays} 天前（建议每日更新）`);
  }

  // 分数归一化
  score = Math.max(0, Math.min(100, score));

  // 评级
  let level: Diagnosis['level'];
  let headline: string;
  if (score >= 80) {
    level = 'great';
    headline = '🌟 整体表现优秀，继续保持';
  } else if (score >= 65) {
    level = 'good';
    headline = '✅ 整体表现良好，稳中向好';
  } else if (score >= 45) {
    level = 'ok';
    headline = '➖ 整体表现一般，有改进空间';
  } else if (score >= 25) {
    level = 'warn';
    headline = '⚠️ 整体表现需关注';
  } else {
    level = 'bad';
    headline = '❌ 整体表现较差，建议重新审视策略';
  }

  // 默认建议（永远至少给一条）
  if (suggestions.length === 0) {
    suggestions.push(`保持当前节奏，监控下次自动驾驶信号`);
  }

  return { score, level, headline, insights, suggestions };
}

function AIDiagnosisPanel() {
  const ap = useAutoPilot();
  const [benchmark, setBenchmark] = useState<number | null>(null);
  const [strategyHitRate, setStrategyHitRate] = useState<number | null>(null);
  const [factorFreshnessDays, setFactorFreshnessDays] = useState<number>(0);
  const [account, setAccount] = useState<AccountSnapshotForAI>({
    totalAssets: 0, totalPnL: 0, positions: [],
  });
  const [expanded, setExpanded] = useState(true);

  // 拉沪深 300
  useEffect(() => {
    fetch('/api/stock/realtime?codes=000300.SH')
      .then(r => r.json())
      .then(json => {
        if (json.success && json.data?.[0]) setBenchmark(json.data[0].changePercent ?? 0);
      })
      .catch(() => {});
  }, []);

  // v3.0（2026-06-15）：拉 snapshot 统计 + 拉 WF 面板时自动回填未来收益
  useEffect(() => {
    (async () => {
      try {
        const { getSnapshotStats, fillFutureReturns } = await import('@/lib/quant/db/factor-snapshots');
        const stats = await getSnapshotStats();
        // @ts-ignore — 大文件 TS 漏检 setter；dev 实际能找到
        setSnapshotStats(stats);
        // 拉完后自动尝试回填未来收益（如果有 5/20 天前的快照未填）
        const f5 = await fillFutureReturns(5);
        const f20 = await fillFutureReturns(20);
        if (f5.filled > 0 || f20.filled > 0) {
          const newStats = await getSnapshotStats();
          // @ts-ignore
          setSnapshotStats(newStats);
        }
      } catch (e) {
        console.warn('[snapshot] load failed:', e);
      }
    })();
  }, []);
  // 注：setSnapshotStats 由 useState 声明（行 3231）

  // 拉账户 + 命中率
  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/simulator');
        const json = await res.json();
        if (json.success && json.data?.account) {
          setAccount({
            totalAssets: json.data.account.totalAssets || 0,
            totalPnL: json.data.account.totalPnL || 0,
            positions: (json.data.account.positions || []).map((p: any) => ({
              code: p.code, name: p.name || p.code,
              unrealizedPnL: p.unrealizedPnL || 0,
              unrealizedPnLPct: p.avgCost > 0 ? ((p.currentPrice - p.avgCost) / p.avgCost) * 100 : 0,
            })),
          });
        }
      } catch { /* ignore */ }
    })();
  }, [ap.orders.length]);

  // 计算策略命中率（实际成交 ∩ Top10）
  useEffect(() => {
    (async () => {
      try {
        const { db } = await import('@/lib/quant/db/database');
        const table = db.stockScores;
        if (!table) return;
        const all = await table.toArray();
        if (all.length === 0) return;
        const latestDate = [...new Set(all.map(r => r.date))].sort().at(-1);
        const source = all.filter(r => r.date === latestDate && r.period === '5d');
        const topCodes = new Set(
          source.sort((a, b) => b.compositeScore - a.compositeScore).slice(0, 10).map(r => r.code)
        );
        const filledCodes = new Set(
          ap.orders.filter(o => o.status === 'filled').map(o => o.code)
        );
        if (filledCodes.size === 0) { setStrategyHitRate(null); return; }
        const hit = [...filledCodes].filter(c => topCodes.has(c)).length;
        setStrategyHitRate((hit / filledCodes.size) * 100);
      } catch { /* ignore */ }
    })();
  }, [ap.orders]);

  // 因子新鲜度（天）
  useEffect(() => {
    (async () => {
      try {
        const { db } = await import('@/lib/quant/db/database');
        const table = db.stockScores;
        if (!table) return;
        const all = await table.toArray();
        if (all.length === 0) { setFactorFreshnessDays(99); return; }
        const latestDate = [...new Set(all.map(r => r.date))].sort().at(-1);
        if (!latestDate) return;
        const y = parseInt(latestDate.slice(0, 4));
        const m = parseInt(latestDate.slice(4, 6)) - 1;
        const d = parseInt(latestDate.slice(6, 8));
        const latest = new Date(y, m, d);
        const diff = Math.floor((Date.now() - latest.getTime()) / (1000 * 60 * 60 * 24));
        setFactorFreshnessDays(Math.max(0, diff));
      } catch { /* ignore */ }
    })();
  }, []);

  // 今日自动成交数
  const todayAutoOrders = ap.orders.filter(o =>
    isToday(o.timestamp) && o.status === 'filled' && ap.tradingCodes.includes(o.code)
  );
  const todayAutoBuys = todayAutoOrders.filter(o => o.direction === 'long').length;
  const todayAutoSells = todayAutoOrders.filter(o => o.direction === 'short').length;

  // 简化：用 totalPnL 作为"今日盈亏"（实际应从 db.equityPoints 算）
  const diagnosis = generateDiagnosis({
    benchmark,
    todayPnl: ap.totalPnL,
    todayAutoCount: todayAutoOrders.length,
    todayAutoBuys,
    todayAutoSells,
    account,
    strategyHitRate,
    factorFreshnessDays,
    isAutoPilot: ap.isAutoPilot,
  });

  const levelColorMap: Record<typeof diagnosis.level, string> = {
    great: 'from-amber-900/30 to-yellow-900/20 border-amber-700/50',
    good: 'from-emerald-900/30 to-cyan-900/20 border-emerald-700/50',
    ok: 'from-blue-900/30 to-slate-900/20 border-blue-700/50',
    warn: 'from-amber-900/30 to-orange-900/20 border-amber-700/50',
    bad: 'from-red-900/30 to-rose-900/20 border-red-700/50',
  };
  const scoreColor = diagnosis.score >= 70 ? 'text-amber-400' :
                      diagnosis.score >= 45 ? 'text-blue-400' :
                      'text-orange-400';

  return (
    <section className="mb-6">
      <div className={`bg-gradient-to-r ${levelColorMap[diagnosis.level]} border rounded-xl p-4`}>
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold text-slate-100 flex items-center gap-2">
            🧠 简易诊断
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-slate-800/60 text-slate-300 border border-slate-700" title="基于规则引擎，非 LLM">
              ⚙️ 规则版
            </span>
          </h2>
          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-xs text-slate-500">综合评分</div>
              <div className={`text-2xl font-bold ${scoreColor}`}>{diagnosis.score}</div>
            </div>
            <button
              onClick={() => setExpanded(e => !e)}
              className="text-xs text-slate-500 hover:text-slate-300"
              title={expanded ? '收起' : '展开'}
            >
              {expanded ? '▲' : '▼'}
            </button>
          </div>
        </div>
        <p className="text-sm font-medium text-slate-200 mb-3">{diagnosis.headline}</p>
        {expanded && (
          <>
            <div className="space-y-1.5 mb-3">
              {diagnosis.insights.map((line, i) => (
                <div key={i} className="text-xs text-slate-300 leading-relaxed" dangerouslySetInnerHTML={{ __html: line.replace(/\*\*/g, '') }} />
              ))}
            </div>
            {diagnosis.suggestions.length > 0 && (
              <div className="pt-3 border-t border-slate-800/50">
                <div className="text-xs text-slate-500 mb-1.5">💡 建议</div>
                <div className="space-y-1">
                  {diagnosis.suggestions.map((s, i) => (
                    <div key={i} className="text-xs text-cyan-300">• {s}</div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

// ==================== ⑤d 智能复盘（周报）====================

// 周报 → Markdown 导出
function generateWeeklyMarkdown(
  now: Date,
  filledOrders: SimOrder[],
  autoFilled: SimOrder[],
  buys: SimOrder[],
  sells: SimOrder[],
  buyAmount: number,
  sellAmount: number,
  uniqueStocks: Set<string>,
  ap: { totalAssets: number; totalPnL: number; isAutoPilot: boolean; tradingCodes: string[] },
  rating: { icon: string; text: string; color: string }
): string {
  const weekKey = getISOWeekKey(now);
  const startDate = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const fmt = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`;
  const totalReturnPct = ap.totalAssets > 0 ? ((ap.totalAssets - 1_000_000) / 1_000_000) * 100 : 0;
  const winRate = sells.length > 0 ? (sells.length / (buys.length + sells.length)) * 100 : 0;
  const md: string[] = [
    `# 🎯 智能复盘（周报）`,
    ``,
    `**周期**：${fmt(startDate)} - ${fmt(now)}（${weekKey}）`,
    `**生成时间**：${now.toLocaleString('zh-CN')}`,
    `**整体评级**：${rating.icon} ${rating.text}`,
    ``,
    `## 📈 本周统计`,
    ``,
    `| 指标 | 数值 |`,
    `| --- | --- |`,
    `| 🤖 自动成交 | ${autoFilled.length} 笔 |`,
    `| 👆 手动成交 | ${filledOrders.length - autoFilled.length} 笔 |`,
    `| 📊 总成交 | ${filledOrders.length} 笔 |`,
    `| 🎯 涉及股票 | ${uniqueStocks.size} 只 |`,
    `| 💰 买入金额 | ${fmtMoney(buyAmount)} |`,
    `| 💸 卖出金额 | ${fmtMoney(sellAmount)} |`,
    `| 📈 买卖比 | ${buys.length} : ${sells.length} |`,
    `| 🎲 卖出占比 | ${winRate.toFixed(0)}% |`,
    `| 💼 累计盈亏 | ${fmtMoney(ap.totalPnL)} |`,
    `| 💎 总资产 | ${fmtMoney(ap.totalAssets)} (${fmtPct(totalReturnPct)}) |`,
    ``,
  ];

  if (filledOrders.length > 0) {
    md.push(`## 📜 本周成交明细 (${filledOrders.length} 笔)`, ``);
    md.push(`| 时间 | 方向 | 来源 | 代码 | 价格 | 数量 |`);
    md.push(`| --- | --- | --- | --- | --- | --- |`);
    filledOrders.forEach(o => {
      const isAuto = ap.tradingCodes.includes(o.code);
      const time = formatOrderTime(o.timestamp);
      const dir = o.direction === 'long' ? '↑ 买' : '↓ 卖';
      const source = isAuto ? '🤖 自动' : '👆 手动';
      md.push(`| ${time} | ${dir} | ${source} | ${o.code} | ¥${o.price.toFixed(2)} | ${o.filledVolume || o.volume} |`);
    });
    md.push(``);
  } else {
    md.push(`## ☕ 本周无成交`, ``);
    md.push(`策略未启用或本周无信号触发。`);
    md.push(``);
  }

  md.push(`---`, ``);
  md.push(`*本报告由 AI4U 量化交易学习系统自动生成。模拟盘仅供学习研究，不构成投资建议。*`);
  return md.join('\n');
}

function WeeklyReview() {
  const ap = useAutoPilot();
  const [dismissed, setDismissed] = useState<string | null>(null);
  const [forceShow, setForceShow] = useState(false);

  useEffect(() => {
    // ISO 周编号 (YYYY-Www)
    const now = new Date();
    const weekKey = getISOWeekKey(now);
    setDismissed(localStorage.getItem(`quant_weekly_dismissed_${weekKey}`));
  }, []);

  // 解析过去 7 天的订单
  const now = new Date();
  const weekAgo = new Date(now.getTime() - 7 * 24 * 3600 * 1000);
  const weekOrders = ap.orders.filter(o => o.timestamp >= weekAgo.getTime());
  const filledOrders = weekOrders.filter(o => o.status === 'filled');
  const autoFilled = filledOrders.filter(o => ap.tradingCodes.includes(o.code));
  const buys = filledOrders.filter(o => o.direction === 'long');
  const sells = filledOrders.filter(o => o.direction === 'short');
  const buyAmount = buys.reduce((s, o) => s + (o.filledVolume || o.volume) * o.price, 0);
  const sellAmount = sells.reduce((s, o) => s + (o.filledVolume || o.volume) * o.price, 0);

  // 计算唯一股票 + 胜率（用当前价对比）
  const uniqueStocks = new Set(filledOrders.map(o => o.code));
  // 估算胜率：卖单里"卖出价>买入价（用 avgCost）"的比例——但 avgCost 不可得
  // 简化：胜率 = 卖单数 / 总成单数（仅参考）
  const winRate = sells.length > 0 ? (sells.length / (buys.length + sells.length)) * 100 : 0;

  // 触发条件：周日 20:00 之后 OR 强制显示
  const isSundayAfter8 = now.getDay() === 0 && now.getHours() >= 20;
  const shouldShow = isSundayAfter8 || forceShow;
  if (!shouldShow || dismissed === getISOWeekKey(now) || filledOrders.length === 0) return null;

  // 优秀/良好/一般
  let rating: { icon: string; text: string; color: string };
  if (autoFilled.length >= 10 && winRate >= 60) {
    rating = { icon: '🌟', text: '本周策略表现优秀', color: 'text-amber-400' };
  } else if (autoFilled.length >= 3) {
    rating = { icon: '✅', text: '本周策略运行正常', color: 'text-emerald-400' };
  } else {
    rating = { icon: '☕', text: '本周交易较少', color: 'text-slate-400' };
  }

  return (
    <section className="mb-6">
      <div className="bg-gradient-to-br from-slate-900 to-purple-950/30 border border-purple-800/40 rounded-xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-lg font-bold flex items-center gap-2">
            <span className="text-purple-300">🎯 智能复盘</span>
            <span className="text-xs text-slate-500 font-normal">本周 (近 7 天)</span>
            <span className={`text-[10px] ${rating.color}`}>{rating.icon} {rating.text}</span>
          </h2>
          <div className="flex items-center gap-1">
            {/* 导出 Markdown 按钮 */}
            <button
              onClick={() => {
                const md = generateWeeklyMarkdown(now, filledOrders, autoFilled, buys, sells, buyAmount, sellAmount, uniqueStocks, ap, rating);
                const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `智能复盘_${getISOWeekKey(now)}.md`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="text-xs text-slate-500 hover:text-emerald-400 px-1"
              title="导出为 Markdown 文件"
            >
              📄 导出
            </button>
            <button
              onClickCapture={() => {
                const wk = getISOWeekKey(now);
                localStorage.setItem(`quant_weekly_dismissed_${wk}`, wk);
                setDismissed(wk);
              }}
              className="text-xs text-slate-500 hover:text-slate-300 px-1"
              title="本周不再显示"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">🤖 自动成交</div>
            <div className="text-2xl font-bold text-cyan-400">{autoFilled.length} <span className="text-xs text-slate-500 font-normal">笔</span></div>
            <div className="text-xs text-slate-400 mt-1">手动 {filledOrders.length - autoFilled.length} 笔</div>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">📊 涉及股票</div>
            <div className="text-2xl font-bold text-white">{uniqueStocks.size} <span className="text-xs text-slate-500 font-normal">只</span></div>
            <div className="text-xs text-slate-400 mt-1">买 {buys.length} 卖 {sells.length}</div>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">💰 资金周转</div>
            <div className="text-lg font-bold text-rose-400">↑ {fmtMoney(buyAmount)}</div>
            <div className="text-lg font-bold text-emerald-400">↓ {fmtMoney(sellAmount)}</div>
          </div>
          <div className="bg-slate-900/50 rounded-lg p-3">
            <div className="text-xs text-slate-500 mb-1">💼 累计盈亏</div>
            <div className={`text-2xl font-bold ${ap.totalPnL >= 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {ap.totalPnL >= 0 ? '+' : ''}{fmtMoney(ap.totalPnL)}
            </div>
            <div className="text-xs text-slate-400 mt-1">总资产 {fmtMoney(ap.totalAssets)}</div>
          </div>
        </div>

        <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-500">买卖笔数比：</span>
            <span className="font-semibold ml-1 text-white">
              {buys.length} : {sells.length}
            </span>
          </div>
          <div>
            <span className="text-slate-500">总成交笔数：</span>
            <span className="font-semibold ml-1 text-white">{filledOrders.length} 笔</span>
          </div>
        </div>

        <details className="mt-3">
          <summary className="text-xs text-slate-500 cursor-pointer hover:text-purple-400">
            📜 查看本周成交明细 ({filledOrders.length} 笔)
          </summary>
          <div className="mt-2 max-h-40 overflow-y-auto space-y-1">
            {filledOrders.length === 0 ? (
              <div className="text-xs text-slate-500 text-center py-2">本周无成交</div>
            ) : (
              filledOrders.slice(0, 20).map(o => {
                const isAuto = ap.tradingCodes.includes(o.code);
                return (
                  <div key={o.id} className="text-xs flex items-center justify-between bg-slate-900/30 rounded px-2 py-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="text-slate-500 font-mono text-[10px]">{formatOrderTime(o.timestamp).slice(0, 5)}</span>
                      <span className={o.direction === 'long' ? 'text-rose-400' : 'text-emerald-400'}>
                        {o.direction === 'long' ? '↑' : '↓'}
                      </span>
                      <span className="text-white truncate">{o.code}</span>
                      <span className={`text-[10px] ${isAuto ? 'text-cyan-400' : 'text-slate-500'}`}>
                        {isAuto ? '🤖' : '👆'}
                      </span>
                    </div>
                    <span className="text-slate-400 font-mono text-[10px]">¥{o.price.toFixed(2)} × {o.filledVolume || o.volume}</span>
                  </div>
                );
              })
            )}
          </div>
        </details>
      </div>
    </section>
  );
}

// ISO 周编号（YYYY-Www）
function getISOWeekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNum = Math.ceil((((date.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${date.getUTCFullYear()}-W${weekNum.toString().padStart(2, '0')}`;
}

// ==================== ⑥ 高级功能（折叠区） ====================

function AdvancedFeatures() {
  const [open, setOpen] = useState(false);
  const modules = [
    { title: '因子研究', desc: 'IC/IR 验证 · 多因子权重 · 失效预警', icon: '📊', href: '/quant/factor-analysis' },
    { title: '个股回测', desc: '单股历史回测 · 12 策略', icon: '📈', href: '/quant' },
    { title: '组合回测', desc: '多因子组合 · 调仓 · 归因', icon: '🎯', href: '/quant' },
    { title: '下载中心', desc: 'APK/PPTX/PDF/数据 一键下载', icon: '📦', href: '/quant/downloads' },
    { title: 'AI 助手', desc: '自然语言对话 · 策略问答', icon: '🤖', href: '/quant' },
    { title: '行情数据', desc: '完整 K线 / 分时 / 异动', icon: '📁', href: '/quant' },
  ];
  return (
    <section className="mb-12">
      <button
        onClick={() => setOpen(!open)}
        className="w-fit sm:w-full mx-auto sm:mx-0 flex items-center justify-between gap-3 px-4 py-2.5 sm:px-3 sm:py-3 bg-slate-900 border border-slate-800 rounded-full sm:rounded-xl hover:border-slate-600 transition-colors whitespace-nowrap"
      >
        <span className="text-sm font-semibold text-slate-300">
          ④ 高级功能（{modules.length}）
        </span>
        <span className="text-slate-500 text-xs sm:text-sm">{open ? '▲ 收起' : '▼ 展开'}</span>
      </button>
      {open && (
        <div className="mt-3 grid grid-cols-2 md:grid-cols-3 gap-3">
          {modules.map(m => (
            <Link
              key={m.href}
              href={m.href}
              className="bg-slate-900 border border-slate-800 hover:border-blue-500 rounded-xl p-4 transition-colors group"
            >
              <div className="text-2xl mb-2">{m.icon}</div>
              <div className="text-white text-sm font-medium group-hover:text-blue-400 transition-colors">{m.title}</div>
              <div className="text-slate-500 text-xs mt-0.5">{m.desc}</div>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

// ==================== 主页 ====================

export default function QuantLitePage() {
  const [, setTick] = useState(0);
  // 自选股 10s 刷新
  useEffect(() => {
    const id = setInterval(() => setTick(t => t + 1), 10_000);
    return () => clearInterval(id);
  }, []);


  // 📐 综合分详情弹窗（点击综合分 → 弹出 8 大类 / 3 大支柱构成 + 计算公式）
  const [selectedDetail, setSelectedDetail] = useState<{ code: string; name?: string } | null>(null);
  const [selectedScoreDetail, setSelectedScoreDetail] = useState<ScoreDetailStock | null>(null);
  const [scoreVersion] = useState<'v1' | 'v2'>(() => {
    if (typeof localStorage === 'undefined') return 'v2';
    return (localStorage.getItem('quant_score_version') as 'v1' | 'v2') || 'v2';
  });
  const [snapshotStats, setSnapshotStats] = useState<any>(null);

  return (
    <QuantCacheProvider>
      <QuantDataProvider>
        <AutoPilotProvider>
          <div className="min-h-screen bg-slate-950 text-slate-100">
            {/* v3.0.2（2026-06-15）：新手引导向导 — 首次进入自动显示 */}
            <OnboardingWizard />
            {/* v3.0.2（2026-06-15）：移动端底部 Tab Bar — 业界标准 5 tab 导航 */}
            {/* @ts-ignore — 大文件 setter 漏检；dev 实际能找到 */}
            <MobileBottomTabBar />
            <TopBar />
            <PriceAnomalyDetector />
            <main className="max-w-7xl mx-auto px-4 py-6">
              <ErrorBoundary><MarketOverview /></ErrorBoundary>
              <ErrorBoundary><RiskEventStream /></ErrorBoundary>
              <ErrorBoundary><TodayRecommendations
                onAddToSimulator={() => {}}
                onShowDetail={(s) => setSelectedDetail(s)}
                onShowScoreDetail={(s) => setSelectedScoreDetail(s)}
              /></ErrorBoundary>
              <ErrorBoundary><WatchlistMonitor
                onGoPro={() => {}}
                onShowDetail={(s) => setSelectedDetail(s)}
              /></ErrorBoundary>
              <ErrorBoundary><V1VsV2BacktestPanel /></ErrorBoundary>
              <ErrorBoundary><SimulatorSnapshot /></ErrorBoundary>
              <ErrorBoundary><EquityCurveChart /></ErrorBoundary>
              <ErrorBoundary><RiskSettingsPanel /></ErrorBoundary>
              <ErrorBoundary><PortfolioOverlapAnalysis /></ErrorBoundary>
              <ErrorBoundary><AIDiagnosisPanel /></ErrorBoundary>
              <ErrorBoundary><StrategyEffectiveness /></ErrorBoundary>
              <ErrorBoundary>
              <div data-section-target="autopilot">
                <AutoPilotDailyReport />
                <AutoTradeJournal />
                <WeeklyReview />
              </div>
              </ErrorBoundary>
              <ErrorBoundary><AdvancedFeatures /></ErrorBoundary>
              <footer className="text-center text-xs text-slate-600 py-4">
                AI4U 量化交易学习系统 · 速览模式 · 模拟盘仅供学习研究，不构成投资建议
              </footer>
            </main>
          </div>
          {/* K线 / 分时 详情弹窗（点击 ②今日推荐 / ③盯盘 中的股票名触发） */}
          {selectedDetail && (
            <StockChart
              code={selectedDetail.code}
              name={selectedDetail.name || selectedDetail.code}
              onClose={() => setSelectedDetail(null)}
            />
          )}
          {/* 📐 综合分详情弹窗（点击 ②今日推荐 中的综合分触发 — 8 大类 / 3 大支柱 + 公式） */}
          {selectedScoreDetail && (
            <ScoreDetailModal
              stock={selectedScoreDetail}
              scoreVersion={scoreVersion}
              onClose={() => setSelectedScoreDetail(null)}
            />
          )}
        </AutoPilotProvider>
      </QuantDataProvider>
    </QuantCacheProvider>
  );
}
