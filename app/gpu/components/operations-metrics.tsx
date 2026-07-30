'use client';

import { useState, useEffect, useCallback } from 'react';

export default function OperationsMetrics() {
  const [data, setData] = useState<any>(null);
  const [alerts, setAlerts] = useState<any[]>([]);
  const [sla, setSla] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('month');
  const [activeTab, setActiveTab] = useState<'billing' | 'alerts' | 'sla'>('billing');

  const fetchData = useCallback(async () => {
    try {
      const [billingRes, alertsRes, slaRes] = await Promise.all([
        fetch(`/api/gpu/billing?period=${period}`),
        fetch('/api/gpu/alerts?status=unresolved'),
        fetch('/api/gpu/sla'),
      ]);
      const billing = await billingRes.json();
      const alertsJson = await alertsRes.json();
      const slaJson = await slaRes.json();

      if (billing.success) {
        // 计算总费用
        const usage = billing.data.usage || [];
        const totalCost = usage.reduce((sum: number, u: any) => sum + (u[4] || 0), 0);
        const gpuCost = totalCost; // 简化：假设都是GPU成本
        const tokenCost = 0;
        billing.data.totalCost = totalCost;
        billing.data.gpuCost = gpuCost;
        billing.data.tokenCost = tokenCost;
        billing.data.budgetRemaining = 100 - Math.min(100, (totalCost / 100000) * 100);
        setData(billing.data);
      }
      if (alertsJson.success) {
        const cols = alertsJson.columns || [];
        setAlerts((alertsJson.data || []).map((d: any[]) => {
          const obj: any = {};
          cols.forEach((c: string, i: number) => { obj[c] = d[i]; });
          return obj;
        }));
      }
      if (slaJson.success) setSla(slaJson.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [period]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const severityColors: Record<string, string> = {
    critical: 'bg-red-900/50 text-red-300 border-red-800',
    warning: 'bg-amber-900/50 text-amber-300 border-amber-800',
    info: 'bg-blue-900/50 text-blue-300 border-blue-800',
  };

  return (
    <div className="space-y-6">
      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'billing', label: '💰 计费中心', desc: '成本与账单' },
          { id: 'alerts', label: '🚨 告警中心', desc: '告警管理' },
          { id: 'sla', label: '📋 SLA管理', desc: '服务质量' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'billing' && (
        <>
          {/* 费用概览 */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">本月消费</div>
              <div className="text-2xl font-bold text-amber-300">¥{(data?.totalCost || 0).toFixed(2)}</div>
              <div className="text-xs text-slate-500 mt-1">实时统计</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">GPU费用</div>
              <div className="text-2xl font-bold text-white">¥{(data?.gpuCost || 0).toFixed(2)}</div>
              <div className="text-xs text-slate-500 mt-1">占比 {data?.gpuCost ? ((data.gpuCost / data.totalCost) * 100).toFixed(0) : 0}%</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">Token费用</div>
              <div className="text-2xl font-bold text-white">¥{(data?.tokenCost || 0).toFixed(2)}</div>
              <div className="text-xs text-slate-500 mt-1">占比 {data?.tokenCost ? ((data.tokenCost / data.totalCost) * 100).toFixed(0) : 0}%</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">预算剩余</div>
              <div className="text-2xl font-bold text-cyan-300">{data?.budgetRemaining || 100}%</div>
              <div className="w-full h-1.5 bg-slate-800 rounded-full mt-2 overflow-hidden">
                <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${100 - (data?.budgetRemaining || 0)}%` }} />
              </div>
            </div>
          </div>

          {/* 周期选择 + 计费规则 */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-5">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-slate-300">📊 组织用量统计</h3>
                <div className="flex items-center gap-2">
                  {['day', 'week', 'month'].map(p => (
                    <button
                      key={p}
                      onClick={() => setPeriod(p)}
                      className={`px-2 py-1 text-xs rounded border ${
                        period === p ? 'bg-cyan-900/50 border-cyan-700 text-cyan-300' : 'border-slate-700 text-slate-400'
                      }`}
                    >
                      {p === 'day' ? '今日' : p === 'week' ? '本周' : '本月'}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">组织</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">团队</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">作业数</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">活跃GPU</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">总费用</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(data?.usage || []).map((u: any[], i: number) => (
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
            </div>

            {/* 计费规则 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4">💰 计费规则</h3>
              <div className="space-y-3">
                {(data?.rates || []).map((rate: any[], i: number) => (
                  <div key={i} className="bg-slate-800/50 rounded-lg p-3 text-center">
                    <div className="text-xs text-slate-400 mb-1">{rate[1]}</div>
                    <div className="text-lg font-bold text-white">
                      {rate[2] ? `¥${rate[2]}/h` : `¥${rate[3]}/1K`}
                    </div>
                    <div className="text-xs text-slate-500">{rate[5] === 'gpu_hour' ? 'GPU/小时' : 'Token'}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* 按GPU型号统计 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-slate-300 mb-4">🖥️ 按GPU型号统计</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">GPU型号</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">作业数</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">总费用</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">占比</th>
                  </tr>
                </thead>
                <tbody>
                  {(data?.byModel || []).map((m: any[], i: number) => (
                    <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-white">{m[0]}</td>
                      <td className="px-4 py-3 text-slate-300">{m[1]}</td>
                      <td className="px-4 py-3 text-amber-300 font-medium">¥{(m[2] || 0).toFixed(2)}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${Math.min((m[2] / 100) * 100, 100)}%` }} />
                          </div>
                          <span className="text-xs text-slate-400">{((m[2] / 5000) * 100).toFixed(0)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === 'alerts' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <span className="text-sm text-white">未解决告警</span>
              <span className="px-2 py-0.5 bg-red-900/50 text-red-300 text-xs rounded-full border border-red-800">
                {alerts.length} 条
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button className="px-3 py-1.5 text-xs bg-slate-800 text-slate-300 hover:text-white rounded-lg">
                全部确认
              </button>
              <button className="px-3 py-1.5 text-xs bg-slate-800 text-slate-300 hover:text-white rounded-lg">
                全部解决
              </button>
            </div>
          </div>
          <div className="space-y-2">
            {alerts.map((alert, i) => (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-lg p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className={`w-2 h-2 rounded-full ${
                    alert.severity === 'critical' ? 'bg-red-500 animate-pulse' :
                    alert.severity === 'warning' ? 'bg-amber-500' : 'bg-blue-500'
                  }`} />
                  <div>
                    <div className="text-sm text-white">{alert.message}</div>
                    <div className="text-xs text-slate-500">
                      {alert.gpu_name || alert.node_name || '平台级'} · {new Date(alert.created_at * 1000).toLocaleString('zh-CN')}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {alert.acknowledged === 0 && (
                    <button className="px-2 py-1 text-xs border border-slate-700 text-slate-400 hover:text-white rounded">
                      确认
                    </button>
                  )}
                  <button className="px-2 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded">
                    解决
                  </button>
                </div>
              </div>
            ))}
            {alerts.length === 0 && (
              <div className="text-center py-10 text-slate-500">
                <div className="text-4xl mb-2">✅</div>
                <div>暂无未解决告警</div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === 'sla' && (
        <div className="space-y-4">
          {/* SLA策略 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-slate-300 mb-4">📋 SLA策略</h3>
            <div className="space-y-3">
              {(sla?.policies || []).map((policy: any[], i: number) => (
                <div key={i} className="bg-slate-800/30 rounded-lg p-4 flex items-center justify-between">
                  <div>
                    <div className="text-sm text-white">{policy[1]}</div>
                    <div className="text-xs text-slate-400">
                      {policy[3]}: {policy[4]}{policy[5]} · 评估窗口: {policy[6]}
                      {policy[9] && ` · 适用: ${policy[9]}`}
                    </div>
                  </div>
                  <div className="text-xs text-slate-500">{policy[7]}</div>
                </div>
              ))}
            </div>
          </div>

          {/* SLA违规记录 */}
          {(sla?.violations || []).length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4">⚠️ 近期违规记录</h3>
              <div className="space-y-2">
                {sla.violations.map((v: any[], i: number) => (
                  <div key={i} className="flex items-center justify-between text-xs text-slate-400 bg-slate-800/30 rounded p-3">
                    <span>{v[11] || v[1]}</span>
                    <span>实际: {v[4]} / 阈值: {v[5]}</span>
                    <span>{new Date(v[3] * 1000).toLocaleDateString('zh-CN')}</span>
                    <span className={v[7] === 1 ? 'text-emerald-400' : 'text-red-400'}>
                      {v[7] === 1 ? '已解决' : '未解决'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
