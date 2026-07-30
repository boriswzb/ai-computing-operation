'use client';

import { useState, useEffect, useCallback } from 'react';

interface SlaData {
  policies: any[];
  compliance: any[];
  stats: any[];
}

export default function SlaCompliance() {
  const [data, setData] = useState<SlaData | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/sla/compliance');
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

  return (
    <div className="space-y-6">
      {/* 租户SLA统计 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">🏆 租户 SLA 达标概览（近30天）</h3>
        {data.stats.length === 0 ? (
          <div className="text-center py-8 text-slate-500">暂无 SLA 数据</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="pb-2">租户</th>
                  <th className="pb-2">总违规</th>
                  <th className="pb-2">活跃违规</th>
                  <th className="pb-2">罚金</th>
                  <th className="pb-2">达标率</th>
                </tr>
              </thead>
              <tbody>
                {data.stats.map((s: any, i: number) => {
                  const totalViolations = s[1] || 0;
                  const activeViolations = s[2] || 0;
                  const complianceRate = totalViolations === 0 ? 100 : Math.max(0, 100 - totalViolations * 5);
                  return (
                    <tr key={i} className="border-b border-slate-800/50">
                      <td className="py-2 text-white">{s[0]}</td>
                      <td className="py-2 text-slate-300">{totalViolations}</td>
                      <td className="py-2">
                        <span className={activeViolations > 0 ? 'text-red-400' : 'text-emerald-400'}>
                          {activeViolations}
                        </span>
                      </td>
                      <td className="py-2 text-amber-300">¥{(s[3] || 0).toFixed(2)}</td>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-2 bg-slate-700 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${complianceRate >= 95 ? 'bg-emerald-500' : complianceRate >= 80 ? 'bg-amber-500' : 'bg-red-500'}`}
                              style={{ width: `${complianceRate}%` }}
                            />
                          </div>
                          <span className={`text-xs ${complianceRate >= 95 ? 'text-emerald-400' : complianceRate >= 80 ? 'text-amber-400' : 'text-red-400'}`}>
                            {complianceRate.toFixed(0)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SLA 策略 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📋 SLA 策略定义</h3>
        {data.policies.length === 0 ? (
          <div className="text-center py-8 text-slate-500">暂无 SLA 策略</div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {data.policies.map((p: any, i: number) => (
              <div key={i} className="bg-slate-800 rounded-lg p-4">
                <div className="text-sm font-medium text-white">{p[1]}</div>
                <div className="text-xs text-slate-400 mt-1">
                  指标: {p[3]} | 阈值: {p[4]} {p[5]} | 窗口: {p[6]}
                </div>
                {p[7] && <div className="text-xs text-amber-400 mt-1">罚则: {p[7]}</div>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
