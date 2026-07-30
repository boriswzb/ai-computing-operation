'use client';

import { useState, useEffect, useCallback, useRef } from 'react';

interface FinetuneTask {
  id: string;
  name: string;
  description: string;
  base_model: string;
  base_model_id: string;
  training_type: string;
  dataset_name: string;
  dataset_size: number;
  status: string;
  progress: number;
  epochs: number;
  current_epoch: number;
  learning_rate: number;
  batch_size: number;
  max_seq_length: number;
  lora_r: number;
  lora_alpha: number;
  lora_dropout: number;
  gpu_count: number;
  gpu_model: string;
  cost: number;
  gpu_hours: number;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  checkpoints: Checkpoint[];
  metrics: MetricPoint[];
  logs: LogEntry[];
}

interface Checkpoint {
  id: string;
  epoch: number;
  step: number;
  loss: number;
  created_at: string;
  size_mb: number;
}

interface MetricPoint {
  step: number;
  loss: number;
  learning_rate: number;
  epoch: number;
}

interface LogEntry {
  timestamp: string;
  level: string;
  message: string;
}

interface CostEstimate {
  estimated_cost: number;
  estimated_gpu_hours: number;
  estimated_duration_minutes: number;
  gpu_model: string;
  gpu_count: number;
}

interface ModelOption {
  id: string;
  name: string;
  provider: string;
  parameter_count: string;
  memory_requirement_gb: number;
}

const statusConfig: Record<string, { label: string; color: string; icon: string }> = {
  queued: { label: '排队中', color: 'bg-slate-800 text-slate-300 border-slate-700', icon: '⏳' },
  running: { label: '训练中', color: 'bg-cyan-900/50 text-cyan-300 border-cyan-800', icon: '⚡' },
  paused: { label: '已暂停', color: 'bg-amber-900/50 text-amber-300 border-amber-800', icon: '⏸️' },
  completed: { label: '已完成', color: 'bg-emerald-900/50 text-emerald-300 border-emerald-800', icon: '✅' },
  failed: { label: '失败', color: 'bg-red-900/50 text-red-300 border-red-800', icon: '❌' },
  cancelled: { label: '已取消', color: 'bg-slate-800 text-slate-400 border-slate-700', icon: '🚫' },
};

const trainingTypes = [
  { value: 'sft', label: 'SFT 监督微调', desc: '使用标注数据微调模型' },
  { value: 'instruction', label: 'Instruction Tuning', desc: '指令遵循能力训练' },
  { value: 'dpo', label: 'DPO 直接偏好优化', desc: '基于人类反馈对齐' },
];

export default function FinetuneService() {
  const [tasks, setTasks] = useState<FinetuneTask[]>([]);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [expandedTask, setExpandedTask] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null);
  const [estimating, setEstimating] = useState(false);
  const estimateTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [form, setForm] = useState({
    name: '',
    description: '',
    base_model_id: '',
    training_type: 'sft',
    dataset_name: '',
    dataset_size: 1000,
    epochs: 3,
    learning_rate: 2e-4,
    batch_size: 4,
    max_seq_length: 4096,
    lora_r: 16,
    lora_alpha: 32,
    lora_dropout: 0.05,
    gpu_count: 1,
    gpu_model: 'H100',
  });

  const fetchTasks = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/finetune');
      const json = await res.json();
      if (json.success) {
        const cols = json.columns || [];
        setTasks((json.data || []).map((d: any[]) => {
          const obj: any = {};
          cols.forEach((c: string, i: number) => { obj[c] = d[i]; });
          return {
            ...obj,
            checkpoints: JSON.parse(obj.checkpoints || '[]'),
            metrics: JSON.parse(obj.metrics || '[]'),
            logs: JSON.parse(obj.logs || '[]'),
          } as FinetuneTask;
        }));
      }
    } catch (e) {
      console.error('Failed to fetch finetune tasks:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchModels = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/models');
      const json = await res.json();
      if (json.success) {
        const cols = json.columns || [];
        setModels((json.data || []).map((d: any[]) => {
          const obj: any = {};
          cols.forEach((c: string, i: number) => { obj[c] = d[i]; });
          return obj as ModelOption;
        }));
      }
    } catch (e) {
      console.error('Failed to fetch models:', e);
    }
  }, []);

  useEffect(() => {
    fetchTasks();
    fetchModels();
    const interval = setInterval(fetchTasks, 30000);
    return () => clearInterval(interval);
  }, [fetchTasks, fetchModels]);

  // Real-time cost estimation with debounce
  const requestEstimate = useCallback((formData: typeof form) => {
    if (estimateTimeout.current) {
      clearTimeout(estimateTimeout.current);
    }
    if (!formData.base_model_id) {
      setCostEstimate(null);
      return;
    }
    estimateTimeout.current = setTimeout(async () => {
      setEstimating(true);
      try {
        const res = await fetch('/api/v1/finetune/estimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(formData),
        });
        const json = await res.json();
        if (json.success) {
          setCostEstimate(json.data);
        }
      } catch (e) {
        console.error('Failed to estimate cost:', e);
      } finally {
        setEstimating(false);
      }
    }, 500);
  }, []);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handleCreateTask = async () => {
    if (!form.name || !form.base_model_id) return;
    try {
      const res = await fetch('/api/v1/finetune', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('训练任务已创建');
        setShowCreateModal(false);
        setForm({
          name: '', description: '', base_model_id: '', training_type: 'sft',
          dataset_name: '', dataset_size: 1000, epochs: 3, learning_rate: 2e-4,
          batch_size: 4, max_seq_length: 4096, lora_r: 16, lora_alpha: 32,
          lora_dropout: 0.05, gpu_count: 1, gpu_model: 'H100',
        });
        setCostEstimate(null);
        fetchTasks();
      } else {
        showMsg('创建失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('创建失败');
    }
  };

  const handleTaskAction = async (taskId: string, action: string) => {
    try {
      const res = await fetch(`/api/v1/finetune/${taskId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(`任务已${action === 'start' ? '启动' : action === 'pause' ? '暂停' : action === 'cancel' ? '取消' : '部署'}`);
        fetchTasks();
      } else {
        showMsg('操作失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('操作失败');
    }
  };

  // Compute stats
  const runningTasks = tasks.filter(t => t.status === 'running').length;
  const completedTasks = tasks.filter(t => t.status === 'completed').length;
  const totalCost = tasks.reduce((sum, t) => sum + (t.cost || 0), 0);
  const totalGpuHours = tasks.reduce((sum, t) => sum + (t.gpu_hours || 0), 0);

  // SVG Loss Curve
  const LossCurve = ({ metrics }: { metrics: MetricPoint[] }) => {
    if (!metrics || metrics.length === 0) {
      return <div className="text-xs text-slate-500 text-center py-4">暂无训练指标数据</div>;
    }
    const width = 600;
    const height = 160;
    const padding = 40;
    const losses = metrics.map(m => m.loss);
    const minLoss = Math.min(...losses);
    const maxLoss = Math.max(...losses);
    const rangeLoss = maxLoss - minLoss || 1;
    const steps = metrics.map(m => m.step);
    const maxStep = Math.max(...steps);

    const points = metrics.map((m, i) => {
      const x = padding + (m.step / maxStep) * (width - 2 * padding);
      const y = height - padding - ((m.loss - minLoss) / rangeLoss) * (height - 2 * padding);
      return `${x},${y}`;
    }).join(' ');

    return (
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40">
        {/* Grid lines */}
        {[0, 0.25, 0.5, 0.75, 1].map(p => (
          <line key={p} x1={padding} y1={padding + p * (height - 2 * padding)} x2={width - padding} y2={padding + p * (height - 2 * padding)} stroke="#334155" strokeWidth="0.5" />
        ))}
        {/* Axes */}
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="#475569" strokeWidth="1" />
        <line x1={padding} y1={padding} x2={padding} y2={height - padding} stroke="#475569" strokeWidth="1" />
        {/* Loss curve */}
        <polyline fill="none" stroke="#06b6d4" strokeWidth="2" points={points} />
        {/* Data points */}
        {metrics.map((m, i) => {
          const x = padding + (m.step / maxStep) * (width - 2 * padding);
          const y = height - padding - ((m.loss - minLoss) / rangeLoss) * (height - 2 * padding);
          return <circle key={i} cx={x} cy={y} r="2" fill="#06b6d4" />;
        })}
        {/* Labels */}
        <text x={padding} y={height - 10} fill="#94a3b8" fontSize="10">Step 0</text>
        <text x={width - padding - 30} y={height - 10} fill="#94a3b8" fontSize="10">Step {maxStep}</text>
        <text x={5} y={padding + 4} fill="#94a3b8" fontSize="10">{maxLoss.toFixed(3)}</text>
        <text x={5} y={height - padding + 4} fill="#94a3b8" fontSize="10">{minLoss.toFixed(3)}</text>
        <text x={width / 2 - 20} y={height - 5} fill="#64748b" fontSize="9">Loss</text>
      </svg>
    );
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-6">
      {/* Message */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* Stats Bar */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">训练中任务</div>
          <div className="text-2xl font-bold text-cyan-300">{runningTasks}</div>
          <div className="text-xs text-slate-500 mt-1">活跃GPU计算</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">已完成</div>
          <div className="text-2xl font-bold text-emerald-300">{completedTasks}</div>
          <div className="text-xs text-slate-500 mt-1">成功训练</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">总成本</div>
          <div className="text-2xl font-bold text-amber-300">¥{totalCost.toFixed(2)}</div>
          <div className="text-xs text-slate-500 mt-1">累计费用</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
          <div className="text-xs text-slate-500 mb-1">GPU使用时长</div>
          <div className="text-2xl font-bold text-purple-300">{totalGpuHours.toFixed(1)}h</div>
          <div className="text-xs text-slate-500 mt-1">总计算时间</div>
        </div>
      </div>

      {/* Header Actions */}
      <div className="flex items-center justify-between">
        <span className="text-sm text-slate-400">共 {tasks.length} 个训练任务</span>
        <button
          onClick={() => setShowCreateModal(true)}
          className="px-4 py-2 bg-cyan-600 hover:bg-cyan-500 text-white text-sm rounded-lg transition-colors"
        >
          + 创建训练任务
        </button>
      </div>

      {/* Task List */}
      <div className="space-y-3">
        {tasks.map(task => {
          const status = statusConfig[task.status] || statusConfig.queued;
          const isExpanded = expandedTask === task.id;
          return (
            <div key={task.id} className="bg-slate-900 border border-slate-800 rounded-xl hover:border-slate-700 transition-colors">
              {/* Task Header */}
              <div className="p-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 cursor-pointer" onClick={() => setExpandedTask(isExpanded ? null : task.id)}>
                    <span className="text-xl">{status.icon}</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-white">{task.name}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded border ${status.color}`}>
                          {status.label}
                        </span>
                        <span className="text-xs px-1.5 py-0.5 rounded border bg-indigo-900/50 text-indigo-300 border-indigo-800">
                          {task.training_type.toUpperCase()}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        模型: {task.base_model} · GPU: {task.gpu_count}x{task.gpu_model} · 数据: {task.dataset_name}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    {/* Progress */}
                    {task.status === 'running' && (
                      <div className="w-32">
                        <div className="flex items-center justify-between text-xs text-slate-400 mb-1">
                          <span>Epoch {task.current_epoch || 0}/{task.epochs}</span>
                          <span>{task.progress}%</span>
                        </div>
                        <div className="bg-slate-800 rounded-full h-1.5 overflow-hidden">
                          <div className="bg-cyan-500 h-full rounded-full transition-all" style={{ width: `${task.progress}%` }} />
                        </div>
                      </div>
                    )}
                    {/* Cost */}
                    {task.cost > 0 && (
                      <span className="text-xs text-amber-300">¥{task.cost.toFixed(2)}</span>
                    )}
                    {/* Actions */}
                    <div className="flex items-center gap-1">
                      {task.status === 'paused' && (
                        <button onClick={() => handleTaskAction(task.id, 'start')} className="px-2 py-1 text-xs text-emerald-400 hover:text-emerald-300 border border-emerald-900 rounded">启动</button>
                      )}
                      {task.status === 'running' && (
                        <button onClick={() => handleTaskAction(task.id, 'pause')} className="px-2 py-1 text-xs text-amber-400 hover:text-amber-300 border border-amber-900 rounded">暂停</button>
                      )}
                      {(task.status === 'running' || task.status === 'paused' || task.status === 'queued') && (
                        <button onClick={() => handleTaskAction(task.id, 'cancel')} className="px-2 py-1 text-xs text-red-400 hover:text-red-300 border border-red-900 rounded">取消</button>
                      )}
                      {task.status === 'completed' && (
                        <button onClick={() => handleTaskAction(task.id, 'deploy')} className="px-2 py-1 text-xs text-cyan-400 hover:text-cyan-300 border border-cyan-900 rounded">部署</button>
                      )}
                    </div>
                    {/* Expand arrow */}
                    <button
                      onClick={() => setExpandedTask(isExpanded ? null : task.id)}
                      className="text-slate-500 hover:text-slate-300 ml-2"
                    >
                      {isExpanded ? '▲' : '▼'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Expanded Details */}
              {isExpanded && (
                <div className="border-t border-slate-800 p-4 space-y-4">
                  {/* Description */}
                  {task.description && (
                    <div className="text-xs text-slate-400">{task.description}</div>
                  )}

                  {/* Hyperparams */}
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">Epochs</div>
                      <div className="text-sm text-white">{task.current_epoch || 0}/{task.epochs}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">Learning Rate</div>
                      <div className="text-sm text-white">{task.learning_rate}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">Batch Size</div>
                      <div className="text-sm text-white">{task.batch_size}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">Max Seq Length</div>
                      <div className="text-sm text-white">{task.max_seq_length}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">LoRA Rank</div>
                      <div className="text-sm text-white">{task.lora_r}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">LoRA Alpha</div>
                      <div className="text-sm text-white">{task.lora_alpha}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">LoRA Dropout</div>
                      <div className="text-sm text-white">{task.lora_dropout}</div>
                    </div>
                    <div className="bg-slate-800/50 rounded-lg p-2">
                      <div className="text-xs text-slate-500">GPU Hours</div>
                      <div className="text-sm text-white">{task.gpu_hours?.toFixed(1) || 0}h</div>
                    </div>
                  </div>

                  {/* Loss Curve */}
                  <div className="bg-slate-800/30 rounded-lg p-3">
                    <h4 className="text-xs font-medium text-slate-300 mb-2">📉 Loss 曲线</h4>
                    <LossCurve metrics={task.metrics} />
                  </div>

                  {/* Checkpoints */}
                  {task.checkpoints && task.checkpoints.length > 0 && (
                    <div className="bg-slate-800/30 rounded-lg p-3">
                      <h4 className="text-xs font-medium text-slate-300 mb-2">💾 Checkpoints</h4>
                      <div className="space-y-1">
                        {task.checkpoints.map((cp, i) => (
                          <div key={i} className="flex items-center justify-between text-xs py-1 border-b border-slate-800 last:border-0">
                            <span className="text-slate-300">Epoch {cp.epoch} - Step {cp.step}</span>
                            <div className="flex items-center gap-3">
                              <span className="text-slate-500">Loss: {cp.loss.toFixed(4)}</span>
                              <span className="text-slate-500">{cp.size_mb}MB</span>
                              <span className="text-slate-600">{cp.created_at}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Training Logs */}
                  {task.logs && task.logs.length > 0 && (
                    <div className="bg-slate-800/30 rounded-lg p-3">
                      <h4 className="text-xs font-medium text-slate-300 mb-2">📋 训练日志</h4>
                      <div className="bg-slate-950 rounded-lg p-3 max-h-40 overflow-y-auto font-mono text-xs space-y-0.5">
                        {task.logs.map((log, i) => (
                          <div key={i} className={`${
                            log.level === 'ERROR' ? 'text-red-400' :
                            log.level === 'WARN' ? 'text-amber-400' :
                            log.level === 'INFO' ? 'text-cyan-400' : 'text-slate-400'
                          }`}>
                            <span className="text-slate-600">[{log.timestamp}]</span>{' '}
                            <span className="text-slate-500">[{log.level}]</span>{' '}
                            {log.message}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {tasks.length === 0 && (
        <div className="text-center py-10 text-slate-500">
          暂无训练任务，点击"创建训练任务"开始
        </div>
      )}

      {/* Create Task Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowCreateModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-2xl w-full mx-4 max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">创建 Fine-tuning 任务</h3>
            <div className="space-y-4">
              {/* Basic Info */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">任务名称 *</label>
                  <input
                    value={form.name}
                    onChange={e => { setForm(f => ({ ...f, name: e.target.value })); requestEstimate({ ...form, name: e.target.value }); }}
                    placeholder="如: LLaMA-3-8B 客服微调"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">描述</label>
                  <input
                    value={form.description}
                    onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
                    placeholder="任务描述..."
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
              </div>

              {/* Model & Training Type */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">基础模型 *</label>
                  <select
                    value={form.base_model_id}
                    onChange={e => { setForm(f => ({ ...f, base_model_id: e.target.value })); requestEstimate({ ...form, base_model_id: e.target.value }); }}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="">选择基础模型</option>
                    {models.map(m => (
                      <option key={m.id} value={m.id}>{m.name} ({m.parameter_count || '未知参数'})</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">训练类型</label>
                  <select
                    value={form.training_type}
                    onChange={e => { setForm(f => ({ ...f, training_type: e.target.value })); requestEstimate({ ...form, training_type: e.target.value }); }}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    {trainingTypes.map(t => (
                      <option key={t.value} value={t.value}>{t.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Training Type Description */}
              <div className="bg-slate-800/50 rounded-lg p-3">
                <div className="text-xs text-slate-400">
                  {trainingTypes.find(t => t.value === form.training_type)?.desc}
                </div>
              </div>

              {/* Dataset */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">数据集名称</label>
                  <input
                    value={form.dataset_name}
                    onChange={e => { setForm(f => ({ ...f, dataset_name: e.target.value })); requestEstimate({ ...form, dataset_name: e.target.value }); }}
                    placeholder="如: customer-support-v2"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">数据集大小 (样本数)</label>
                  <input
                    type="number"
                    value={form.dataset_size}
                    onChange={e => { setForm(f => ({ ...f, dataset_size: +e.target.value })); requestEstimate({ ...form, dataset_size: +e.target.value }); }}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
              </div>

              {/* Hyperparameters */}
              <div>
                <h4 className="text-xs font-medium text-slate-300 mb-2">超参数</h4>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-xs text-slate-400">Epochs</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={form.epochs}
                      onChange={e => { setForm(f => ({ ...f, epochs: +e.target.value })); requestEstimate({ ...form, epochs: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Learning Rate</label>
                    <input
                      type="number"
                      step={1e-5}
                      value={form.learning_rate}
                      onChange={e => { setForm(f => ({ ...f, learning_rate: +e.target.value })); requestEstimate({ ...form, learning_rate: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Batch Size</label>
                    <input
                      type="number"
                      min={1}
                      value={form.batch_size}
                      onChange={e => { setForm(f => ({ ...f, batch_size: +e.target.value })); requestEstimate({ ...form, batch_size: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">Max Seq Length</label>
                    <select
                      value={form.max_seq_length}
                      onChange={e => { setForm(f => ({ ...f, max_seq_length: +e.target.value })); requestEstimate({ ...form, max_seq_length: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    >
                      <option value={2048}>2048</option>
                      <option value={4096}>4096</option>
                      <option value={8192}>8192</option>
                      <option value={16384}>16384</option>
                      <option value={32768}>32768</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">LoRA Rank (r)</label>
                    <input
                      type="number"
                      min={1}
                      max={128}
                      value={form.lora_r}
                      onChange={e => { setForm(f => ({ ...f, lora_r: +e.target.value })); requestEstimate({ ...form, lora_r: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">LoRA Alpha</label>
                    <input
                      type="number"
                      min={1}
                      max={256}
                      value={form.lora_alpha}
                      onChange={e => { setForm(f => ({ ...f, lora_alpha: +e.target.value })); requestEstimate({ ...form, lora_alpha: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    />
                  </div>
                </div>
                <div className="mt-2">
                  <label className="text-xs text-slate-400">LoRA Dropout</label>
                  <input
                    type="number"
                    step={0.01}
                    min={0}
                    max={0.5}
                    value={form.lora_dropout}
                    onChange={e => { setForm(f => ({ ...f, lora_dropout: +e.target.value })); requestEstimate({ ...form, lora_dropout: +e.target.value }); }}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
              </div>

              {/* GPU Config */}
              <div>
                <h4 className="text-xs font-medium text-slate-300 mb-2">GPU 配置</h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-400">GPU 数量</label>
                    <select
                      value={form.gpu_count}
                      onChange={e => { setForm(f => ({ ...f, gpu_count: +e.target.value })); requestEstimate({ ...form, gpu_count: +e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    >
                      {[1, 2, 4, 8].map(n => (
                        <option key={n} value={n}>{n} GPU{n > 1 ? 's' : ''}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400">GPU 型号</label>
                    <select
                      value={form.gpu_model}
                      onChange={e => { setForm(f => ({ ...f, gpu_model: e.target.value })); requestEstimate({ ...form, gpu_model: e.target.value }); }}
                      className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                    >
                      <option value="H100">H100 (80GB)</option>
                      <option value="A100-SXM4-80GB">A100 (80GB)</option>
                      <option value="A100-SXM4-40GB">A100 (40GB)</option>
                      <option value="L40S">L40S (48GB)</option>
                      <option value="Ascend-910C">昇腾 910C</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Cost Estimate */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4">
                <h4 className="text-xs font-medium text-slate-300 mb-2">💰 成本估算</h4>
                {estimating ? (
                  <div className="text-xs text-slate-400">计算中...</div>
                ) : costEstimate ? (
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <div className="text-xs text-slate-500">预估成本</div>
                      <div className="text-lg font-bold text-amber-300">¥{costEstimate.estimated_cost.toFixed(2)}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">预估时长</div>
                      <div className="text-lg font-bold text-cyan-300">{costEstimate.estimated_duration_minutes.toFixed(0)} 分钟</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">GPU 时长</div>
                      <div className="text-lg font-bold text-purple-300">{costEstimate.estimated_gpu_hours.toFixed(1)}h</div>
                    </div>
                  </div>
                ) : (
                  <div className="text-xs text-slate-500">选择基础模型后自动估算成本</div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-3 mt-4">
                <button
                  onClick={handleCreateTask}
                  disabled={!form.name || !form.base_model_id}
                  className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-600 disabled:text-slate-400 text-white rounded-lg transition-colors"
                >
                  创建训练任务
                </button>
                <button
                  onClick={() => { setShowCreateModal(false); setCostEstimate(null); }}
                  className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors"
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
