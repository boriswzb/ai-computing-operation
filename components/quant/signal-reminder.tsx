'use client';
import { useAutoPilot } from './auto-pilot-provider';

/**
 * 买卖信号提醒条 — 显示最近的强信号，提醒用户去实盘操作
 */
export function SignalReminder() {
  const ap = useAutoPilot();
  const signals = ap.signalHistory || [];

  // 只显示近 5 分钟内的强信号
  const recent = signals.filter(s =>
    s.strength >= 0.6 && Date.now() - s.timestamp < 5 * 60 * 1000
  );
  if (recent.length === 0) return null;

  return (
    <div className="mb-4 p-3 rounded-xl border border-amber-500/40 bg-amber-500/10">
      <div className="flex items-center gap-2 mb-2">
        <span className="text-lg">📢</span>
        <span className="font-semibold text-amber-300 text-sm">买卖信号提醒</span>
        <span className="text-xs text-slate-400 ml-auto">强度≥60%，建议关注</span>
      </div>
      {recent.slice(0, 5).map((s, i) => (
        <div key={i} className="flex items-center gap-3 py-1.5 border-b border-slate-700/30 last:border-0">
          <span className={`text-base ${s.direction === 'long' ? 'text-green-400' : 'text-red-400'}`}>
            {s.direction === 'long' ? '🟢' : '🔴'}
          </span>
          <span className="font-mono text-sm text-slate-200">{s.code}</span>
          <span className={`text-xs font-medium ${s.direction === 'long' ? 'text-green-400' : 'text-red-400'}`}>
            {s.direction === 'long' ? '买入' : '卖出'}  {(s.strength * 100).toFixed(0)}%
          </span>
          <span className="text-xs text-slate-400 flex-1 truncate">{s.reason}</span>
          <button
            onClick={() => {
              const msg = `${s.direction === 'long' ? '买入' : '卖出'} ${s.code}，信号强度${(s.strength * 100).toFixed(0)}%，${s.reason}`;
              navigator.clipboard.writeText(msg);
              alert('已复制到剪贴板：' + msg);
            }}
            className="text-xs px-2 py-0.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-300 shrink-0"
          >
            复制 → 实盘
          </button>
        </div>
      ))}
    </div>
  );
}