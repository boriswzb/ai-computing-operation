'use client';

import { useState, useEffect, useCallback } from 'react';

interface ModelScore {
  id: string;
  model_name: string;
  overall_score: number;
  latency_score: number;
  cost_score: number;
  quality_score: number;
  throughput_score: number;
}

interface BenchmarkTask {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'failed';
  progress: number;
  created_at: string;
  models: string[];
  metrics: string[];
  results?: BenchmarkResult[];
}

interface BenchmarkResult {
  model_name: string;
  scores: {
    latency: number;
    cost: number;
    quality: number;
    throughput: number;
    overall: number;
  };
}

const METRIC_OPTIONS = [
  { id: 'latency', label: '延迟 (Latency)', unit: 'ms' },
  { id: 'cost', label: '成本 (Cost)', unit: '$/1M tokens' },
  { id: 'quality', label: '质量 (Quality)', unit: 'score' },
  { id: 'throughput', label: '吞吐 (Throughput)', unit: 'tokens/s' },
];

const STATUS_CONFIG: Record<string, { label: string; color: string }> = {
  pending: { label: '等待中', color: 'bg-amber-900/50 text-amber-300 border-amber-800' },
  running: { label: '运行中', color: 'bg-cyan-900/50 text-cyan-300 border-cyan-800' },
  completed: { label: '已完成', color: 'bg-emerald-900/50 text-emerald-300 border-emerald-800' },
  failed: { label: '失败', color: 'bg-red-900/50 text-red-300 border-red-800' },
};

export default function ModelBenchmark() {
  const [modelScores, setModelScores] = useState<ModelScore[]>([]);
  const [benchmarks, setBenchmarks] = useState<BenchmarkTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBenchmark, setSelectedBenchmark] = useState<BenchmarkTask | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [message, setMessage] = useState('');
  const [activeView, setActiveView] = useState<'leaderboard' | 'tasks' | 'detail'>('leaderboard');

  const [createForm, setCreateForm] = useState({
    name: '',
    modelIds: [] as string[],
    metrics: ['latency', 'cost', 'quality', 'throughput'],
  });

  const fetchData = useCallback(async () => {
    try {
      const [benchRes, scoresRes] = await Promise.all([
        fetch('/api/v1/benchmarks'),
        fetch('/api/v1/models/scores'),
      ]);
      const benchJson = await benchRes.json();
      const scoresJson = await scoresRes.json();

      if (benchJson.data) {
        setBenchmarks(benchJson.data);
      }
      if (scoresJson.data) {
        setModelScores(scoresJson.data);
      }
    } catch (e) {
      console.error('Failed to fetch benchmark data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handleCreateBenchmark = async () => {
    if (!createForm.name || createForm.modelIds.length === 0) {
      showMsg('请填写名称并选择至少一个模型');
      return;
    }
    try {
      const res = await fetch('/api/v1/benchmarks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: createForm.name,
          model_ids: createForm.modelIds,
          metrics: createForm.metrics,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('Benchmark任务已创建');
        setShowCreateModal(false);
        setCreateForm({ name: '', modelIds: [], metrics: ['latency', 'cost', 'quality', 'throughput'] });
        fetchData();
        setActiveView('tasks');
      } else {
        showMsg('创建失败: ' + (json.error || '未知错误'));
      }
    } catch {
      showMsg('创建失败');
    }
  };

  const handleViewDetail = async (benchmark: BenchmarkTask) => {
    try {
      const res = await fetch(`/api/v1/benchmarks/${benchmark.id}`);
      const json = await res.json();
      if (json.data) {
        setSelectedBenchmark(json.data);
      } else {
        setSelectedBenchmark(benchmark);
      }
      setActiveView('detail');
    } catch {
      setSelectedBenchmark(benchmark);
      setActiveView('detail');
    }
  };

  const toggleModel = (modelId: string) => {
    setCreateForm(prev => ({
      ...prev,
      modelIds: prev.modelIds.includes(modelId)
        ? prev.modelIds.filter(id => id !== modelId)
        : [...prev.modelIds, modelId],
    }));
  };

  const toggleMetric = (metricId: string) => {
    setCreateForm(prev => ({
      ...prev,
      metrics: prev.metrics.includes(metricId)
        ? prev.metrics.filter(m => m !== metricId)
        : [...prev.metrics, metricId],
    }));
  };

  const getBestModel = (): ModelScore | null => {
    if (modelScores.length === 0) return null;
    return [...modelScores].sort((a, b) => b.overall_score - a.overall_score)[0];
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const bestModel = getBestModel();

  return (
    <div className="space-y-6">
      {/* Message Toast */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* View Tabs */}
      <div className="flex items-center gap-2">
        {[
          { id: 'leaderboard', label: '🏆 评分排行榜' },
          { id: 'tasks', label: '📋 Benchmark任务' },
          { id: 'detail', label: '📊 详情对比', disabled: !selectedBenchmark },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => !t.disabled && setActiveView(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeView === t.id
                ? 'bg-cyan-600 text-white'
                : t.disabled
                  ? 'bg-slate-800/50 text-slate-600 cursor-not-allowed'
                  : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
        <div className="ml-auto">
          <button
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
          >
            + 创建Benchmark
          </button>
        </div>
      </div>

      {/* Best Model Recommendation Card */}
      {bestModel && activeView === 'leaderboard' && (
        <div className="bg-gradient-to-r from-cyan-900/30 to-purple-900/30 border border-cyan-800/50 rounded-xl p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <div className="text-3xl">👑</div>
              <div>
                <div className="text-xs text-cyan-400 font-medium mb-1">最佳模型推荐</div>
                <div className="text-lg font-bold text-white">{bestModel.model_name}</div>
                <div className="text-xs text-slate-400 mt-1">
                  综合评分 <span className="text-cyan-300 font-semibold">{bestModel.overall_score.toFixed(1)}</span> · 
                  延迟 <span className="text-emerald-300">{bestModel.latency_score.toFixed(1)}</span> · 
                  吞吐 <span className="text-purple-300">{bestModel.throughput_score.toFixed(1)}</span>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-6">
              {[
                { label: '质量', value: bestModel.quality_score, color: 'text-amber-300' },
                { label: '成本', value: bestModel.cost_score, color: 'text-emerald-300' },
                { label: '延迟', value: bestModel.latency_score, color: 'text-cyan-300' },
                { label: '吞吐', value: bestModel.throughput_score, color: 'text-purple-300' },
              ].map(item => (
                <div key={item.label} className="text-center">
                  <div className={`text-xl font-bold ${item.color}`}>{item.value.toFixed(0)}</div>
                  <div className="text-xs text-slate-500">{item.label}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Leaderboard Table */}
      {activeView === 'leaderboard' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800">
            <h3 className="text-sm font-medium text-white">模型评分排行榜</h3>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b border-slate-800">
                  <th className="px-5 py-3 text-left text-xs font-medium text-slate-500 uppercase">排名</th>
                  <th className="px-5 py-3 text-left text-xs font-medium text-slate-500 uppercase">模型名</th>
                  <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">综合分</th>
                  <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">延迟分</th>
                  <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">成本分</th>
                  <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">质量分</th>
                  <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">吞吐分</th>
                </tr>
              </thead>
              <tbody>
                {[...modelScores]
                  .sort((a, b) => b.overall_score - a.overall_score)
                  .map((model, idx) => (
                    <tr key={model.id} className="border-b border-slate-800/50 hover:bg-slate-800/30 transition-colors">
                      <td className="px-5 py-3">
                        <span className={`text-sm font-bold ${
                          idx === 0 ? 'text-amber-400' : idx === 1 ? 'text-slate-300' : idx === 2 ? 'text-orange-400' : 'text-slate-500'
                        }`}>
                          {idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className="text-sm font-medium text-white">{model.model_name}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="text-sm font-bold text-cyan-300">{model.overall_score.toFixed(1)}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="text-sm text-emerald-300">{model.latency_score.toFixed(1)}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="text-sm text-purple-300">{model.cost_score.toFixed(1)}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="text-sm text-amber-300">{model.quality_score.toFixed(1)}</span>
                      </td>
                      <td className="px-5 py-3 text-center">
                        <span className="text-sm text-cyan-300">{model.throughput_score.toFixed(1)}</span>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {modelScores.length === 0 && (
            <div className="text-center py-10 text-slate-500 text-sm">暂无模型评分数据</div>
          )}
        </div>
      )}

      {/* Benchmark Task List */}
      {activeView === 'tasks' && (
        <div className="space-y-4">
          <div className="grid gap-3">
            {benchmarks.map(b => {
              const statusCfg = STATUS_CONFIG[b.status] || STATUS_CONFIG.pending;
              return (
                <div
                  key={b.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors cursor-pointer"
                  onClick={() => handleViewDetail(b)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">⚡</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white">{b.name}</span>
                          <span className={`text-xs px-1.5 py-0.5 rounded border ${statusCfg.color}`}>
                            {statusCfg.label}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          模型: {b.models.join(', ')} · 指标: {b.metrics.join(', ')}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-xs text-slate-500">{new Date(b.created_at).toLocaleString('zh-CN')}</div>
                      </div>
                      <button
                        onClick={(e) => { e.stopPropagation(); handleViewDetail(b); }}
                        className="px-3 py-1 text-xs bg-cyan-600/20 text-cyan-300 border border-cyan-800 rounded hover:bg-cyan-600/40"
                      >
                        查看详情
                      </button>
                    </div>
                  </div>
                  {/* Progress Bar */}
                  <div className="mt-3 flex items-center gap-3">
                    <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${
                          b.status === 'completed' ? 'bg-emerald-500' :
                          b.status === 'failed' ? 'bg-red-500' :
                          b.status === 'running' ? 'bg-cyan-500' : 'bg-amber-500'
                        }`}
                        style={{ width: `${b.progress}%` }}
                      />
                    </div>
                    <span className="text-xs text-slate-400 w-10 text-right">{b.progress}%</span>
                  </div>
                </div>
              );
            })}
          </div>
          {benchmarks.length === 0 && (
            <div className="text-center py-16 text-slate-500">
              <div className="text-4xl mb-3">📋</div>
              <div className="text-sm">暂无Benchmark任务</div>
              <button
                onClick={() => setShowCreateModal(true)}
                className="mt-3 px-4 py-2 text-xs bg-cyan-600 text-white rounded-lg"
              >
                创建第一个Benchmark
              </button>
            </div>
          )}
        </div>
      )}

      {/* Benchmark Detail with Radar Chart */}
      {activeView === 'detail' && selectedBenchmark && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-white">{selectedBenchmark.name}</h3>
              <p className="text-xs text-slate-400 mt-1">
                创建于 {new Date(selectedBenchmark.created_at).toLocaleString('zh-CN')} · 
                状态: <span className={STATUS_CONFIG[selectedBenchmark.status]?.color ? `px-1.5 py-0.5 rounded border text-xs ${STATUS_CONFIG[selectedBenchmark.status].color}` : ''}>
                  {STATUS_CONFIG[selectedBenchmark.status]?.label}
                </span>
              </p>
            </div>
            <button
              onClick={() => setActiveView('tasks')}
              className="px-3 py-1.5 text-xs bg-slate-800 text-slate-400 hover:text-white border border-slate-700 rounded-lg"
            >
              ← 返回列表
            </button>
          </div>

          {/* Radar Chart */}
          {selectedBenchmark.results && selectedBenchmark.results.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h4 className="text-sm font-medium text-white mb-4">📊 模型对比雷达图</h4>
              <div className="flex justify-center">
                <RadarChart results={selectedBenchmark.results} />
              </div>
              {/* Legend */}
              <div className="flex justify-center gap-4 mt-4 flex-wrap">
                {selectedBenchmark.results.map((r, i) => {
                  const colors = ['#06b6d4', '#a78bfa', '#f59e0b', '#10b981', '#ef4444', '#ec4899'];
                  return (
                    <div key={i} className="flex items-center gap-1.5">
                      <div className="w-3 h-3 rounded-sm" style={{ backgroundColor: colors[i % colors.length] }} />
                      <span className="text-xs text-slate-400">{r.model_name}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Results Table */}
          {selectedBenchmark.results && selectedBenchmark.results.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800">
                <h4 className="text-sm font-medium text-white">详细评分对比</h4>
              </div>
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-800">
                    <th className="px-5 py-3 text-left text-xs font-medium text-slate-500 uppercase">模型</th>
                    <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">综合分</th>
                    <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">延迟</th>
                    <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">成本</th>
                    <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">质量</th>
                    <th className="px-5 py-3 text-center text-xs font-medium text-slate-500 uppercase">吞吐</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedBenchmark.results.map((r, idx) => (
                    <tr key={idx} className="border-b border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-5 py-3 text-sm font-medium text-white">{r.model_name}</td>
                      <td className="px-5 py-3 text-center text-sm font-bold text-cyan-300">{r.scores.overall.toFixed(1)}</td>
                      <td className="px-5 py-3 text-center text-sm text-emerald-300">{r.scores.latency.toFixed(1)}</td>
                      <td className="px-5 py-3 text-center text-sm text-purple-300">{r.scores.cost.toFixed(1)}</td>
                      <td className="px-5 py-3 text-center text-sm text-amber-300">{r.scores.quality.toFixed(1)}</td>
                      <td className="px-5 py-3 text-center text-sm text-cyan-300">{r.scores.throughput.toFixed(1)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Create Benchmark Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowCreateModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4 max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">创建Benchmark任务</h3>
            <div className="space-y-4">
              {/* Name */}
              <div>
                <label className="text-xs text-slate-400">任务名称</label>
                <input
                  value={createForm.name}
                  onChange={e => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="例如: LLM推理性能对比v2"
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                />
              </div>

              {/* Model Multi-Select */}
              <div>
                <label className="text-xs text-slate-400">选择模型 (多选)</label>
                <div className="mt-2 space-y-2 max-h-40 overflow-y-auto">
                  {modelScores.map(m => (
                    <label
                      key={m.id}
                      className={`flex items-center gap-3 p-2 rounded-lg border cursor-pointer transition-colors ${
                        createForm.modelIds.includes(m.id)
                          ? 'bg-cyan-900/30 border-cyan-700'
                          : 'bg-slate-800/50 border-slate-700 hover:border-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={createForm.modelIds.includes(m.id)}
                        onChange={() => toggleModel(m.id)}
                        className="w-4 h-4 rounded border-slate-600 text-cyan-600 focus:ring-cyan-500"
                      />
                      <span className="text-sm text-white">{m.model_name}</span>
                      <span className="ml-auto text-xs text-slate-500">综合 {m.overall_score.toFixed(0)}</span>
                    </label>
                  ))}
                  {modelScores.length === 0 && (
                    <div className="text-xs text-slate-500 text-center py-3">暂无可用模型</div>
                  )}
                </div>
              </div>

              {/* Metrics Checkbox */}
              <div>
                <label className="text-xs text-slate-400">评估指标 (多选)</label>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {METRIC_OPTIONS.map(m => (
                    <label
                      key={m.id}
                      className={`flex items-center gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                        createForm.metrics.includes(m.id)
                          ? 'bg-cyan-900/30 border-cyan-700'
                          : 'bg-slate-800/50 border-slate-700 hover:border-slate-600'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={createForm.metrics.includes(m.id)}
                        onChange={() => toggleMetric(m.id)}
                        className="w-4 h-4 rounded border-slate-600 text-cyan-600 focus:ring-cyan-500"
                      />
                      <div>
                        <span className="text-xs text-white">{m.label}</span>
                        <span className="text-xs text-slate-500 ml-1">({m.unit})</span>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              {/* Actions */}
              <div className="flex gap-3 mt-4">
                <button
                  onClick={handleCreateBenchmark}
                  className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
                >
                  创建任务
                </button>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* SVG Radar Chart Component */
function RadarChart({ results }: { results: BenchmarkResult[] }) {
  const size = 320;
  const center = size / 2;
  const radius = 120;
  const axes = ['latency', 'cost', 'quality', 'throughput'];
  const axisLabels: Record<string, string> = {
    latency: '延迟',
    cost: '成本',
    quality: '质量',
    throughput: '吞吐',
  };
  const numAxes = axes.length;
  const angleStep = (2 * Math.PI) / numAxes;

  const getPoint = (axisIdx: number, value: number) => {
    const angle = angleStep * axisIdx - Math.PI / 2;
    const r = (value / 100) * radius;
    return {
      x: center + r * Math.cos(angle),
      y: center + r * Math.sin(angle),
    };
  };

  const colors = ['#06b6d4', '#a78bfa', '#f59e0b', '#10b981', '#ef4444', '#ec4899'];

  // Grid levels
  const gridLevels = [20, 40, 60, 80, 100];

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
      {/* Background grid */}
      {gridLevels.map(level => {
        const points = axes.map((_, i) => {
          const p = getPoint(i, level);
          return `${p.x},${p.y}`;
        }).join(' ');
        return (
          <polygon
            key={level}
            points={points}
            fill="none"
            stroke="#334155"
            strokeWidth={0.5}
            opacity={0.6}
          />
        );
      })}

      {/* Axis lines */}
      {axes.map((_, i) => {
        const p = getPoint(i, 100);
        return (
          <line
            key={i}
            x1={center}
            y1={center}
            x2={p.x}
            y2={p.y}
            stroke="#475569"
            strokeWidth={0.5}
          />
        );
      })}

      {/* Axis labels */}
      {axes.map((axis, i) => {
        const p = getPoint(i, 118);
        return (
          <text
            key={axis}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="text-xs fill-slate-400"
            fontSize={12}
          >
            {axisLabels[axis]}
          </text>
        );
      })}

      {/* Data polygons */}
      {results.map((result, rIdx) => {
        const values = [
          result.scores.latency,
          result.scores.cost,
          result.scores.quality,
          result.scores.throughput,
        ];
        const points = values.map((v, i) => {
          const p = getPoint(i, Math.min(v, 100));
          return `${p.x},${p.y}`;
        }).join(' ');

        return (
          <g key={rIdx}>
            <polygon
              points={points}
              fill={colors[rIdx % colors.length]}
              fillOpacity={0.15}
              stroke={colors[rIdx % colors.length]}
              strokeWidth={2}
            />
            {/* Data points */}
            {values.map((v, i) => {
              const p = getPoint(i, Math.min(v, 100));
              return (
                <circle
                  key={i}
                  cx={p.x}
                  cy={p.y}
                  r={3}
                  fill={colors[rIdx % colors.length]}
                />
              );
            })}
          </g>
        );
      })}

      {/* Center dot */}
      <circle cx={center} cy={center} r={2} fill="#64748b" />
    </svg>
  );
}
