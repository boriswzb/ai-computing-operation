'use client';

import { useState, useEffect, useCallback } from 'react';

interface GpuStats {
  total: number;
  online: number;
  offline: number;
  maintenance: number;
  fault: number;
  reserved: number;
}

interface Alert {
  id: string;
  gpu_id: string;
  gpu_name: string;
  type: string;
  severity: string;
  message: string;
  value: number;
  threshold: number;
}

export default function GpuOverview() {
  const [stats, setStats] = useState<GpuStats | null>(null);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/resources');
      const json = await res.json();
      if (json.success) {
        const d = json.data;
        setStats({
          total: d.gpuStats[0] || 0,
          online: d.gpuStats[1] || 0,
          offline: d.gpuStats[2] || 0,
          maintenance: d.gpuStats[3] || 0,
          fault: d.gpuStats[4] || 0,
          reserved: d.gpuStats[5] || 0,
        });
        setAlerts((d.recentAlerts || []).map((a: any[]) => ({
          id: a[0],
          gpu_id: a[1],
          gpu_name: a[12],
          type: a[3],
          severity: a[4],
          message: a[5],
          value: a[6],
          threshold: a[7],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch resources:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await fetch('/api/gpu/resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'seed' }),
      });
      await fetchData();
    } catch (e) {
      console.error('Failed to seed:', e);
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">加载中...</div>;
  }

  if (!stats || stats.total === 0) {
    return (
      <div className="text-center py-20">
        <div className="text-6xl mb-4">🖥️</div>
        <h2 className="text-xl font-bold text-white mb-2">GPU资源管理系统</h2>
        <p className="text-slate-400 mb-6">暂无数据，点击下方按钮初始化示例数据</p>
        <button
          onClick={handleSeed}
          disabled={seeding}
          className="px-6 py-3 bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-600 text-white rounded-lg font-medium transition-colors"
        >
          {seeding ? '初始化中...' : '🚀 初始化示例数据'}
        </button>
      </div>
    );
  }

  const utilizationRate = stats.total > 0 ? ((stats.online / stats.total) * 100).toFixed(1) : '0';

  return (
    <div className="space-y-6">
      {/* 统计卡片 */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <StatCard label="GPU总数" value={stats.total} icon="🖥️" color="blue" />
        <StatCard label="在线" value={stats.online} icon="✅" color="green" />
        <StatCard label="离线" value={stats.offline} icon="⭕" color="slate" />
        <StatCard label="维护中" value={stats.maintenance} icon="🔧" color="amber" />
        <StatCard label="故障" value={stats.fault} icon="❌" color="red" />
        <StatCard label="已预留" value={stats.reserved} icon="🔒" color="purple" />
      </div>

      {/* 利用率 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-slate-400 mb-3">集群在线率</h3>
        <div className="flex items-center gap-4">
          <div className="flex-1 bg-slate-800 rounded-full h-4 overflow-hidden">
            <div
              className="bg-gradient-to-r from-cyan-500 to-blue-500 h-full rounded-full transition-all"
              style={{ width: `${utilizationRate}%` }}
            />
          </div>
          <span className="text-2xl font-bold text-white">{utilizationRate}%</span>
        </div>
      </div>

      {/* 告警 */}
      {alerts.length > 0 && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-slate-400 mb-3 flex items-center gap-2">
            ⚠️ 未解决告警
            <span className="text-xs bg-red-900/50 text-red-300 px-2 py-0.5 rounded-full">{alerts.length}</span>
          </h3>
          <div className="space-y-2">
            {alerts.map((alert) => (
              <div
                key={alert.id}
                className={`flex items-center gap-3 p-3 rounded-lg border ${
                  alert.severity === 'critical'
                    ? 'bg-red-900/20 border-red-800'
                    : 'bg-amber-900/20 border-amber-800'
                }`}
              >
                <span className="text-lg">
                  {alert.severity === 'critical' ? '🔴' : '🟡'}
                </span>
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{alert.message}</div>
                  <div className="text-xs text-slate-400">
                    {alert.gpu_name || alert.gpu_id} · 当前值 {alert.value} · 阈值 {alert.threshold}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 初始化按钮 */}
      <div className="text-center">
        <button
          onClick={handleSeed}
          disabled={seeding}
          className="text-xs px-4 py-2 text-slate-500 hover:text-slate-300 border border-slate-700 hover:border-slate-600 rounded-lg transition-colors"
        >
          {seeding ? '处理中...' : '🔄 重置示例数据'}
        </button>
      </div>
    </div>
  );
}

function StatCard({ label, value, icon, color }: { label: string; value: number; icon: string; color: string }) {
  const colorMap: Record<string, string> = {
    blue: 'from-blue-900/40 to-blue-950/40 border-blue-800',
    green: 'from-emerald-900/40 to-emerald-950/40 border-emerald-800',
    slate: 'from-slate-800/40 to-slate-900/40 border-slate-700',
    amber: 'from-amber-900/40 to-amber-950/40 border-amber-800',
    red: 'from-red-900/40 to-red-950/40 border-red-800',
    purple: 'from-purple-900/40 to-purple-950/40 border-purple-800',
  };

  return (
    <div className={`bg-gradient-to-br ${colorMap[color]} border rounded-xl p-4`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400">{label}</span>
        <span className="text-lg">{icon}</span>
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
    </div>
  );
}
