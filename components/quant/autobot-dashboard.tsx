'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

interface BotState {
  isRunning: boolean;
  lastRunAt: number;
  totalTrades: number;
  strategies: Array<{
    name: string;
    type: string;
    weight: number;
    maxPositions: number;
    holdDays: [number, number];
    stopLoss: number;
    takeProfit: number;
  }>;
  backtestResult?: {
    passed: boolean;
    annualizedReturn: number;
    maxDrawdown: number;
    winRate: number;
    sharpe: number;
    totalTrades: number;
    details: string[];
  } | null;
}

interface AccountData {
  id: string;
  name: string;
  initialCash: number;
  currentCash: number;
  totalAssets: number;
  totalPnL: number;
  status: string;
}

interface Position {
  code: string;
  volume: number;
  avgCost: number;
  currentPrice: number;
  marketValue: number;
  unrealizedPnL: number;
  buyDate: string;
  strategy?: string;
}

interface TradeRecord {
  code: string;
  name: string;
  direction: string;
  price: number;
  volume: number;
  pnl: number;
  strategyName: string;
  timestamp: number;
}

export default function AutobotDashboard() {
  const [state, setState] = useState<BotState | null>(null);
  const [account, setAccount] = useState<AccountData | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [trades, setTrades] = useState<TradeRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');

  const fetchAll = useCallback(async () => {
    try {
      const res = await fetch('/api/autobot?action=status');
      const json = await res.json();
      if (json.success) {
        setState(json.data);
        setAccount(json.data.account);
        setPositions(json.data.positions || []);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchTrades = useCallback(async () => {
    try {
      const res = await fetch('/api/autobot?action=logs');
      const json = await res.json();
      if (json.success) {
        setTrades(json.data.recentTrades || []);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  const fetchPositions = useCallback(async () => {
    try {
      const res = await fetch('/api/autobot?action=positions');
      const json = await res.json();
      if (json.success) {
        setPositions(json.data);
      }
    } catch (e) {
      console.error(e);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    fetchTrades();
    const t = setInterval(() => { fetchAll(); fetchTrades(); }, 5000);
    return () => clearInterval(t);
  }, [fetchAll, fetchTrades]);

  const callAction = async (action: string) => {
    setLoading(true);
    setMsg('');
    try {
      const res = await fetch(`/api/autobot?action=${action}`, { method: 'POST' });
      const json = await res.json();
      setMsg(json.message || json.error || JSON.stringify(json.data));
      fetchAll();
      fetchTrades();
    } catch (e: any) {
      setMsg(e.message || '失败');
    } finally {
      setLoading(false);
      setTimeout(() => setMsg(''), 5000);
    }
  };

  const formatMoney = (v: number) => {
    if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(2)}万`;
    return v.toFixed(2);
  };

  const pnlColor = (v: number) => v > 0 ? 'text-red-400' : v < 0 ? 'text-green-400' : 'text-gray-400';
  const initialCash = account?.initialCash || 500000;
  const totalPnL = account?.totalPnL || 0;
  const pnlPct = initialCash > 0 ? (totalPnL / initialCash * 100) : 0;

  return (
    <div className="bg-gray-900 rounded-lg p-4 space-y-4">
      {/* 标题 + 控制 + 状态 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-bold text-slate-100">🤖 AutoBot 自动交易</h2>
          <span className={`text-xs px-2 py-0.5 rounded-full ${state?.isRunning ? 'bg-green-900 text-green-300' : 'bg-gray-700 text-gray-400'}`}>
            {state?.isRunning ? '运行中' : '已停止'}
          </span>
          {state?.isRunning && (
            <span className="inline-flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-2 w-2 rounded-full bg-green-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-green-500"></span>
            </span>
          )}
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => callAction('init')}
            disabled={loading}
            className="px-3 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded disabled:opacity-50"
          >
            初始化
          </button>
          <button
            onClick={() => callAction('start')}
            disabled={loading || state?.isRunning}
            className="px-3 py-1 text-xs bg-green-700 hover:bg-green-600 rounded disabled:opacity-50"
          >
            启动
          </button>
          <button
            onClick={() => callAction('stop')}
            disabled={loading || !state?.isRunning}
            className="px-3 py-1 text-xs bg-red-700 hover:bg-red-600 rounded disabled:opacity-50"
          >
            停止
          </button>
          <button
            onClick={() => callAction('run')}
            disabled={loading}
            className="px-3 py-1 text-xs bg-blue-700 hover:bg-blue-600 rounded disabled:opacity-50"
          >
            执行一次
          </button>
        </div>
      </div>

      {msg && (
        <div className="text-xs text-yellow-300 bg-yellow-900/20 border border-yellow-800/50 rounded px-3 py-2">{msg}</div>
      )}

      {/* 账户概览 */}
      {account && (
        <div className="grid grid-cols-4 gap-2">
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-[10px] text-gray-500">总资产</div>
            <div className="text-sm font-mono text-slate-200">{formatMoney(account.totalAssets)}</div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-[10px] text-gray-500">可用现金</div>
            <div className="text-sm font-mono text-slate-200">{formatMoney(account.currentCash)}</div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-[10px] text-gray-500">总盈亏</div>
            <div className={`text-sm font-mono ${pnlColor(totalPnL)}`}>
              {totalPnL >= 0 ? '+' : ''}{formatMoney(totalPnL)}
            </div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-[10px] text-gray-500">收益率</div>
            <div className={`text-sm font-mono ${pnlColor(totalPnL)}`}>
              {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(2)}%
            </div>
          </div>
        </div>
      )}

      {/* 策略配置 */}
      {state?.strategies && (
        <div className="bg-gray-800/50 rounded p-3">
          <div className="text-xs text-gray-500 mb-2">策略权重</div>
          <div className="space-y-2">
            {state.strategies.map((s, i) => (
              <div key={i} className="flex items-center gap-3">
                <div className="w-20 text-xs text-slate-300 truncate">{s.name}</div>
                <div className="flex-1 h-2 bg-gray-700 rounded overflow-hidden">
                  <div
                    className={`h-full ${s.type === 'short_term' ? 'bg-cyan-500' : 'bg-purple-500'}`}
                    style={{ width: `${s.weight * 100}%` }}
                  />
                </div>
                <div className="w-12 text-xs text-right text-gray-400">{(s.weight * 100).toFixed(0)}%</div>
                <div className="w-20 text-[10px] text-gray-500">持仓{s.maxPositions}只</div>
                <div className="w-20 text-[10px] text-gray-500">{(s.stopLoss * 100).toFixed(0)}%/{(s.takeProfit * 100).toFixed(0)}%</div>
              </div>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 text-[10px] text-gray-500">
            <div>🟦 短线：均值回归（布林带+RSI）</div>
            <div>🟪 长线：多因子动量（20日）</div>
          </div>
          {/* 回测结果 */}
          {state?.backtestResult && (
            <div className={`mt-2 rounded p-2 text-[10px] ${state.backtestResult.passed ? 'bg-green-950/30 border border-green-900/50' : 'bg-red-950/30 border border-red-900/50'}`}>
              <div className="flex items-center justify-between mb-1">
                <span className={state.backtestResult.passed ? 'text-green-400' : 'text-red-400'}>
                  回测 {state.backtestResult.passed ? '✅ 通过' : '❌ 未通过'}
                </span>
                <span className="text-gray-500">{state.backtestResult.totalTrades}笔历史</span>
              </div>
              <div className="grid grid-cols-4 gap-2 text-gray-400">
                <div>年化<span className={state.backtestResult.annualizedReturn >= 0 ? 'text-red-400 ml-1' : 'text-green-400 ml-1'}>{(state.backtestResult.annualizedReturn * 100).toFixed(1)}%</span></div>
                <div>回撤<span className="text-green-400 ml-1">{(state.backtestResult.maxDrawdown * 100).toFixed(1)}%</span></div>
                <div>胜率<span className="ml-1">{(state.backtestResult.winRate * 100).toFixed(0)}%</span></div>
                <div>Sharpe<span className="ml-1">{state.backtestResult.sharpe.toFixed(2)}</span></div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 当前持仓 */}
      <div>
        <div className="text-xs text-gray-500 mb-2">当前持仓 ({positions.length})</div>
        {positions.length === 0 ? (
          <div className="text-xs text-gray-600 text-center py-3">暂无持仓</div>
        ) : (
          <div className="space-y-1 max-h-40 overflow-y-auto">
            {positions.map((p) => {
              const pnlPct = ((p.currentPrice - p.avgCost) / p.avgCost * 100);
              const daysHeld = p.buyDate
                ? Math.floor((Date.now() - new Date(
                    p.buyDate.slice(0, 4) + '-' + p.buyDate.slice(4, 6) + '-' + p.buyDate.slice(6, 8)
                  ).getTime()) / 86400000)
                : 0;
              return (
                <div key={p.code} className="flex items-center justify-between text-xs bg-gray-800/50 rounded px-2 py-1.5">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-300">{p.code}</span>
                    <span className="text-gray-500">{p.volume}股</span>
                    <span className="text-gray-600">{daysHeld}天</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-gray-500">
                      <span className="text-slate-400">{p.avgCost.toFixed(2)}</span>
                      → {p.currentPrice.toFixed(2)}
                    </span>
                    <span className={`font-mono ${pnlColor(p.unrealizedPnL)}`}>
                      {pnlPct >= 0 ? '+' : ''}{pnlPct.toFixed(1)}%
                    </span>
                    <span className={`font-mono ${pnlColor(p.unrealizedPnL)}`}>
                      {p.unrealizedPnL >= 0 ? '+' : ''}{p.unrealizedPnL.toFixed(0)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 操作日志 */}
      <div>
        <div className="text-xs text-gray-500 mb-2">操作日志</div>
        {trades.length === 0 ? (
          <div className="text-xs text-gray-600 text-center py-3">暂无交易</div>
        ) : (
          <div className="space-y-1 max-h-52 overflow-y-auto">
            {trades.map((t, i) => (
              <div key={i} className={`flex items-center justify-between text-xs rounded px-2 py-1.5 ${
                t.direction === 'long' ? 'bg-red-950/30' : 'bg-green-950/30'
              }`}>
                <div className="flex items-center gap-2">
                  <span className={`text-[10px] font-bold ${t.direction === 'long' ? 'text-red-400' : 'text-green-400'}`}>
                    {t.direction === 'long' ? '买入' : '卖出'}
                  </span>
                  <span className="font-mono text-slate-300">{t.code}</span>
                  <span className="text-gray-500">{t.volume}股</span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-mono text-gray-400">@{t.price.toFixed(2)}</span>
                  {t.pnl !== 0 && (
                    <span className={`font-mono ${pnlColor(t.pnl)}`}>
                      {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(0)}
                    </span>
                  )}
                  <span className="text-[10px] text-gray-600">
                    {new Date(t.timestamp * 1000).toLocaleDateString()}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 运行信息 */}
      {state?.lastRunAt > 0 && (
        <div className="text-[10px] text-gray-600 text-center">
          上次运行: {new Date(state.lastRunAt).toLocaleString()} | 总交易: {state.totalTrades || 0}笔
        </div>
      )}
    </div>
  );
}
