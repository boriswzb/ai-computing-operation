'use client';

import { useState, useEffect, useCallback } from 'react';

interface MetricData {
  gpu_id: string;
  timestamp: number;
  utilization: number;
  memory_used_gb: number;
  memory_total_gb: number;
  temperature: number;
  power_watt: number;
}

export default function GpuMonitoring() {
  const [metrics, setMetrics] = useState<MetricData[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedGpu, setSelectedGpu] = useState<string>('');
  const [gpuList, setGpuList] = useState<{ id: string; name: string }[]>([]);

  const fetchGpus = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/devices?status=online');
      const json = await res.json();
      if (json.success) {
        setGpuList((json.data || []).map((d: any[]) => ({ id: d[0], name: d[1] })));
        if (!selectedGpu && json.data?.length > 0) {
          setSelectedGpu(json.data[0][0]);
        }
      }
    } catch (e) {
      console.error('Failed to fetch GPUs:', e);
    }
  }, [selectedGpu]);

  const fetchMetrics = useCallback(async () => {
    if (!selectedGpu) return;
    try {
      const res = await fetch(`/api/gpu/metrics?gpuId=${selectedGpu}&hours=1`);
      const json = await res.json();
      if (json.success) {
        setMetrics((json.data || []).map((d: any[]) => ({
          gpu_id: d[1],
          timestamp: d[2],
          utilization: d[3],
          memory_used_gb: d[4],
          memory_total_gb: d[5],
          temperature: d[6],
          power_watt: d[7],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch metrics:', e);
    } finally {
      setLoading(false);
    }
  }, [selectedGpu]);

  useEffect(() => {
    fetchGpus();
  }, [fetchGpus]);

  useEffect(() => {
    fetchMetrics();
    const interval = setInterval(fetchMetrics, 30000);
    return () => clearInterval(interval);
  }, [fetchMetrics]);

  const handleSimulate = async () => {
    try {
      await fetch('/api/gpu/metrics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'simulate' }),
      });
      fetchMetrics();
    } catch (e) {
      console.error('Failed to simulate metrics:', e);
    }
  };

  const latestMetric = metrics[metrics.length - 1];

  if (loading) {
    return <div className="text-center py-20 text-slate-400">加载中...</div>;
  }

  return (
    <div className="space-y-4">
      {/* 控制栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-400">选择GPU：</span>
          <select
            value={selectedGpu}
            onChange={e => setSelectedGpu(e.target.value)}
            className="bg-slate-800 border border-slate-700 rounded px-3 py-1.5 text-sm text-white"
          >
            {gpuList.map(g => (
              <option key={g.id} value={g.id}>{g.name}</option>
            ))}
          </select>
        </div>
        <button
          onClick={handleSimulate}
          className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg text-slate-300 transition-colors"
        >
          🔄 生成模拟数据
        </button>
      </div>

      {/* 实时指标 */}
      {latestMetric ? (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <MetricCard
            label="GPU利用率"
            value={`${latestMetric.utilization?.toFixed(1) || 0}%`}
            icon="⚡"
            color="cyan"
          />
          <MetricCard
            label="显存使用"
            value={`${latestMetric.memory_used_gb?.toFixed(1) || 0} / ${latestMetric.memory_total_gb || 0} GB`}
            icon="💾"
            color="blue"
          />
          <MetricCard
            label="温度"
            value={`${latestMetric.temperature?.toFixed(1) || 0}°C`}
            icon="🌡️"
            color={latestMetric.temperature > 80 ? 'red' : 'green'}
          />
          <MetricCard
            label="功耗"
            value={`${latestMetric.power_watt?.toFixed(0) || 0}W`}
            icon="⚡"
            color="amber"
          />
        </div>
      ) : (
        <div className="text-center py-10 text-slate-500">
          暂无监控数据，点击"生成模拟数据"按钮
        </div>
      )}

      {/* 历史数据表格 */}
      {metrics.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-800">
            <span className="text-sm font-medium text-white">历史数据（最近 {metrics.length} 条）</span>
          </div>
          <div className="overflow-x-auto max-h-64 overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-800/50 sticky top-0">
                <tr>
                  <th className="px-4 py-2 text-left text-slate-400">时间</th>
                  <th className="px-4 py-2 text-left text-slate-400">利用率</th>
                  <th className="px-4 py-2 text-left text-slate-400">显存</th>
                  <th className="px-4 py-2 text-left text-slate-400">温度</th>
                  <th className="px-4 py-2 text-left text-slate-400">功耗</th>
                </tr>
              </thead>
              <tbody>
                {metrics.slice().reverse().map((m, i) => (
                  <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                    <td className="px-4 py-2 text-slate-300">
                      {new Date(m.timestamp * 1000).toLocaleTimeString('zh-CN')}
                    </td>
                    <td className="px-4 py-2 text-cyan-300">{m.utilization?.toFixed(1)}%</td>
                    <td className="px-4 py-2 text-blue-300">{m.memory_used_gb?.toFixed(1)} GB</td>
                    <td className={`px-4 py-2 ${m.temperature > 80 ? 'text-red-300' : 'text-emerald-300'}`}>
                      {m.temperature?.toFixed(1)}°C
                    </td>
                    <td className="px-4 py-2 text-amber-300">{m.power_watt?.toFixed(0)}W</td>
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

function MetricCard({ label, value, icon, color }: { label: string; value: string; icon: string; color: string }) {
  const colorMap: Record<string, string> = {
    cyan: 'from-cyan-900/40 to-cyan-950/40 border-cyan-800',
    blue: 'from-blue-900/40 to-blue-950/40 border-blue-800',
    green: 'from-emerald-900/40 to-emerald-950/40 border-emerald-800',
    red: 'from-red-900/40 to-red-950/40 border-red-800',
    amber: 'from-amber-900/40 to-amber-950/40 border-amber-800',
  };

  return (
    <div className={`bg-gradient-to-br ${colorMap[color]} border rounded-xl p-4`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400">{label}</span>
        <span className="text-lg">{icon}</span>
      </div>
      <div className="text-lg font-bold text-white">{value}</div>
    </div>
  );
}
