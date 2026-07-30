'use client';

import { useState, useEffect, useCallback } from 'react';

export default function ClusterTopology() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [selectedRack, setSelectedRack] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/topology');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return null;

  const getHeatColor = (utilization: number) => {
    if (utilization >= 80) return 'bg-red-500/60 border-red-400';
    if (utilization >= 60) return 'bg-amber-500/60 border-amber-400';
    if (utilization >= 30) return 'bg-cyan-500/60 border-cyan-400';
    return 'bg-emerald-500/60 border-emerald-400';
  };

  const getNetworkColor = (type: string) => {
    switch (type) {
      case 'IB': return 'border-blue-500 bg-blue-900/30';
      case 'RoCE': return 'border-purple-500 bg-purple-900/30';
      case 'HCCS': return 'border-red-500 bg-red-900/30';
      case 'Ethernet': return 'border-slate-500 bg-slate-800/50';
      default: return 'border-slate-600 bg-slate-800/30';
    }
  };

  // 按机架分组节点
  const rackGroups = (data.rackNodes || []).reduce((acc: any, node: any[]) => {
    const rackId = node[7]?.substring(0, 3) || 'unknown';
    if (!acc[rackId]) acc[rackId] = [];
    acc[rackId].push(node);
    return acc;
  }, {});

  return (
    <div className="space-y-6">
      {/* 集群概览 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-sm text-slate-400">上报GPU</div>
          <div className="text-2xl font-bold text-white">{data.latestMetrics?.[0] || 0}</div>
          <div className="text-xs text-emerald-400">最近5分钟</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-sm text-slate-400">平均利用率</div>
          <div className="text-2xl font-bold text-cyan-300">{data.latestMetrics?.[1]?.toFixed(1) || 0}%</div>
          <div className="text-xs text-slate-500">全集群</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-sm text-slate-400">平均温度</div>
          <div className="text-2xl font-bold text-amber-300">{data.latestMetrics?.[2]?.toFixed(1) || 0}°C</div>
          <div className="text-xs text-slate-500">全集群</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-sm text-slate-400">总功耗</div>
          <div className="text-2xl font-bold text-red-300">{data.latestMetrics?.[4]?.toFixed(1) || 0} kW</div>
          <div className="text-xs text-slate-500">实时</div>
        </div>
      </div>

      {/* 网络域分布 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-medium text-slate-300 mb-4">🌐 网络域分布</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {(data.networkDomains || []).map((domain: any[], i: number) => {
            const pool = data.poolDistribution?.find((p: any) => p[4] === domain[0] && p[5] === 'active');
            return (
              <div key={i} className={`border rounded-lg p-4 ${getNetworkColor(domain[0])}`}>
                <div className="text-xs text-slate-400">{domain[0] || 'None'}</div>
                <div className="text-lg font-bold text-white mt-1">{domain[1] || 0} 资源池</div>
                <div className="text-xs text-slate-400">{pool ? pool[1] : '-'}</div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 机架拓扑视图 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-medium text-slate-300 mb-4">🏗️ 机架拓扑</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {Object.entries(rackGroups).map(([rackId, nodes]) => {
            const rackUtil = data.utilizationHeatmap?.find((h: any) => h[0] === rackId);
            const avgUtil = rackUtil?.[1] || 0;
            return (
              <div
                key={rackId}
                onClick={() => setSelectedRack(selectedRack === rackId ? null : rackId)}
                className={`border rounded-lg p-3 cursor-pointer transition-all ${
                  selectedRack === rackId ? 'ring-2 ring-cyan-500' : ''
                } ${getHeatColor(avgUtil)}`}
              >
                <div className="text-xs text-slate-300 font-medium">机架 {rackId}</div>
                <div className="text-lg font-bold text-white">{nodes.length} 节点</div>
                <div className="text-xs text-slate-300">
                  {(nodes as any[]).reduce((sum: number, n: any[]) => sum + (n[9] || 0), 0)} GPU
                </div>
                <div className="text-xs text-slate-300 mt-1">
                  利用率: {avgUtil.toFixed(0)}%
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 选中机架的节点详情 */}
      {selectedRack && rackGroups[selectedRack] && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium text-slate-300 mb-4">
            🗄️ 机架 {selectedRack} 节点详情
          </h3>
          <div className="grid gap-3">
            {rackGroups[selectedRack].map((node: any[], i: number) => (
              <div key={i} className="bg-slate-800/30 rounded-lg p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-sm font-medium text-white">{node[1]}</div>
                    <div className="text-xs text-slate-400">
                      {node[2]} · {node[3]}核 · {node[4]}GB
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="text-xs text-cyan-300">{node[17] || 0} / {node[9] || 0} GPU在线</div>
                      <div className="text-xs text-slate-500">{node[7]}</div>
                    </div>
                    <span className={`px-2 py-1 text-xs rounded border ${
                      node[8] === 'online'
                        ? 'bg-emerald-900/50 text-emerald-300 border-emerald-800'
                        : node[8] === 'maintenance'
                        ? 'bg-amber-900/50 text-amber-300 border-amber-800'
                        : node[8] === 'fault'
                        ? 'bg-red-900/50 text-red-300 border-red-800'
                        : 'bg-slate-800 text-slate-400 border-slate-700'
                    }`}>
                      {node[8] === 'online' ? '在线' : node[8] === 'maintenance' ? '维护' : node[8] === 'fault' ? '故障' : '离线'}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 资源池分布 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-medium text-slate-300 mb-4">📦 资源池分布</h3>
        <div className="grid gap-3">
          {(data.poolDistribution || []).map((pool: any[], i: number) => (
            <div key={i} className={`border rounded-lg p-4 ${getNetworkColor(pool[4])}`}>
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-white">{pool[1]}</div>
                  <div className="text-xs text-slate-400">{pool[2]}</div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs text-slate-500">{pool[4]} · GPU数: {JSON.parse(pool[3] || '[]').length}</div>
                  </div>
                  <span className={`px-2 py-1 text-xs rounded border ${
                    pool[5] === 'active'
                      ? 'bg-emerald-900/50 text-emerald-300 border-emerald-800'
                      : 'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    {pool[5] === 'active' ? '活跃' : pool[5] === 'maintenance' ? '维护' : '停用'}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 利用率热图 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-medium text-slate-300 mb-4">🌡️ 机架利用率热图</h3>
        <div className="grid grid-cols-4 md:grid-cols-8 gap-2">
          {(data.utilizationHeatmap || []).map((rack: any[], i: number) => (
            <div key={i} className={`border rounded-lg p-3 text-center ${getHeatColor(rack[2])}`}>
              <div className="text-xs text-slate-300">{rack[0]}</div>
              <div className="text-lg font-bold text-white">{rack[2]?.toFixed(0)}%</div>
              <div className="text-xs text-slate-300">{rack[3]?.toFixed(0)}°C</div>
            </div>
          ))}
        </div>
        <div className="flex items-center justify-center gap-4 mt-4 text-xs text-slate-400">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500/60"></span> &lt;30%</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-cyan-500/60"></span> 30-60%</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500/60"></span> 60-80%</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500/60"></span> &gt;80%</span>
        </div>
      </div>
    </div>
  );
}
