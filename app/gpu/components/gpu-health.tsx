'use client';

import { useState, useEffect, useCallback } from 'react';

interface GpuHealth {
  id: string;
  name: string;
  model: string;
  status: string;
  memory_gb: number;
  rated_power: number;
  node_name: string;
  rack_location: string;
  utilization: number | null;
  temperature: number | null;
  actual_power: number | null;
  ecc_errors: number;
  xid_errors: number;
  avg_utilization: number;
  max_temperature: number;
  total_ecc_errors: number;
  total_xid_errors: number;
  score: number;
  grade: string;
  risks: string[];
}

function getGradeColor(grade: string): string {
  switch (grade) {
    case 'healthy': return 'text-emerald-400';
    case 'warning': return 'text-amber-400';
    case 'critical': return 'text-red-400';
    default: return 'text-slate-400';
  }
}

function getGradeBg(grade: string): string {
  switch (grade) {
    case 'healthy': return 'bg-emerald-900/30 border-emerald-800';
    case 'warning': return 'bg-amber-900/30 border-amber-800';
    case 'critical': return 'bg-red-900/30 border-red-800';
    default: return 'bg-slate-800 border-slate-700';
  }
}

function getGradeLabel(grade: string): string {
  switch (grade) {
    case 'healthy': return '健康';
    case 'warning': return '警告';
    case 'critical': return '严重';
    default: return '未知';
  }
}

function getScoreColor(score: number): string {
  if (score >= 80) return 'text-emerald-400';
  if (score >= 60) return 'text-amber-400';
  return 'text-red-400';
}

export default function GpuHealthPanel() {
  const [gpus, setGpus] = useState<GpuHealth[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<'score' | 'temp' | 'ecc' | 'util'>('score');
  const [filterGrade, setFilterGrade] = useState<'all' | 'healthy' | 'warning' | 'critical'>('all');

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/health');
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
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  // 统计
  const healthy = gpus.filter(g => g.grade === 'healthy').length;
  const warning = gpus.filter(g => g.grade === 'warning').length;
  const critical = gpus.filter(g => g.grade === 'critical').length;
  const avgScore = gpus.reduce((a, b) => a + b.score, 0) / (gpus.length || 1);

  // 过滤和排序
  let filtered = gpus.filter(g => filterGrade === 'all' || g.grade === filterGrade);
  filtered.sort((a, b) => {
    if (sortBy === 'score') return a.score - b.score;
    if (sortBy === 'temp') return (b.max_temperature || 0) - (a.max_temperature || 0);
    if (sortBy === 'ecc') return (b.total_ecc_errors || 0) - (a.total_ecc_errors || 0);
    if (sortBy === 'util') return (a.avg_utilization || 0) - (b.avg_utilization || 0);
    return 0;
  });

  return (
    <div className="space-y-6">
      {/* KPI */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">平均健康分</div>
          <div className={`text-2xl font-bold ${getScoreColor(avgScore)}`}>{avgScore.toFixed(0)}</div>
        </div>
        <div className="bg-slate-900 border border-emerald-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">健康</div>
          <div className="text-2xl font-bold text-emerald-400">{healthy}</div>
        </div>
        <div className="bg-slate-900 border border-amber-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">警告</div>
          <div className="text-2xl font-bold text-amber-400">{warning}</div>
        </div>
        <div className="bg-slate-900 border border-red-800 rounded-xl p-4">
          <div className="text-xs text-slate-400">严重</div>
          <div className="text-2xl font-bold text-red-400">{critical}</div>
        </div>
      </div>

      {/* 过滤和排序 */}
      <div className="flex items-center gap-4">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">状态:</span>
          {['all', 'critical', 'warning', 'healthy'].map(g => (
            <button
              key={g}
              onClick={() => setFilterGrade(g as any)}
              className={`px-2 py-1 text-xs rounded ${
                filterGrade === g ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {g === 'all' ? '全部' : getGradeLabel(g)}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-400">排序:</span>
          {[
            { id: 'score', label: '健康分' },
            { id: 'temp', label: '温度' },
            { id: 'ecc', label: 'ECC' },
            { id: 'util', label: '利用率' },
          ].map(s => (
            <button
              key={s.id}
              onClick={() => setSortBy(s.id as any)}
              className={`px-2 py-1 text-xs rounded ${
                sortBy === s.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* GPU 列表 */}
      <div className="space-y-3">
        {filtered.map(gpu => (
          <div key={gpu.id} className={`border rounded-xl p-4 ${getGradeBg(gpu.grade)}`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="text-2xl">
                  {gpu.grade === 'healthy' ? '✅' : gpu.grade === 'warning' ? '⚠️' : '🔴'}
                </div>
                <div>
                  <div className="text-sm font-medium text-white">{gpu.name}</div>
                  <div className="text-xs text-slate-400">{gpu.model} · {gpu.node_name} · {gpu.rack_location}</div>
                </div>
              </div>
              <div className="flex items-center gap-6">
                <div className="text-center">
                  <div className={`text-xl font-bold ${getScoreColor(gpu.score)}`}>{gpu.score}</div>
                  <div className="text-xs text-slate-400">健康分</div>
                </div>
                <div className="text-center">
                  <div className={`text-sm font-medium ${(gpu.max_temperature || 0) > 80 ? 'text-red-400' : 'text-white'}`}>
                    {gpu.max_temperature?.toFixed(0) || '--'}°
                  </div>
                  <div className="text-xs text-slate-400">峰值温度</div>
                </div>
                <div className="text-center">
                  <div className={`text-sm font-medium ${gpu.total_ecc_errors > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {gpu.total_ecc_errors}
                  </div>
                  <div className="text-xs text-slate-400">ECC错误</div>
                </div>
                <div className="text-center">
                  <div className={`text-sm font-medium ${gpu.total_xid_errors > 0 ? 'text-red-400' : 'text-emerald-400'}`}>
                    {gpu.total_xid_errors}
                  </div>
                  <div className="text-xs text-slate-400">XID错误</div>
                </div>
                <div className="text-center">
                  <div className="text-sm font-medium text-cyan-300">
                    {gpu.avg_utilization?.toFixed(0) || '--'}%
                  </div>
                  <div className="text-xs text-slate-400">日均利用</div>
                </div>
              </div>
            </div>
            {gpu.risks.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2">
                {gpu.risks.map((risk, i) => (
                  <span key={i} className="text-xs px-2 py-0.5 bg-red-900/50 text-red-300 rounded">
                    ⚠️ {risk}
                  </span>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
