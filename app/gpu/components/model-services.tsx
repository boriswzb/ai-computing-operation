'use client';

import { useState, useEffect, useCallback } from 'react';

export default function ModelServices() {
  const [models, setModels] = useState<any[]>([]);
  const [endpoints, setEndpoints] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'models' | 'endpoints' | 'deploy'>('models');
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [selectedModel, setSelectedModel] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [importForm, setImportForm] = useState({ name: '', provider: '', model_type: 'llm', parameter_count: '', context_length: 8192, memory_requirement_gb: 0, description: '' });
  const [deployForm, setDeployForm] = useState({ model_id: '', name: '', replicas: 1, gpu_model: 'H100', min_replicas: 1, max_replicas: 4 });

  const fetchData = useCallback(async () => {
    try {
      const [modelsRes, endpointsRes] = await Promise.all([
        fetch('/api/gpu/models'),
        fetch('/api/gpu/endpoints'),
      ]);
      const modelsJson = await modelsRes.json();
      const endpointsJson = await endpointsRes.json();

      if (modelsJson.success) {
        const cols = modelsJson.columns || [];
        setModels((modelsJson.data || []).map((d: any[]) => {
          const obj: any = {};
          cols.forEach((c: string, i: number) => { obj[c] = d[i]; });
          return obj;
        }));
      }
      if (endpointsJson.success) {
        const cols = endpointsJson.columns || [];
        setEndpoints((endpointsJson.data || []).map((d: any[]) => {
          const obj: any = {};
          cols.forEach((c: string, i: number) => { obj[c] = d[i]; });
          return obj;
        }));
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

  // 导入模型
  const handleImportModel = async () => {
    try {
      const res = await fetch('/api/gpu/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(importForm),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('模型已导入');
        setShowImportModal(false);
        setImportForm({ name: '', provider: '', model_type: 'llm', parameter_count: '', context_length: 8192, memory_requirement_gb: 0, description: '' });
        fetchData();
      } else {
        showMsg('导入失败: ' + json.error);
      }
    } catch (e) {
      showMsg('导入失败');
    }
  };

  // 部署模型
  const handleDeploy = async () => {
    try {
      const res = await fetch('/api/gpu/endpoints', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deployForm),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('模型已部署');
        setShowDeployModal(false);
        fetchData();
      } else {
        showMsg('部署失败: ' + json.error);
      }
    } catch (e) {
      showMsg('部署失败');
    }
  };

  // 扩缩容
  const handleScale = async (endpointId: string, replicas: number) => {
    try {
      const res = await fetch(`/api/gpu/endpoints/${endpointId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ replicas }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(`已调整至 ${replicas} 副本`);
        fetchData();
      }
    } catch (e) {
      showMsg('扩缩失败');
    }
  };

  // 停止/启动端点
  const handleToggleEndpoint = async (endpointId: string, currentStatus: string) => {
    try {
      const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
      const res = await fetch(`/api/gpu/endpoints/${endpointId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(newStatus === 'active' ? '端点已启动' : '端点已停止');
        fetchData();
      }
    } catch (e) {
      showMsg('操作失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const typeLabels: Record<string, string> = {
    llm: '大语言模型', vlm: '视觉语言模型', embedding: '嵌入模型',
    audio: '音频模型', image: '图像模型', video: '视频模型', code: '代码模型', other: '其他',
  };

  const statusColors: Record<string, string> = {
    active: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    beta: 'bg-amber-900/50 text-amber-300 border-amber-800',
    deprecated: 'bg-red-900/50 text-red-300 border-red-800',
    inactive: 'bg-slate-800 text-slate-400 border-slate-700',
    scaling: 'bg-cyan-900/50 text-cyan-300 border-cyan-800',
    error: 'bg-red-900/50 text-red-300 border-red-800',
  };

  return (
    <div className="space-y-6">
      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'models', label: '🧠 模型资产', count: models.length },
          { id: 'endpoints', label: '🔮 推理端点', count: endpoints.length },
          { id: 'deploy', label: '🚀 部署中心', count: null },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
            {t.count !== null && <span className="text-xs opacity-70">({t.count})</span>}
          </button>
        ))}
      </div>

      {/* 模型资产 */}
      {activeTab === 'models' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <input
                type="text"
                placeholder="搜索模型..."
                className="px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 w-48"
              />
            </div>
            <button
              onClick={() => setShowImportModal(true)}
              className="px-3 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
            >
              + 导入模型
            </button>
          </div>

          <div className="grid gap-3">
            {models.map(m => (
              <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">🤖</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-white">{m.name}</span>
                        <span className="text-xs text-slate-500">{m.version}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded border ${statusColors[m.status] || statusColors.inactive}`}>
                          {m.status === 'active' ? '活跃' : m.status === 'beta' ? '测试' : '弃用'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        {m.provider} · {typeLabels[m.model_type] || m.model_type}
                        {m.parameter_count && ` · ${m.parameter_count}`}
                        {m.context_length && ` · ${m.context_length.toLocaleString()} tokens`}
                        {m.quantization && ` · ${m.quantization}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    {m.memory_requirement_gb > 0 && (
                      <span className="text-xs text-slate-500">{m.memory_requirement_gb}GB显存</span>
                    )}
                    <button
                      onClick={() => { setSelectedModel(m); setDeployForm({ ...deployForm, model_id: m.id, name: m.name + '-prod' }); setShowDeployModal(true); }}
                      className="px-3 py-1 text-xs bg-cyan-600/20 text-cyan-300 border border-cyan-800 rounded hover:bg-cyan-600/40"
                    >
                      部署
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 推理端点 */}
      {activeTab === 'endpoints' && (
        <div className="space-y-4">
          <div className="grid gap-3">
            {endpoints.map(ep => (
              <div key={ep.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">⚡</span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-white">{ep.name}</span>
                        <span className={`text-xs px-1.5 py-0.5 rounded border ${statusColors[ep.status] || statusColors.inactive}`}>
                          {ep.status === 'active' ? '运行中' : ep.status === 'inactive' ? '已停止' : ep.status === 'scaling' ? '扩缩中' : '错误'}
                        </span>
                        {ep.auto_scaling === 1 && (
                          <span className="text-xs px-1.5 py-0.5 rounded border bg-purple-900/50 text-purple-300 border-purple-800">
                            自动扩缩
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">
                        模型: {ep.m_name || ep.model_id} · 副本: {ep.replicas}
                        {ep.gpu_name && ` · GPU: ${ep.gpu_name}`}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right text-xs">
                      {ep.avg_latency_ms > 0 && <div className="text-cyan-300">延迟: {ep.avg_latency_ms.toFixed(0)}ms</div>}
                      {ep.tokens_per_second > 0 && <div className="text-emerald-300">吞吐: {ep.tokens_per_second.toFixed(0)} TPS</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleScale(ep.id, Math.max(0, (ep.replicas || 1) - 1))}
                        className="px-2 py-1 text-xs text-slate-400 hover:text-white border border-slate-700 rounded"
                        disabled={ep.replicas <= 0}
                      >
                        缩容
                      </button>
                      <span className="text-xs text-white">{ep.replicas}</span>
                      <button
                        onClick={() => handleScale(ep.id, (ep.replicas || 1) + 1)}
                        className="px-2 py-1 text-xs text-slate-400 hover:text-white border border-slate-700 rounded"
                      >
                        扩容
                      </button>
                      <button
                        onClick={() => handleToggleEndpoint(ep.id, ep.status)}
                        className={`px-2 py-1 text-xs border rounded ${ep.status === 'active' ? 'text-red-400 hover:text-red-300 border-red-900' : 'text-emerald-400 hover:text-emerald-300 border-emerald-900'}`}
                      >
                        {ep.status === 'active' ? '停止' : '启动'}
                      </button>
                    </div>
                  </div>
                </div>
                {/* 性能条 */}
                {ep.status === 'active' && (
                  <div className="mt-3 pt-3 border-t border-slate-800 grid grid-cols-4 gap-4">
                    <div>
                      <div className="text-xs text-slate-500">成功率</div>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: '99.5%' }} />
                        </div>
                        <span className="text-xs text-slate-400">99.5%</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500">GPU利用率</div>
                      <div className="flex items-center gap-2 mt-1">
                        <div className="flex-1 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-full" style={{ width: '72%' }} />
                        </div>
                        <span className="text-xs text-slate-400">72%</span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 部署中心 */}
      {activeTab === 'deploy' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4">🚀 快速部署</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {models.filter(m => m.status === 'active').slice(0, 6).map(m => (
                <div key={m.id} className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 hover:border-cyan-700 transition-colors cursor-pointer"
                  onClick={() => { setDeployForm({ ...deployForm, model_id: m.id, name: m.name + '-prod' }); setShowDeployModal(true); }}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm font-medium text-white">{m.name}</span>
                    <span className="text-xs px-1.5 py-0.5 bg-slate-700 rounded text-slate-300">{typeLabels[m.model_type] || m.model_type}</span>
                  </div>
                  <div className="text-xs text-slate-400 mb-3">{m.provider}</div>
                  <div className="flex items-center justify-between text-xs text-slate-500">
                    <span>{m.parameter_count || '未知参数'}</span>
                    <span>{m.memory_requirement_gb > 0 ? `${m.memory_requirement_gb}GB` : ''}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4">📋 部署配置模板</h3>
            <div className="grid gap-2">
              {[
                { name: '高并发推理', desc: '4副本, 自动扩缩2-8, GPU: L40S', status: '推荐', config: { replicas: 4, min_replicas: 2, max_replicas: 8, gpu_model: 'L40S' } },
                { name: '大模型训练', desc: '8 GPU, H100, NVLink全互联', status: '高性能', config: { replicas: 1, min_replicas: 1, max_replicas: 1, gpu_model: 'H100' } },
                { name: '开发测试', desc: '1 GPU, 按需启动, 自动休眠', status: '经济', config: { replicas: 1, min_replicas: 0, max_replicas: 2, gpu_model: 'L40S' } },
              ].map((tpl, i) => (
                <div key={i} className="flex items-center justify-between bg-slate-800/30 rounded-lg p-3 hover:bg-slate-800/50 transition-colors">
                  <div>
                    <div className="text-sm text-white">{tpl.name}</div>
                    <div className="text-xs text-slate-400">{tpl.desc}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs px-2 py-0.5 bg-cyan-900/50 text-cyan-300 rounded">{tpl.status}</span>
                    <button
                      onClick={() => setDeployForm({ ...deployForm, ...tpl.config })}
                      className="px-3 py-1 text-xs bg-cyan-600 text-white rounded"
                    >
                      使用
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 导入模型弹窗 */}
      {showImportModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowImportModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">导入模型</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">模型名称</label>
                  <input value={importForm.name} onChange={e => setImportForm({ ...importForm, name: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">提供方</label>
                  <input value={importForm.provider} onChange={e => setImportForm({ ...importForm, provider: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">模型类型</label>
                  <select value={importForm.model_type} onChange={e => setImportForm({ ...importForm, model_type: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                    <option value="llm">大语言模型</option>
                    <option value="embedding">嵌入模型</option>
                    <option value="image">图像模型</option>
                    <option value="audio">音频模型</option>
                    <option value="code">代码模型</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">参数量</label>
                  <input value={importForm.parameter_count} onChange={e => setImportForm({ ...importForm, parameter_count: e.target.value })} placeholder="72B" className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">上下文长度</label>
                  <input type="number" value={importForm.context_length} onChange={e => setImportForm({ ...importForm, context_length: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">显存需求(GB)</label>
                  <input type="number" value={importForm.memory_requirement_gb} onChange={e => setImportForm({ ...importForm, memory_requirement_gb: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">描述</label>
                <textarea value={importForm.description} onChange={e => setImportForm({ ...importForm, description: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" rows={2} />
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleImportModel} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">导入</button>
                <button onClick={() => setShowImportModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 部署弹窗 */}
      {showDeployModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowDeployModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">部署模型</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">选择模型</label>
                <select value={deployForm.model_id} onChange={e => setDeployForm({ ...deployForm, model_id: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                  <option value="">选择模型</option>
                  {models.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">端点名称</label>
                <input value={deployForm.name} onChange={e => setDeployForm({ ...deployForm, name: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">副本数</label>
                  <input type="number" value={deployForm.replicas} onChange={e => setDeployForm({ ...deployForm, replicas: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">GPU 型号</label>
                  <select value={deployForm.gpu_model} onChange={e => setDeployForm({ ...deployForm, gpu_model: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                    <option value="H100">H100</option>
                    <option value="A100-SXM4-80GB">A100</option>
                    <option value="L40S">L40S</option>
                    <option value="Ascend-910C">昇腾910C</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">最小副本</label>
                  <input type="number" value={deployForm.min_replicas} onChange={e => setDeployForm({ ...deployForm, min_replicas: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
                <div>
                  <label className="text-xs text-slate-400">最大副本</label>
                  <input type="number" value={deployForm.max_replicas} onChange={e => setDeployForm({ ...deployForm, max_replicas: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleDeploy} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">部署</button>
                <button onClick={() => setShowDeployModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
