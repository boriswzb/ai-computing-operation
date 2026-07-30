'use client';

import { useState, useEffect, useCallback } from 'react';

interface GpuCard {
  id: string;
  name: string;
  model: string;
  status: string;
  memory_gb: number;
  node_id: string;
  node_name: string;
  rack_location: string;
  utilization: number | null;
  memory_used_gb: number | null;
  temperature: number | null;
  power_watt: number | null;
  ecc_errors: number | null;
  xid_errors: number | null;
}

function getUtilColor(util: number | null): string {
  if (util === null) return 'bg-slate-700';
  if (util < 10) return 'bg-slate-600';
  if (util < 30) return 'bg-blue-900';
  if (util < 50) return 'bg-cyan-800';
  if (util < 70) return 'bg-emerald-700';
  if (util < 85) return 'bg-amber-600';
  return 'bg-red-600';
}

function getUtilLabel(util: number | null): string {
  if (util === null) return '--';
  return `${util.toFixed(0)}%`;
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'online': return 'border-emerald-500';
    case 'offline': return 'border-slate-600';
    case 'maintenance': return 'border-amber-500';
    case 'fault': return 'border-red-500';
    case 'reserved': return 'border-purple-500';
    default: return 'border-slate-700';
  }
}

export default function GpuHeatmap() {
  const [gpus, setGpus] = useState<GpuCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGpu, setSelectedGpu] = useState<GpuCard | null>(null);
  const [filter, setFilter] = useState<'all' | 'online' | 'idle' | 'hot' | 'fault'>('all');

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/heatmap');
      const json = await res.json();
      if (json.success) setGpus(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  // 统计
  const total = gpus.length;
  const online = gpus.filter(g => g.status === 'online').length;
  const idle = gpus.filter(g => g.utilization !== null && g.utilization < 10).length;
  const hot = gpus.filter(g => g.temperature !== null && g.temperature > 80).length;
  const fault = gpus.filter(g => g.status === 'fault' || (g.ecc_errors && g.ecc_errors > 0) || (g.xid_errors && g.xid_errors > 0)).length;
  const avgUtil = gpus.filter(g => g.utilization !== null).reduce((a, b) => a + (b.utilization || 0), 0) / (gpus.filter(g => g.utilization !== null).length || 1);

  // 过滤
  const filtered = gpus.filter(g => {
    if (filter === 'all') return true;
    if (filter === 'online') return g.status === 'online';
    if (filter === 'idle') return g.utilization !== null && g.utilization < 10 && g.status === 'online';
    if (filter === 'hot') return g.temperature !== null && g.temperature > 80;
    if (filter === 'fault') return g.status === 'fault' || (g.ecc_errors && g.ecc_errors > 0) || (g.xid_errors && g.xid_errors > 0);
    return true;
  });

  // 按节点分组
  const byNode = new Map<string, GpuCard[]>();
  filtered.forEach(g => {
    const key = g.node_name || g.node_id;
    if (!byNode.has(key)) byNode.set(key, []);
    byNode.get(key)!.push(g);
  });

  return (
    <div className="space-y-6">
      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">总 GPU</div>
          <div className="text-2xl font-bold text-white">{total}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">在线</div>
          <div className="text-2xl font-bold text-emerald-400">{online}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">平均利用率</div>
          <div className="text-2xl font-bold text-cyan-400">{avgUtil.toFixed(1)}%</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">空闲卡</div>
          <div className="text-2xl font-bold text-amber-400">{idle}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">告警/故障</div>
          <div className="text-2xl font-bold text-red-400">{fault}</div>
        </div>
      </div>

      {/* 过滤器 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'all', label: '全部' },
          { id: 'online', label: '在线' },
          { id: 'idle', label: '空闲' },
          { id: 'hot', label: '高温' },
          { id: 'fault', label: '故障' },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id as any)}
            className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${
              filter === f.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
        <div className="ml-auto text-xs text-slate-500">
          共 {filtered.length} 张卡
        </div>
      </div>

      {/* 图例 */}
      <div className="flex items-center gap-4 text-xs text-slate-400">
        <span>利用率:</span>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-slate-600"></div>&lt;10%</div>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-blue-900"></div>10-30%</div>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-cyan-800"></div>30-50%</div>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-emerald-700"></div>50-70%</div>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-amber-600"></div>70-85%</div>
        <div className="flex items-center gap-1"><div className="w-4 h-4 rounded bg-red-600"></div>&gt;85%</div>
      </div>

      {/* 热力图 */}
      <div className="space-y-4">
        {Array.from(byNode.entries()).map(([nodeName, nodeGpus]) => (
          <div key={nodeName} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="text-sm font-medium text-slate-300 mb-3">
              🖥️ {nodeName} <span className="text-slate-500">({nodeGpus.length} 卡)</span>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10 gap-2">
              {nodeGpus.map(gpu => (
                <button
                  key={gpu.id}
                  onClick={() => setSelectedGpu(gpu)}
                  className={`relative p-2 rounded-lg border-2 transition-all hover:scale-105 ${getUtilColor(gpu.utilization)} ${getStatusColor(gpu.status)}`}
                  title={`${gpu.name}\n${gpu.model}\n利用率: ${getUtilLabel(gpu.utilization)}\n温度: ${gpu.temperature?.toFixed(0) || '--'}°C`}
                >
                  <div className="text-[10px] text-white/70 truncate">{gpu.name.slice(-6)}</div>
                  <div className="text-xs font-bold text-white">{getUtilLabel(gpu.utilization)}</div>
                  {gpu.ecc_errors && gpu.ecc_errors > 0 && (
                    <div className="absolute -top-1 -right-1 w-3 h-3 bg-red-500 rounded-full text-[8px] text-white flex items-center justify-center">!</div>
                  )}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>

      {/* 详情弹窗 */}
      {selectedGpu && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setSelectedGpu(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold text-white">{selectedGpu.name}</h3>
              <button onClick={() => setSelectedGpu(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-slate-400">型号</div>
                <div className="text-white">{selectedGpu.model}</div>
              </div>
              <div>
                <div className="text-slate-400">状态</div>
                <div className={`font-medium ${selectedGpu.status === 'online' ? 'text-emerald-400' : selectedGpu.status === 'fault' ? 'text-red-400' : 'text-amber-400'}`}>
                  {selectedGpu.status}
                </div>
              </div>
              <div>
                <div className="text-slate-400">利用率</div>
                <div className="text-white">{selectedGpu.utilization?.toFixed(1) || '--'}%</div>
              </div>
              <div>
                <div className="text-slate-400">显存</div>
                <div className="text-white">{selectedGpu.memory_used_gb?.toFixed(1) || '--'} / {selectedGpu.memory_gb} GB</div>
              </div>
              <div>
                <div className="text-slate-400">温度</div>
                <div className={`font-medium ${(selectedGpu.temperature || 0) > 80 ? 'text-red-400' : 'text-white'}`}>
                  {selectedGpu.temperature?.toFixed(0) || '--'}°C
                </div>
              </div>
              <div>
                <div className="text-slate-400">功耗</div>
                <div className="text-white">{selectedGpu.power_watt?.toFixed(0) || '--'}W</div>
              </div>
              <div>
                <div className="text-slate-400">ECC 错误</div>
                <div className={`font-medium ${(selectedGpu.ecc_errors || 0) > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {selectedGpu.ecc_errors || 0}
                </div>
              </div>
              <div>
                <div className="text-slate-400">XID 错误</div>
                <div className={`font-medium ${(selectedGpu.xid_errors || 0) > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                  {selectedGpu.xid_errors || 0}
                </div>
              </div>
              <div>
                <div className="text-slate-400">节点</div>
                <div className="text-white">{selectedGpu.node_name || '--'}</div>
              </div>
              <div>
                <div className="text-slate-400">机架</div>
                <div className="text-white">{selectedGpu.rack_location || '--'}</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
