'use client';

import React, { useState } from 'react';

interface WalkForwardData {
  rebalanceDays: number;
  topN: number;
  windowCount: number;
  totalReturn: number;
  annualizedSharpe: number;
  winRate: number;
  maxDrawdown: number;
  avgExcessReturn: number;
  excessWinRate: number;
  robustnessScore: number;
  rating: string;
  diagnosis: string;
  warnings: string[];
}

/**
 * Walk-Forward 推荐验证面板 (P0-3)
 *
 * 调用 /api/stock/factor-analysis-v2?action=walkforward
 * 展示 OOS 累计收益、胜率、最大回撤、稳健性评分
 */
export function WalkforwardButton({ period }: { period: '5d' | '20d' }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<WalkForwardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleVerify = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        action: 'walkforward',
        forwardPeriod: period === '5d' ? '5' : '20',
        limit: '10',
        weightMode: 'default',
      });
      const res = await fetch(`/api/stock/factor-analysis-v2?${params}`);
      const json = await res.json();
      if (json.success && json.walkforward) {
        setData(json.walkforward);
      } else {
        setError(json.error || '验证失败');
      }
    } catch (e: any) {
      setError(e.message || '网络错误');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mb-3">
      <button
        onClick={handleVerify}
        disabled={loading}
        className="text-xs px-3 py-1.5 rounded bg-slate-700 hover:bg-slate-600 text-slate-200 border border-slate-600 transition-colors disabled:opacity-50 whitespace-nowrap"
        title="用历史窗口验证当前推荐权重是否稳健"
      >
        {loading ? '⏳ 验证中...' : '📊 WF 验证'}
      </button>

      {error && (
        <span className="ml-2 text-xs text-red-400">{error}</span>
      )}

      {data && (
        <div className="mt-2 p-2 rounded bg-slate-800/60 border border-slate-700 text-xs grid grid-cols-3 sm:grid-cols-5 gap-x-3 gap-y-1">
          <div>
            <span className="text-slate-500">评级</span>
            <span className={`ml-1 font-bold ${
              data.rating.startsWith('A') ? 'text-emerald-400' :
              data.rating === 'B' ? 'text-yellow-400' : 'text-red-400'
            }`}>{data.rating}</span>
          </div>
          <div>
            <span className="text-slate-500">累计收益</span>
            <span className={`ml-1 font-medium ${data.totalReturn >= 0 ? 'text-red-400' : 'text-emerald-400'}`}>
              {data.totalReturn >= 0 ? '+' : ''}{data.totalReturn.toFixed(1)}%
            </span>
          </div>
          <div>
            <span className="text-slate-500">胜率</span>
            <span className="ml-1 text-slate-200">{(data.winRate * 100).toFixed(0)}%</span>
          </div>
          <div>
            <span className="text-slate-500">最大回撤</span>
            <span className="ml-1 text-emerald-400">{data.maxDrawdown.toFixed(1)}%</span>
          </div>
          <div>
            <span className="text-slate-500">夏普</span>
            <span className="ml-1 text-slate-200">{data.annualizedSharpe.toFixed(2)}</span>
          </div>
          <div className="col-span-3 sm:col-span-5 mt-1 pt-1 border-t border-slate-700">
            <span className="text-slate-500">诊断: </span>
            <span className="text-slate-300">{data.diagnosis}</span>
          </div>
        </div>
      )}
    </div>
  );
}
