'use client';

import { useState, useEffect, useCallback } from 'react';

interface BillingData {
  usage: any[];
  byModel: any[];
  rates: any[];
  period: string;
}

export default function GpuBilling() {
  const [data, setData] = useState<BillingData | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('month');

  const fetchBilling = useCallback(async () => {
    try {
      const res = await fetch(`/api/gpu/billing?period=${period}`);
      const json = await res.json();
      if (json.success) {
        setData(json.data);
      }
    } catch (e) {
      console.error('Failed to fetch billing:', e);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => {
    fetchBilling();
  }, [fetchBilling]);

  if (loading) {
    return <div className="text-center py-20 text-slate-400">加载中...</div>;
  }

  return (
    <div className="space-y-6">
      {/* 周期选择 */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-400">统计周期：</span>
        {['day', 'week', 'month'].map((p) => (
          <button
            key={p}
            onClick={() => setPeriod(p)}
            className={`px-3 py-1 text-xs rounded-lg border transition-colors ${
              period === p
                ? 'bg-cyan-900/50 border-cyan-700 text-cyan-300'
                : 'border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {p === 'day' ? '今日' : p === 'week' ? '本周' : '本月'}
          </button>
        ))}
      </div>

      {/* 计费规则 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-slate-400 mb-4">💰 计费规则（元/GPU/小时）</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {data?.rates.map((rate: any[]) => (
            <div key={rate[0]} className="bg-slate-800/50 rounded-lg p-3 text-center">
              <div className="text-xs text-slate-400 mb-1">{rate[1]}</div>
              <div className="text-xl font-bold text-white">¥{rate[2]}</div>
            </div>
          ))}
        </div>
      </div>

      {/* 按团队/用户统计 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800">
          <span className="text-sm font-medium text-white">📊 用量统计</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-800/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs text-slate-400">用户</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">团队</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">作业数</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">活跃GPU</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">总费用</th>
              </tr>
            </thead>
            <tbody>
              {data?.usage.map((u: any[], i: number) => (
                <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                  <td className="px-4 py-3 text-white">{u[0]}</td>
                  <td className="px-4 py-3 text-slate-400">{u[1] || '-'}</td>
                  <td className="px-4 py-3 text-slate-300">{u[2]}</td>
                  <td className="px-4 py-3 text-cyan-300">{u[3] || 0}</td>
                  <td className="px-4 py-3 text-amber-300 font-medium">¥{(u[4] || 0).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(!data?.usage || data.usage.length === 0) && (
          <div className="text-center py-8 text-slate-500">暂无用量数据</div>
        )}
      </div>

      {/* 按GPU型号统计 */}
      {data?.byModel && data.byModel.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800">
            <span className="text-sm font-medium text-white">🖥️ 按GPU型号统计</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-800/50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">GPU型号</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">作业数</th>
                  <th className="px-4 py-3 text-left text-xs text-slate-400">总费用</th>
                </tr>
              </thead>
              <tbody>
                {data.byModel.map((m: any[], i: number) => (
                  <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                    <td className="px-4 py-3 text-white">{m[0]}</td>
                    <td className="px-4 py-3 text-slate-300">{m[1]}</td>
                    <td className="px-4 py-3 text-amber-300 font-medium">¥{(m[2] || 0).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
