'use client';

import { useState, useEffect, useCallback } from 'react';

interface GpuDevice {
  id: string;
  name: string;
  model: string;
  manufacturer: string;
  memory_gb: number;
  power_watt: number;
  node_id: string;
  node_name: string;
  status: string;
  rack_location: string;
}

interface Node {
  id: string;
  name: string;
  cpu_model: string;
  cpu_count: number;
  ram_gb: number;
  status: string;
  gpu_count: number;
  rack_location: string;
  gpus?: GpuDevice[];
}

const statusConfig: Record<string, { label: string; color: string; icon: string }> = {
  online: { label: '在线', color: 'bg-emerald-900/50 text-emerald-300 border-emerald-800', icon: '✅' },
  offline: { label: '离线', color: 'bg-slate-800 text-slate-400 border-slate-700', icon: '⭕' },
  maintenance: { label: '维护', color: 'bg-amber-900/50 text-amber-300 border-amber-800', icon: '🔧' },
  fault: { label: '故障', color: 'bg-red-900/50 text-red-300 border-red-800', icon: '❌' },
  reserved: { label: '预留', color: 'bg-purple-900/50 text-purple-300 border-purple-800', icon: '🔒' },
};

const PAGE_SIZE = 24;

export default function GpuInfrastructure() {
  const [gpus, setGpus] = useState<GpuDevice[]>([]);
  const [nodes, setNodes] = useState<Node[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'gpu' | 'node'>('gpu');
  const [filter, setFilter] = useState<string>('all');
  const [gpuPage, setGpuPage] = useState(1);
  const [expandedNode, setExpandedNode] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/devices');
      const json = await res.json();
      if (json.success) {
        setGpus((json.data || []).map((d: any[]) => ({
          id: d[0], name: d[1], model: d[2], manufacturer: d[3],
          memory_gb: d[4], power_watt: d[6], node_id: d[8],
          node_name: d[13], status: d[9], rack_location: d[10],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch infrastructure:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchNodes = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/nodes');
      const json = await res.json();
      if (json.success) {
        setNodes((json.data || []).map((d: any[]) => ({
          id: d[0], name: d[1], cpu_model: d[2], cpu_count: d[3],
          ram_gb: d[4], status: d[8], gpu_count: d[9], rack_location: d[7],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch nodes:', e);
    }
  }, []);

  useEffect(() => {
    fetchData();
    fetchNodes();
  }, [fetchData, fetchNodes]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const filteredGpus = filter === 'all' ? gpus : gpus.filter(g => g.status === filter);
  const totalGpuPages = Math.ceil(filteredGpus.length / PAGE_SIZE);
  const pagedGpus = filteredGpus.slice((gpuPage - 1) * PAGE_SIZE, gpuPage * PAGE_SIZE);

  // 按型号分组统计
  const modelStats = gpus.reduce((acc, gpu) => {
    if (!acc[gpu.model]) acc[gpu.model] = { total: 0, online: 0 };
    acc[gpu.model].total++;
    if (gpu.status === 'online') acc[gpu.model].online++;
    return acc;
  }, {} as Record<string, { total: number; online: number }>);

  // 获取节点下的GPU
  const getNodeGpus = (nodeId: string) => gpus.filter(g => g.node_id === nodeId);

  return (
    <div className="space-y-4">
      {/* 型号统计 */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {Object.entries(modelStats).map(([model, stats]) => (
          <div key={model} className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-center">
            <div className="text-xs text-slate-400 truncate">{model}</div>
            <div className="text-lg font-bold text-white">{stats.total}</div>
            <div className="text-xs text-emerald-400">{stats.online} 在线</div>
          </div>
        ))}
      </div>

      {/* 视图切换 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setView('gpu')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              view === 'gpu' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🖥️ GPU 视图 ({gpus.length})
          </button>
          <button
            onClick={() => setView('node')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              view === 'node' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🗄️ 节点视图 ({nodes.length})
          </button>
        </div>

        {view === 'gpu' && (
          <div className="flex items-center gap-2">
            {['all', 'online', 'offline', 'maintenance', 'fault', 'reserved'].map((s) => (
              <button
                key={s}
                onClick={() => { setFilter(s); setGpuPage(1); }}
                className={`px-2 py-1 text-xs rounded-lg border transition-colors ${
                  filter === s
                    ? 'bg-cyan-900/50 border-cyan-700 text-cyan-300'
                    : 'border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                {s === 'all' ? '全部' : statusConfig[s]?.label || s}
                {s !== 'all' && ` (${gpus.filter(g => g.status === s).length})`}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* GPU 列表 */}
      {view === 'gpu' && (
        <>
          <div className="grid gap-2">
            {pagedGpus.map((gpu) => {
              const status = statusConfig[gpu.status] || statusConfig.offline;
              return (
                <div key={gpu.id} className="bg-slate-900 border border-slate-800 rounded-lg p-3 hover:border-slate-700 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-lg">🖥️</span>
                      <div>
                        <div className="text-sm font-medium text-white">{gpu.name}</div>
                        <div className="text-xs text-slate-400 flex items-center gap-2">
                          <span className="px-1.5 py-0.5 bg-slate-800 rounded text-slate-300">{gpu.manufacturer}</span>
                          <span>{gpu.model}</span>
                          <span>·</span>
                          <span>{gpu.memory_gb}GB</span>
                          <span>·</span>
                          <span>{gpu.power_watt}W</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">{gpu.node_name || gpu.node_id}</div>
                        <div className="text-xs text-slate-500">{gpu.rack_location}</div>
                      </div>
                      <span className={`px-2 py-1 text-xs rounded-lg border ${status.color}`}>
                        {status.icon} {status.label}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          {filteredGpus.length === 0 && (
            <div className="text-center py-10 text-slate-500">暂无GPU设备数据</div>
          )}
          {/* 分页 */}
          {totalGpuPages > 1 && (
            <div className="flex items-center justify-center gap-2">
              <button
                onClick={() => setGpuPage(p => Math.max(1, p - 1))}
                disabled={gpuPage === 1}
                className="px-3 py-1 text-xs border border-slate-700 rounded-lg text-slate-400 hover:text-white disabled:opacity-50"
              >
                ←
              </button>
              <span className="text-xs text-slate-400">
                第 {gpuPage} / {totalGpuPages} 页 ({filteredGpus.length} 台)
              </span>
              <button
                onClick={() => setGpuPage(p => Math.min(totalGpuPages, p + 1))}
                disabled={gpuPage === totalGpuPages}
                className="px-3 py-1 text-xs border border-slate-700 rounded-lg text-slate-400 hover:text-white disabled:opacity-50"
              >
                →
              </button>
            </div>
          )}
        </>
      )}

      {/* 节点列表 */}
      {view === 'node' && (
        <div className="grid gap-3">
          {nodes.map((node) => {
            const status = statusConfig[node.status] || statusConfig.offline;
            const isExpanded = expandedNode === node.id;
            const nodeGpus = isExpanded ? getNodeGpus(node.id) : [];
            return (
              <div key={node.id} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                <div
                  className="p-4 hover:border-slate-700 transition-colors cursor-pointer"
                  onClick={() => setExpandedNode(isExpanded ? null : node.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <span className="text-2xl">🗄️</span>
                      <div>
                        <div className="font-medium text-white">{node.name}</div>
                        <div className="text-xs text-slate-400 flex items-center gap-2">
                          <span>{node.cpu_model}</span>
                          <span>·</span>
                          <span>{node.cpu_count}核</span>
                          <span>·</span>
                          <span>{node.ram_gb}GB</span>
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-xs text-slate-400">{node.gpu_count} GPU</div>
                        <div className="text-xs text-slate-500">{node.rack_location}</div>
                      </div>
                      <span className={`px-2 py-1 text-xs rounded-lg border ${status.color}`}>
                        {status.icon} {status.label}
                      </span>
                      <span className="text-slate-500">{isExpanded ? '▼' : '▶'}</span>
                    </div>
                  </div>
                </div>
                {isExpanded && nodeGpus.length > 0 && (
                  <div className="border-t border-slate-800 p-3 bg-slate-950/50">
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                      {nodeGpus.map(gpu => (
                        <div key={gpu.id} className="bg-slate-800/50 rounded-lg p-2 text-xs">
                          <div className="text-white truncate">{gpu.name}</div>
                          <div className="text-slate-500">{gpu.model} · {gpu.memory_gb}GB</div>
                          <span className={`inline-block mt-1 px-1.5 py-0.5 rounded text-xs ${
                            statusConfig[gpu.status]?.color || statusConfig.offline.color
                          }`}>
                            {statusConfig[gpu.status]?.label || gpu.status}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {nodes.length === 0 && (
            <div className="text-center py-10 text-slate-500">暂无节点数据</div>
          )}
        </div>
      )}
    </div>
  );
}
