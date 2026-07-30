'use client';

import { useState, useEffect, useCallback } from 'react';

interface OptimizationData {
  lowUtilGpus: any[];
  highUtilGpus: any[];
  utilByModel: any[];
  tenantCosts: any[];
  potentialSavingPerDay: string;
  summary: {
    lowUtilCount: number;
    highUtilCount: number;
    totalPowerWaste: string;
  };
}

export default function CostOptimization() {
  const [data, setData] = useState<OptimizationData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/optimization');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 120000);
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">分析中...</div>;
  if (!data) return <div className="text-center py-20 text-slate-400">暂无数据</div>;

  return (
    <div className="space-y-6">
      {/* 节省潜力 */}
      <div className="bg-gradient-to-r from-emerald-900/30 to-cyan-900/30 border border-emerald-800 rounded-xl p-6">
        <h3 className="text-lg font-bold text-white mb-4">💰 成本优化建议</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <div className="text-3xl font-bold text-emerald-400">¥{data.potentialSavingPerDay}</div>
            <div className="text-sm text-slate-300">每日潜在节省（空闲卡功耗）</div>
          </div>
          <div>
            <div className="text-3xl font-bold text-amber-400">{data.summary.lowUtilCount}</div>
            <div className="text-sm text-slate-300">空闲 GPU（利用率&lt;10%）</div>
          </div>
          <div>
            <div className="text-3xl font-bold text-red-400">{data.summary.totalPowerWaste}W</div>
            <div className="text-sm text-slate-300">空闲卡总功耗浪费</div>
          </div>
        </div>
      </div>

      {/* 按型号利用率 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📊 各型号利用率分布</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="pb-2">型号</th>
                <th className="pb-2">总数</th>
                <th className="pb-2">平均利用率</th>
                <th className="pb-2">空闲卡</th>
                <th className="pb-2">饱和卡</th>
              </tr>
            </thead>
            <tbody>
              {data.utilByModel.map((m: any, i: number) => (
                <tr key={i} className="border-b border-slate-800/50">
                  <td className="py-2 text-white">{m[0]}</td>
                  <td className="py-2 text-slate-300">{m[1]}</td>
                  <td className="py-2">
                    <span className={`font-medium ${(m[2] || 0) < 30 ? 'text-amber-400' : (m[2] || 0) > 80 ? 'text-emerald-400' : 'text-white'}`}>
                      {(m[2] || 0).toFixed(1)}%
                    </span>
                  </td>
                  <td className="py-2">
                    <span className={`${(m[3] || 0) > 0 ? 'text-amber-400' : 'text-slate-500'}`}>
                      {m[3] || 0}
                    </span>
                  </td>
                  <td className="py-2">
                    <span className={`${(m[4] || 0) > 0 ? 'text-red-400' : 'text-slate-500'}`}>
                      {m[4] || 0}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 低利用率 GPU */}
      {data.lowUtilGpus.length > 0 && (
        <div className="bg-slate-900 border border-amber-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-amber-300 mb-4">⚠️ 低利用率 GPU（建议回收或重新分配）</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.lowUtilGpus.slice(0, 12).map((gpu: any, i: number) => (
              <div key={i} className="bg-slate-800 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-white">{gpu[1]}</div>
                    <div className="text-xs text-slate-400">{gpu[2]} · {gpu[4]}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-amber-400">{(gpu[5] || 0).toFixed(1)}%</div>
                    <div className="text-xs text-slate-500">利用率</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 高利用率 GPU */}
      {data.highUtilGpus.length > 0 && (
        <div className="bg-slate-900 border border-red-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-red-300 mb-4">🔥 高利用率 GPU（可能需要扩容）</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.highUtilGpus.slice(0, 12).map((gpu: any, i: number) => (
              <div key={i} className="bg-slate-800 rounded-lg p-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm text-white">{gpu[1]}</div>
                    <div className="text-xs text-slate-400">{gpu[2]} · {gpu[4]}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-red-400">{(gpu[5] || 0).toFixed(1)}%</div>
                    <div className="text-xs text-slate-500">利用率</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 租户成本排名 */}
      {data.tenantCosts.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">🏢 租户成本排名（近30天）</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="pb-2">租户</th>
                  <th className="pb-2">总费用</th>
                  <th className="pb-2">GPU 时长</th>
                  <th className="pb-2">Token 消耗</th>
                </tr>
              </thead>
              <tbody>
                {data.tenantCosts.map((t: any, i: number) => (
                  <tr key={i} className="border-b border-slate-800/50">
                    <td className="py-2 text-white">{t[0]}</td>
                    <td className="py-2 text-amber-300">¥{(t[1] || 0).toFixed(2)}</td>
                    <td className="py-2 text-slate-300">{(t[2] || 0).toFixed(1)}h</td>
                    <td className="py-2 text-slate-300">{t[3] || 0}</td>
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
