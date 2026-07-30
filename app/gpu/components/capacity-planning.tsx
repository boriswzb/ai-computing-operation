'use client';

import { useState, useEffect, useCallback } from 'react';

interface CapacityData {
  inventory: any[];
  byVdc: any[];
  usageTrend: any[];
  reservations: any[];
}

export default function CapacityPlanning() {
  const [data, setData] = useState<CapacityData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/capacity');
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

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return <div className="text-center py-20 text-slate-400">暂无数据</div>;

  // 计算总容量
  const totalGpus = data.inventory.reduce((a: number, b: any) => a + (b[1] || 0), 0);
  const totalAvailable = data.inventory.reduce((a: number, b: any) => a + (b[2] || 0), 0);
  const totalReserved = data.inventory.reduce((a: number, b: any) => a + (b[3] || 0), 0);

  return (
    <div className="space-y-6">
      {/* 总容量 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">总 GPU</div>
          <div className="text-2xl font-bold text-white">{totalGpus}</div>
        </div>
        <div className="bg-slate-900 border border-emerald-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">可用</div>
          <div className="text-2xl font-bold text-emerald-400">{totalAvailable}</div>
        </div>
        <div className="bg-slate-900 border border-purple-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">已预留</div>
          <div className="text-2xl font-bold text-purple-400">{totalReserved}</div>
        </div>
        <div className="bg-slate-900 border border-cyan-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">分配率</div>
          <div className="text-2xl font-bold text-cyan-400">
            {totalGpus > 0 ? ((totalReserved / totalGpus) * 100).toFixed(0) : 0}%
          </div>
        </div>
      </div>

      {/* 按型号库存 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📦 库存明细（按型号）</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="pb-2">型号</th>
                <th className="pb-2">总数</th>
                <th className="pb-2">可用</th>
                <th className="pb-2">预留</th>
                <th className="pb-2">维护</th>
                <th className="pb-2">故障</th>
                <th className="pb-2">总显存</th>
                <th className="pb-2">状态</th>
              </tr>
            </thead>
            <tbody>
              {data.inventory.map((inv: any, i: number) => {
                const total = inv[1] || 0;
                const available = inv[2] || 0;
                const fault = inv[5] || 0;
                const healthRate = total > 0 ? ((available / total) * 100).toFixed(0) : 0;
                return (
                  <tr key={i} className="border-b border-slate-800/50">
                    <td className="py-2 text-white font-medium">{inv[0]}</td>
                    <td className="py-2 text-slate-300">{total}</td>
                    <td className="py-2 text-emerald-400">{available}</td>
                    <td className="py-2 text-purple-400">{inv[3] || 0}</td>
                    <td className="py-2 text-amber-400">{inv[4] || 0}</td>
                    <td className="py-2">
                      <span className={fault > 0 ? 'text-red-400' : 'text-slate-500'}>{fault}</span>
                    </td>
                    <td className="py-2 text-slate-300">{(inv[6] || 0).toLocaleString()} GB</td>
                    <td className="py-2">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 bg-slate-700 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${Number(healthRate) >= 80 ? 'bg-emerald-500' : Number(healthRate) >= 50 ? 'bg-amber-500' : 'bg-red-500'}`}
                            style={{ width: `${healthRate}%` }}
                          />
                        </div>
                        <span className="text-xs text-slate-400">{healthRate}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* VDC 分配 */}
      {data.byVdc.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">🗂️ VDC 分配情况</h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.byVdc.map((vdc: any, i: number) => {
              const quota = vdc[1] || 0;
              const allocated = vdc[2] || 0;
              const rate = quota > 0 ? (allocated / quota) * 100 : 0;
              return (
                <div key={i} className="bg-slate-800 rounded-lg p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="text-sm text-white">{vdc[0]}</div>
                    <div className="text-xs text-slate-400">{allocated}/{quota} 卡</div>
                  </div>
                  <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
                    <div
                      className={`h-full ${rate >= 90 ? 'bg-red-500' : rate >= 70 ? 'bg-amber-500' : 'bg-emerald-500'}`}
                      style={{ width: `${Math.min(100, rate)}%` }}
                    />
                  </div>
                  <div className="text-xs text-slate-500 mt-1">剩余: {vdc[3] || 0} 卡</div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 预留 */}
      {data.reservations.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">📋 活跃预留</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="pb-2">GPU型号</th>
                  <th className="pb-2">数量</th>
                  <th className="pb-2">类型</th>
                  <th className="pb-2">状态</th>
                </tr>
              </thead>
              <tbody>
                {data.reservations.map((r: any, i: number) => (
                  <tr key={i} className="border-b border-slate-800/50">
                    <td className="py-2 text-white">{r[0]}</td>
                    <td className="py-2 text-slate-300">{r[1]}</td>
                    <td className="py-2 text-slate-300">{r[2]}</td>
                    <td className="py-2">
                      <span className={`text-xs px-2 py-0.5 rounded ${
                        r[3] === 'active' ? 'bg-emerald-900 text-emerald-400' :
                        r[3] === 'approved' ? 'bg-cyan-900 text-cyan-400' :
                        'bg-amber-900 text-amber-400'
                      }`}>
                        {r[3]}
                      </span>
                    </td>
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
