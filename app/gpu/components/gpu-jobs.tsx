'use client';

import { useState, useEffect, useCallback } from 'react';

interface Job {
  id: string;
  username: string;
  name: string;
  type: string;
  status: string;
  gpu_count: number;
  gpu_ids: string[];
  priority: number;
  progress: number;
  cost: number;
  created_at: number;
  started_at: number | null;
}

const statusConfig: Record<string, { label: string; color: string; icon: string }> = {
  queued: { label: '排队中', color: 'bg-slate-800 text-slate-300 border-slate-700', icon: '⏳' },
  running: { label: '运行中', color: 'bg-cyan-900/50 text-cyan-300 border-cyan-800', icon: '⚡' },
  paused: { label: '已暂停', color: 'bg-amber-900/50 text-amber-300 border-amber-800', icon: '⏸️' },
  completed: { label: '已完成', color: 'bg-emerald-900/50 text-emerald-300 border-emerald-800', icon: '✅' },
  failed: { label: '失败', color: 'bg-red-900/50 text-red-300 border-red-800', icon: '❌' },
  cancelled: { label: '已取消', color: 'bg-slate-800 text-slate-400 border-slate-700', icon: '🚫' },
};

const typeConfig: Record<string, string> = {
  training: '🎯 训练',
  inference: '🔮 推理',
  data_processing: '📊 数据处理',
  development: '💻 开发',
  benchmark: '📏 基准测试',
};

export default function GpuJobs() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState({
    user_id: 'user-mlteam',
    name: '',
    type: 'training',
    gpu_count: 1,
    priority: 0,
    container_image: '',
    command: '',
    requested_duration_hours: 24,
  });

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/jobs');
      const json = await res.json();
      if (json.success) {
        const cols = json.data.columns || [];
        setJobs((json.data || []).map((d: any[]) => ({
          id: d[0],
          username: d[13] || d[1],
          name: d[2],
          type: d[3],
          status: d[4],
          gpu_count: d[6],
          gpu_ids: JSON.parse(d[7] || '[]'),
          priority: d[5],
          progress: d[16] || 0,
          cost: d[19] || 0,
          created_at: d[20],
          started_at: d[13],
        })));
      }
    } catch (e) {
      console.error('Failed to fetch jobs:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
    const interval = setInterval(fetchJobs, 10000);
    return () => clearInterval(interval);
  }, [fetchJobs]);

  const handleCreate = async () => {
    if (!form.name) return;
    try {
      await fetch('/api/gpu/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setShowCreate(false);
      setForm(f => ({ ...f, name: '' }));
      fetchJobs();
    } catch (e) {
      console.error('Failed to create job:', e);
    }
  };

  if (loading) {
    return <div className="text-center py-20 text-slate-400">加载中...</div>;
  }

  return (
    <div className="space-y-4">
      {/* 创建按钮 */}
      <div className="flex justify-between items-center">
        <span className="text-sm text-slate-400">共 {jobs.length} 个作业</span>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm rounded-lg transition-colors"
        >
          {showCreate ? '取消' : '+ 创建作业'}
        </button>
      </div>

      {/* 创建表单 */}
      {showCreate && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div>
              <label className="text-xs text-slate-400 block mb-1">作业名称</label>
              <input
                type="text"
                value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm text-white"
                placeholder="如：LLaMA Fine-tuning"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">类型</label>
              <select
                value={form.type}
                onChange={e => setForm(f => ({ ...f, type: e.target.value }))}
                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm text-white"
              >
                <option value="training">训练</option>
                <option value="inference">推理</option>
                <option value="data_processing">数据处理</option>
                <option value="development">开发</option>
                <option value="benchmark">基准测试</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">GPU数量</label>
              <input
                type="number"
                min={1}
                max={8}
                value={form.gpu_count}
                onChange={e => setForm(f => ({ ...f, gpu_count: parseInt(e.target.value) || 1 }))}
                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm text-white"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 block mb-1">用户</label>
              <select
                value={form.user_id}
                onChange={e => setForm(f => ({ ...f, user_id: e.target.value }))}
                className="w-full bg-slate-800 border border-slate-700 rounded px-3 py-2 text-sm text-white"
              >
                <option value="user-admin">admin</option>
                <option value="user-mlteam">ml-team</option>
                <option value="user-research">researcher</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end">
            <button
              onClick={handleCreate}
              disabled={!form.name}
              className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-600 text-white text-sm rounded-lg transition-colors"
            >
              提交作业
            </button>
          </div>
        </div>
      )}

      {/* 作业列表 */}
      <div className="space-y-2">
        {jobs.map((job) => {
          const status = statusConfig[job.status] || statusConfig.queued;
          return (
            <div
              key={job.id}
              className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xl">{status.icon}</span>
                  <div>
                    <div className="font-medium text-white">{job.name}</div>
                    <div className="text-xs text-slate-400 flex items-center gap-2">
                      <span>{typeConfig[job.type] || job.type}</span>
                      <span>·</span>
                      <span>{job.gpu_count} GPU</span>
                      <span>·</span>
                      <span>{job.username}</span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  {job.status === 'running' && (
                    <div className="w-24">
                      <div className="text-xs text-slate-400 mb-1">{job.progress}%</div>
                      <div className="bg-slate-800 rounded-full h-1.5 overflow-hidden">
                        <div
                          className="bg-cyan-500 h-full rounded-full"
                          style={{ width: `${job.progress}%` }}
                        />
                      </div>
                    </div>
                  )}
                  {job.cost > 0 && (
                    <span className="text-xs text-slate-400">¥{job.cost.toFixed(2)}</span>
                  )}
                  <span className={`px-2 py-1 text-xs rounded-lg border ${status.color}`}>
                    {status.label}
                  </span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {jobs.length === 0 && (
        <div className="text-center py-10 text-slate-500">
          暂无作业数据
        </div>
      )}
    </div>
  );
}
