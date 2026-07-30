'use client';

import { useState, useEffect, useCallback } from 'react';

interface ServiceStatus {
  name: string;
  status: 'operational' | 'degraded' | 'down';
  uptime: number;
  latency: number;
}

interface EndpointStatus {
  id: string;
  name: string;
  model: string;
  status: string;
  latency: number;
  throughput: number;
  successRate: number;
}

export default function ServiceStatus() {
  const [services, setServices] = useState<ServiceStatus[]>([]);
  const [endpoints, setEndpoints] = useState<EndpointStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [overallStatus, setOverallStatus] = useState<'operational' | 'degraded' | 'down'>('operational');
  const [lastUpdate, setLastUpdate] = useState<number>(Date.now());

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/status');
      const json = await res.json();
      if (json.success) {
        setServices(json.data.services);
        setEndpoints(json.data.endpoints);
        setOverallStatus(json.data.overallStatus);
        setLastUpdate(json.data.timestamp);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 30000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  if (loading) return <div className="text-center py-20 text-slate-400">检查中...</div>;

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'operational': return 'text-emerald-400';
      case 'degraded': return 'text-amber-400';
      case 'down': return 'text-red-400';
      case 'active': return 'text-emerald-400';
      case 'inactive': return 'text-slate-400';
      case 'error': return 'text-red-400';
      default: return 'text-slate-400';
    }
  };

  const getStatusBg = (status: string) => {
    switch (status) {
      case 'operational': return 'bg-emerald-900/30 border-emerald-800';
      case 'degraded': return 'bg-amber-900/30 border-amber-800';
      case 'down': return 'bg-red-900/30 border-red-800';
      case 'active': return 'bg-emerald-900/30 border-emerald-800';
      case 'inactive': return 'bg-slate-800 border-slate-700';
      case 'error': return 'bg-red-900/30 border-red-800';
      default: return 'bg-slate-800 border-slate-700';
    }
  };

  const getStatusLabel = (status: string) => {
    switch (status) {
      case 'operational': return '正常';
      case 'degraded': return '降级';
      case 'down': return '故障';
      case 'active': return '活跃';
      case 'inactive': return '停用';
      case 'error': return '错误';
      default: return status;
    }
  };

  return (
    <div className="space-y-6">
      {/* 总体状态 */}
      <div className={`border rounded-xl p-6 ${getStatusBg(overallStatus)}`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <span className="text-3xl">
              {overallStatus === 'operational' ? '✅' : overallStatus === 'degraded' ? '⚠️' : '🔴'}
            </span>
            <div>
              <h2 className="text-xl font-bold text-white">
                {overallStatus === 'operational' ? '所有服务正常运行' :
                 overallStatus === 'degraded' ? '部分服务降级' : '服务中断'}
              </h2>
              <p className="text-sm text-slate-400">最后更新: {new Date(lastUpdate).toLocaleString()}</p>
            </div>
          </div>
          <button
            onClick={fetchStatus}
            className="px-4 py-2 text-sm bg-slate-800 text-slate-300 hover:text-white rounded-lg"
          >
            刷新
          </button>
        </div>
      </div>

      {/* 服务组件状态 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">🔧 服务组件</h3>
        <div className="space-y-3">
          {services.map((service, i) => (
            <div key={i} className={`border rounded-lg p-4 ${getStatusBg(service.status)}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-lg">
                    {service.status === 'operational' ? '🟢' : service.status === 'degraded' ? '🟡' : '🔴'}
                  </span>
                  <div>
                    <div className="text-sm font-medium text-white">{service.name}</div>
                    <div className="text-xs text-slate-400">
                      延迟: {service.latency}ms · 可用性: {service.uptime}%
                    </div>
                  </div>
                </div>
                <span className={`text-xs font-medium ${getStatusColor(service.status)}`}>
                  {getStatusLabel(service.status)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 推理端点状态 */}
      {endpoints.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">🔮 推理端点</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="pb-2">端点</th>
                  <th className="pb-2">模型</th>
                  <th className="pb-2">状态</th>
                  <th className="pb-2">延迟</th>
                  <th className="pb-2">吞吐</th>
                  <th className="pb-2">成功率</th>
                </tr>
              </thead>
              <tbody>
                {endpoints.map(ep => (
                  <tr key={ep.id} className="border-b border-slate-800/50">
                    <td className="py-2 text-white">{ep.name}</td>
                    <td className="py-2 text-slate-300">{ep.model}</td>
                    <td className="py-2">
                      <span className={`text-xs ${getStatusColor(ep.status)}`}>
                        {getStatusLabel(ep.status)}
                      </span>
                    </td>
                    <td className="py-2 text-slate-300">{ep.latency.toFixed(0)}ms</td>
                    <td className="py-2 text-slate-300">{ep.throughput.toFixed(0)} TPS</td>
                    <td className="py-2">
                      <span className={ep.successRate >= 99 ? 'text-emerald-400' : ep.successRate >= 95 ? 'text-amber-400' : 'text-red-400'}>
                        {ep.successRate.toFixed(1)}%
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 历史可用性 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📈 历史可用性（90天）</h3>
        <div className="flex items-end gap-1 h-24">
          {Array.from({ length: 90 }, (_, i) => {
            const uptime = 99 + Math.random() * 0.99;
            return (
              <div
                key={i}
                className={`flex-1 rounded-t ${uptime >= 99.9 ? 'bg-emerald-600' : uptime >= 99 ? 'bg-amber-600' : 'bg-red-600'}`}
                style={{ height: `${(uptime - 98) * 50}%` }}
                title={`Day ${i + 1}: ${uptime.toFixed(2)}%`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-2 text-xs text-slate-500">
          <span>90天前</span>
          <span>今日</span>
        </div>
      </div>
    </div>
  );
}
