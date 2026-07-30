'use client';

import { useState, useEffect, useCallback } from 'react';

export default function TokenGatewayPanel() {
  const [providers, setProviders] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'providers' | 'requests' | 'analytics' | 'batch' | 'routing'>('providers');
  const [batchJobs, setBatchJobs] = useState<any[]>([]);
  const [routingSummary, setRoutingSummary] = useState<any>(null);
  const [showForm, setShowForm] = useState(false);
  const [editingProvider, setEditingProvider] = useState<any>(null);
  const [form, setForm] = useState({ name: '', display_name: '', base_url: '', api_key: '', models: '', cost_input: 0, cost_output: 0, markup: 30 });
  const [message, setMessage] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const [provRes, analyticsRes] = await Promise.all([
        fetch('/api/gpu/providers'),
        fetch('/api/v1/analytics/requests?period=month'),
      ]);
      const prov = await provRes.json();
      const analytics = await analyticsRes.json();
      if (prov.success) {
        setProviders(prov.data || []);
        setRoutingSummary(prov.routing_summary || null);
      }
      if (analytics.success) {
        setRequests(analytics.data.recentRequests || []);
        setAnalytics(analytics.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handleAddProvider = async () => {
    try {
      const res = await fetch('/api/gpu/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          models: form.models.split(',').map(m => m.trim()).filter(Boolean),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setShowForm(false);
        setForm({ name: '', display_name: '', base_url: '', api_key: '', models: '', cost_input: 0, cost_output: 0, markup: 30 });
        fetchData();
        showMsg('供应商已添加');
      } else {
        showMsg('错误: ' + json.error);
      }
    } catch (e) {
      showMsg('添加失败');
    }
  };

  const handleEditProvider = async () => {
    if (!editingProvider) return;
    try {
      const res = await fetch(`/api/gpu/providers/${editingProvider[0]}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          models: form.models.split(',').map(m => m.trim()).filter(Boolean),
        }),
      });
      const json = await res.json();
      if (json.success) {
        setEditingProvider(null);
        setForm({ name: '', display_name: '', base_url: '', api_key: '', models: '', cost_input: 0, cost_output: 0, markup: 30 });
        fetchData();
        showMsg('供应商已更新');
      } else {
        showMsg('错误: ' + json.error);
      }
    } catch (e) {
      showMsg('更新失败');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('确定删除此供应商？')) return;
    await fetch(`/api/gpu/providers/${id}`, { method: 'DELETE' });
    fetchData();
    showMsg('供应商已删除');
  };

  const startEdit = (provider: any) => {
    setEditingProvider(provider);
    setForm({
      name: provider[1] || '',
      display_name: provider[2] || '',
      base_url: provider[3] || '',
      api_key: '',
      models: Array.isArray(provider[4]) ? provider[4].join(',') : (provider[4] || ''),
      cost_input: provider[5] || 0,
      cost_output: provider[6] || 0,
      markup: provider[7] || 30,
    });
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        {[
          { id: 'providers', label: '🔌 模型供应商', desc: '聚合多供应商API' },
          { id: 'requests', label: '📊 请求日志', desc: 'API调用记录' },
          { id: 'analytics', label: '💰 成本分析', desc: 'Token用量与收入' },
          { id: 'batch', label: '📦 Batch推理', desc: '异步批量处理(50%折扣)' },
          { id: 'routing', label: '🧭 智能路由', desc: '延迟感知自动调度' },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
        <div className="ml-auto">
          <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
            + 添加供应商
          </button>
        </div>
      </div>

      {/* 添加供应商表单 */}
      {(showForm || editingProvider) && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium text-white mb-4">🔌 添加模型供应商</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="text-xs text-slate-400">标识名</label>
              <input type="text" value={form.name} placeholder="deepseek"
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">显示名</label>
              <input type="text" value={form.display_name} placeholder="DeepSeek"
                onChange={e => setForm({ ...form, display_name: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">API Base URL</label>
              <input type="text" value={form.base_url} placeholder="https://api.deepseek.com"
                onChange={e => setForm({ ...form, base_url: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">API Key</label>
              <input type="password" value={form.api_key} placeholder="sk-..."
                onChange={e => setForm({ ...form, api_key: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">模型列表(逗号分隔)</label>
              <input type="text" value={form.models} placeholder="deepseek-chat,deepseek-coder"
                onChange={e => setForm({ ...form, models: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Input成本(¥/1K tokens)</label>
              <input type="number" step="0.01" value={form.cost_input}
                onChange={e => setForm({ ...form, cost_input: parseFloat(e.target.value) || 0 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Output成本(¥/1K tokens)</label>
              <input type="number" step="0.01" value={form.cost_output}
                onChange={e => setForm({ ...form, cost_output: parseFloat(e.target.value) || 0 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">加价比例(%)</label>
              <input type="number" value={form.markup}
                onChange={e => setForm({ ...form, markup: parseFloat(e.target.value) || 0 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button onClick={editingProvider ? handleEditProvider : handleAddProvider} className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg">
              {editingProvider ? '保存' : '添加'}
            </button>
            <button onClick={() => { setShowForm(false); setEditingProvider(null); }} className="px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">取消</button>
          </div>
        </div>
      )}

      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* 供应商列表 */}
      {activeTab === 'providers' && (
        <div className="grid gap-4">
          {providers.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
              <div className="text-4xl mb-3">🔌</div>
              <div>暂无供应商，点击"添加供应商"开始</div>
            </div>
          ) : (
            providers.map((p: any, i: number) => (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-600 to-purple-600 flex items-center justify-center text-white font-bold">
                      {p[2]?.charAt(0) || p[1]?.charAt(0)}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-white">{p[2] || p[1]}</div>
                      <div className="text-xs text-slate-400">{p[3]}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    <div className="text-center">
                      <div className="text-xs text-slate-400">Input ¥/1K</div>
                      <div className="text-sm text-emerald-300">¥{p[5]}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-slate-400">Output ¥/1K</div>
                      <div className="text-sm text-amber-300">¥{p[6]}</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-slate-400">加价</div>
                      <div className="text-sm text-cyan-300">{p[7]}%</div>
                    </div>
                    <div className="text-center">
                      <div className="text-xs text-slate-400">状态</div>
                      <span className={`text-xs px-2 py-0.5 rounded ${p[9] === 'active' ? 'bg-emerald-900/50 text-emerald-300' : 'bg-red-900/50 text-red-300'}`}>
                        {p[9] === 'active' ? '运行中' : '停用'}
                      </span>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => startEdit(p)} className="px-2 py-1 text-xs bg-slate-800 text-slate-400 hover:text-white rounded">编辑</button>
                      <button onClick={() => handleDelete(p[0])} className="px-2 py-1 text-xs bg-red-900/50 text-red-300 hover:bg-red-900 rounded">删除</button>
                    </div>
                  </div>
                </div>
                {p[4] && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {JSON.parse(p[4]).map((m: string, j: number) => (
                      <span key={j} className="px-2 py-0.5 text-xs bg-slate-800 text-slate-300 rounded">{m}</span>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* 请求日志 */}
      {activeTab === 'requests' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
          <div className="text-4xl mb-3">📊</div>
          <div>请求日志分析 — 接入供应商后将自动记录</div>
          <div className="text-xs mt-2">API Endpoint: <code className="text-cyan-300">POST /api/v1/chat/completions</code></div>
        </div>
      )}

      {/* 成本分析 */}
      {activeTab === 'analytics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
              <div className="text-xs text-slate-400">请求数</div>
              <div className="text-2xl font-bold text-white mt-1">{analytics?.totalRequests ?? '--'}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
              <div className="text-xs text-slate-400">Input Tokens</div>
              <div className="text-2xl font-bold text-cyan-300 mt-1">{analytics?.inputTokens ? (analytics.inputTokens / 1000).toFixed(1) + 'K' : '--'}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
              <div className="text-xs text-slate-400">Output Tokens</div>
              <div className="text-2xl font-bold text-purple-300 mt-1">{analytics?.outputTokens ? (analytics.outputTokens / 1000).toFixed(1) + 'K' : '--'}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
              <div className="text-xs text-slate-400">收入</div>
              <div className="text-2xl font-bold text-emerald-300 mt-1">¥{analytics?.totalCost ? analytics.totalCost.toFixed(2) : '--'}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 text-center">
              <div className="text-xs text-slate-400">平均延迟</div>
              <div className="text-2xl font-bold text-amber-300 mt-1">{analytics?.avgLatency ? analytics.avgLatency + 'ms' : '--'}</div>
            </div>
          </div>

          {/* 按供应商分布 */}
          {analytics?.byProvider?.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-white mb-4">按供应商分布</h3>
              <div className="space-y-3">
                {analytics.byProvider.map((p: any, i: number) => (
                  <div key={i} className="flex items-center justify-between">
                    <span className="text-sm text-slate-300">{p[0]}</span>
                    <div className="flex items-center gap-4">
                      <span className="text-xs text-slate-400">{p[1]} 次请求</span>
                      <span className="text-xs text-amber-300">¥{p[2]?.toFixed(2)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Batch 批量推理 */}
      {activeTab === 'batch' && (
        <div className="space-y-4">
          <div className="bg-emerald-900/20 border border-emerald-800 rounded-lg p-4 text-sm text-emerald-300">
            📦 Batch 批量推理 — 异步处理大量请求，享受 50% 折扣。适用于数据标注、评估、离线生成等非实时场景。
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4">创建 Batch 任务</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-xs text-slate-400">
              <div className="bg-slate-800 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-white">50%</div>
                <div>折扣力度</div>
              </div>
              <div className="bg-slate-800 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-white">50K</div>
                <div>最大请求数</div>
              </div>
              <div className="bg-slate-800 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-white">24h</div>
                <div>完成窗口</div>
              </div>
              <div className="bg-slate-800 rounded-lg p-3 text-center">
                <div className="text-lg font-bold text-white">JSONL</div>
                <div>输入格式</div>
              </div>
            </div>
            <div className="mt-4 text-xs text-slate-500">
              API: <code className="text-cyan-300">POST /api/gpu/batch</code> · 
              支持最大 50,000 条请求 · 完成后回调通知 · 
              <code className="text-cyan-300">GET /api/gpu/batch/[id]</code> 查询进度
            </div>
          </div>
        </div>
      )}

      {/* 智能路由 */}
      {activeTab === 'routing' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4">🧭 延迟感知智能路由</h3>
            {routingSummary?.recommended && (
              <div className="grid grid-cols-3 gap-4 mb-4">
                <div className="bg-slate-800 rounded-lg p-3 text-center">
                  <div className="text-xs text-slate-400">最低延迟</div>
                  <div className="text-sm font-bold text-emerald-300 mt-1">{routingSummary.recommended}</div>
                </div>
                <div className="bg-slate-800 rounded-lg p-3 text-center">
                  <div className="text-xs text-slate-400">最高成功率</div>
                  <div className="text-sm font-bold text-cyan-300 mt-1">{routingSummary.best_success_rate || '--'}</div>
                </div>
                <div className="bg-slate-800 rounded-lg p-3 text-center">
                  <div className="text-xs text-slate-400">综合推荐</div>
                  <div className="text-sm font-bold text-amber-300 mt-1">{routingSummary.recommended || '--'}</div>
                </div>
              </div>
            )}
            <div className="text-xs text-slate-500">
              路由评分 = 成功率 × 延迟因子 × 优先级 · 自动选择最优供应商 · 
              故障自动切换 · <code className="text-cyan-300">POST /api/gpu/providers/health-check</code>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
