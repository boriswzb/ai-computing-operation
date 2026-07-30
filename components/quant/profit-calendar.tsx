'use client';

import { useState, useEffect, useCallback } from 'react';

interface TradeDetail {
  code: string;
  pnl: number;
  volume: number;
  price: number;
}

interface DayData {
  date: string;
  dayOfWeek: number;
  realizedPnl: number;
  unrealizedPnl: number;
  totalPnl: number;
  tradeCount: number;
  winCount: number;
  lossCount: number;
  trades: TradeDetail[];
  isToday: boolean;
  hasTrades: boolean;
}

interface Summary {
  totalRealized: number;
  totalUnrealized: number;
  totalPnl: number;
  winDays: number;
  lossDays: number;
  neutralDays: number;
  bestDay: { date: string; pnl: number };
  worstDay: { date: string; pnl: number };
  tradingDays: number;
  totalTrades: number;
  positionsCount: number;
}

const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

export function ProfitCalendar() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState(new Date().getMonth() + 1);
  const [data, setData] = useState<{ days: DayData[]; summary: Summary } | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedDay, setSelectedDay] = useState<DayData | null>(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/profit-calendar?year=${year}&month=${month}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (e) {
      console.error('Failed to fetch profit calendar:', e);
    } finally {
      setLoading(false);
    }
  }, [year, month]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const prevMonth = () => {
    if (month === 1) { setMonth(12); setYear(year - 1); }
    else setMonth(month - 1);
    setSelectedDay(null);
  };

  const nextMonth = () => {
    const now = new Date();
    if (month === 12) { setMonth(1); setYear(year + 1); }
    else setMonth(month + 1);
    setSelectedDay(null);
  };

  // 日历网格数据
  const getCalendarGrid = () => {
    const firstDay = new Date(year, month - 1, 1).getDay();
    const daysInMonth = new Date(year, month, 0).getDate();
    const grid: (DayData | null)[] = [];

    // 填充开头的空白天
    for (let i = 0; i < firstDay; i++) grid.push(null);

    // 填充日期
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayData = data?.days.find(day => day.date === dateStr);
      grid.push(dayData || null);
    }

    return grid;
  };

  // 根据盈亏值返回颜色
  const getPnlColor = (pnl: number) => {
    if (pnl > 0) {
      if (pnl > 5000) return 'bg-red-900/80 border-red-500';
      if (pnl > 1000) return 'bg-red-900/50 border-red-700';
      if (pnl > 0) return 'bg-red-900/30 border-red-900';
    } else if (pnl < 0) {
      if (pnl < -5000) return 'bg-green-900/80 border-green-500';
      if (pnl < -1000) return 'bg-green-900/50 border-green-700';
      if (pnl < 0) return 'bg-green-900/30 border-green-900';
    }
    return 'bg-gray-800/50 border-gray-700';
  };

  const formatMoney = (v: number) => {
    if (Math.abs(v) >= 10000) return `${(v / 10000).toFixed(1)}万`;
    return v.toFixed(0);
  };

  const summary = data?.summary;

  return (
    <div className="bg-gray-900 rounded-lg p-4">
      {/* 标题 + 月份导航 */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-sm font-bold text-slate-100">盈利日历</h2>
        <div className="flex items-center gap-2">
          <button onClick={prevMonth} className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded">←</button>
          <span className="text-xs text-slate-300 min-w-[80px] text-center">{year}年{month}月</span>
          <button onClick={nextMonth} className="px-2 py-1 text-xs bg-gray-700 hover:bg-gray-600 rounded">→</button>
        </div>
      </div>

      {/* 月度汇总 */}
      {summary && (
        <div className="grid grid-cols-4 gap-2 mb-4 text-xs">
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-gray-500">已实现</div>
            <div className={`font-mono ${summary.totalRealized >= 0 ? 'text-red-400' : 'text-green-400'}`}>
              {summary.totalRealized >= 0 ? '+' : ''}{formatMoney(summary.totalRealized)}
            </div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-gray-500">未实现</div>
            <div className={`font-mono ${summary.totalUnrealized >= 0 ? 'text-red-400' : 'text-green-400'}`}>
              {summary.totalUnrealized >= 0 ? '+' : ''}{formatMoney(summary.totalUnrealized)}
            </div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-gray-500">胜/负天</div>
            <div className="font-mono">
              <span className="text-red-400">{summary.winDays}</span>
              <span className="text-gray-600"> / </span>
              <span className="text-green-400">{summary.lossDays}</span>
            </div>
          </div>
          <div className="bg-gray-800 rounded p-2 text-center">
            <div className="text-gray-500">总交易</div>
            <div className="font-mono text-slate-300">{summary.totalTrades}笔</div>
          </div>
        </div>
      )}

      {/* 星期标头 */}
      <div className="grid grid-cols-7 gap-1 mb-1">
        {WEEKDAY_NAMES.map((name, i) => (
          <div key={i} className={`text-center text-[10px] py-1 ${i === 0 || i === 6 ? 'text-gray-600' : 'text-gray-500'}`}>
            {name}
          </div>
        ))}
      </div>

      {/* 日历网格 */}
      <div className="grid grid-cols-7 gap-1">
        {getCalendarGrid().map((day, idx) => {
          if (!day) {
            return <div key={idx} className="h-10 rounded"></div>;
          }
          const dayNum = parseInt(day.date.split('-')[2]);
          const isWeekend = day.dayOfWeek === 0 || day.dayOfWeek === 6;
          const pnl = day.realizedPnl + day.unrealizedPnl;

          if (isWeekend) {
            return (
              <div key={idx} className="h-10 rounded bg-gray-900/30 flex items-center justify-center">
                <span className="text-[10px] text-gray-700">{dayNum}</span>
              </div>
            );
          }

          return (
            <button
              key={idx}
              onClick={() => day.hasTrades || day.isToday ? setSelectedDay(day) : null}
              className={`h-10 rounded border flex flex-col items-center justify-center transition-all
                ${getPnlColor(pnl)}
                ${day.isToday ? 'ring-1 ring-yellow-500' : ''}
                ${selectedDay?.date === day.date ? 'ring-2 ring-white' : ''}
                ${(day.hasTrades || day.isToday) ? 'cursor-pointer hover:opacity-80' : 'cursor-default'}
              `}
            >
              <span className="text-[10px] text-slate-400">{dayNum}</span>
              {day.hasTrades && (
                <span className={`text-[9px] font-mono ${pnl >= 0 ? 'text-red-300' : 'text-green-300'}`}>
                  {pnl >= 0 ? '+' : ''}{formatMoney(pnl)}
                </span>
              )}
              {day.isToday && !day.hasTrades && (
                <span className="text-[8px] text-yellow-500">今</span>
              )}
            </button>
          );
        })}
      </div>

      {/* 选中日期的交易明细 */}
      {selectedDay && (
        <div className="mt-4 bg-gray-800 rounded-lg p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-bold text-slate-300">{selectedDay.date} 交易明细</span>
            <button onClick={() => setSelectedDay(null)} className="text-xs text-gray-500 hover:text-gray-300">✕</button>
          </div>

          {selectedDay.trades.length > 0 ? (
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {selectedDay.trades.map((t, i) => (
                <div key={i} className="flex items-center justify-between text-xs py-1 border-b border-gray-700/50">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-300">{t.code}</span>
                    <span className="text-gray-500">{t.volume}股 @ {t.price.toFixed(2)}</span>
                  </div>
                  <span className={`font-mono ${t.pnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                    {t.pnl >= 0 ? '+' : ''}{t.pnl.toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between text-xs pt-2 border-t border-gray-600">
                <span className="text-slate-400">当日汇总</span>
                <span className={`font-mono font-bold ${selectedDay.realizedPnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                  {selectedDay.realizedPnl >= 0 ? '+' : ''}{selectedDay.realizedPnl.toFixed(2)}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-xs text-gray-500 text-center py-4">
              {selectedDay.isToday ? '今日暂无成交' : '该日无交易'}
            </div>
          )}

          {selectedDay.isToday && data && data.positions && data.positions.length > 0 && (
            <div className="mt-3 border-t border-gray-700 pt-2">
              <div className="text-[10px] text-gray-500 mb-1">当前持仓（未实现盈亏）</div>
              <div className="space-y-1 max-h-32 overflow-y-auto">
                {data.positions.map((p: any, i: number) => (
                  <div key={i} className="flex items-center justify-between text-xs">
                    <span className="font-mono text-slate-400">{p.code}</span>
                    <span className={`font-mono ${p.unrealizedPnl >= 0 ? 'text-red-400' : 'text-green-400'}`}>
                      {p.unrealizedPnl >= 0 ? '+' : ''}{p.unrealizedPnl.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 月度最佳/最差 */}
      {summary && summary.bestDay.date && (
        <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
          <div className="bg-red-950/30 border border-red-900/50 rounded p-2">
            <div className="text-gray-500 text-[10px]">最佳日</div>
            <div className="text-red-400 font-mono">+{formatMoney(summary.bestDay.pnl)}</div>
            <div className="text-gray-500 text-[10px]">{summary.bestDay.date}</div>
          </div>
          <div className="bg-green-950/30 border border-green-900/50 rounded p-2">
            <div className="text-gray-500 text-[10px]">最差日</div>
            <div className="text-green-400 font-mono">{formatMoney(summary.worstDay.pnl)}</div>
            <div className="text-gray-500 text-[10px]">{summary.worstDay.date}</div>
          </div>
        </div>
      )}

      {loading && (
        <div className="text-center text-xs text-gray-500 py-2">加载中...</div>
      )}
    </div>
  );
}
