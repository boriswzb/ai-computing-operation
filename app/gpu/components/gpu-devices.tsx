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

const statusConfig: Record<string, { label: string; color: string; icon: string }> = {
  online: { label: '在线', color: 'bg-emerald-900/50 text-emerald-300 border-emerald-800', icon: '✅' },
  offline: { label: '离线', color: 'bg-slate-800 text-slate-400 border-slate-700', icon: '⭕' },
  maintenance: { label: '维护', color: 'bg-amber-900/50 text-amber-300 border-amber-800', icon: '🔧' },
  fault: { label: '故障', color: 'bg-red-900/50 text-red-300 border-red-800', icon: '❌' },
  reserved: { label: '预留', color: 'bg-purple-900/50 text-purple-300 border-purple-800', icon: '🔒' },
};

export default function GpuDevices() {
  const [devices, setDevices] = useState<GpuDevice[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>('all');

  const fetchDevices = useCallback(async () => {
    try {
      const res = await fetch(`/api/gpu/devices${filter !== 'all' ? `?status=${filter}` : ''}`);
      const json = await res.json();
      if (json.success) {
        setDevices((json.data || []).map((d: any[]) => ({
          id: d[0],
          name: d[1],
          model: d[2],
          manufacturer: d[3],
          memory_gb: d[4],
          power_watt: d[6],
          node_id: d[8],
          node_name: d[13],
          status: d[9],
          rack_location: d[10],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch devices:', e);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    fetchDevices();
  }, [fetchDevices]);

  if (loading) {
    return <div className="text-center py-20 text-slate-400">加载中...</div>;
  }

  return (
    <div className="space-y-4">
      {/* 筛选 */}
      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-400">状态筛选：</span>
        {['all', 'online', 'offline', 'maintenance', 'fault', 'reserved'].map((s) => (
          <button
            key={s}
            onClick={() => setFilter(s)}
            className={`px-3 py-1 text-xs rounded-lg border transition-colors ${
              filter === s
                ? 'bg-cyan-900/50 border-cyan-700 text-cyan-300'
                : 'border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {s === 'all' ? '全部' : statusConfig[s]?.label || s}
          </button>
        ))}
      </div>

      {/* 设备列表 */}
      <div className="grid gap-3">
        {devices.map((device) => {
          const status = statusConfig[device.status] || statusConfig.offline;
          return (
            <div
              key={device.id}
              className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="text-2xl">🖥️</div>
                  <div>
                    <div className="font-medium text-white">{device.name}</div>
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span>{device.manufacturer} {device.model}</span>
                      <span>·</span>
                      <span>{device.memory_gb}GB</span>
                      <span>·</span>
                      <span>{device.power_watt}W</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <div className="text-right">
                    <div className="text-xs text-slate-400">{device.node_name || device.node_id}</div>
                    <div className="text-xs text-slate-500">{device.rack_location}</div>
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

      {devices.length === 0 && (
        <div className="text-center py-10 text-slate-500">
          暂无GPU设备数据，请先在"资源总览"页面初始化示例数据
        </div>
      )}
    </div>
  );
}
