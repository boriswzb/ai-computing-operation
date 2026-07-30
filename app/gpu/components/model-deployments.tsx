'use client';

import { useState, useEffect, useCallback } from 'react';

interface Deployment {
  id: string;
  model: string;
  version: string;
  type: 'production' | 'staging' | 'canary';
  traffic_percent: number;
  status: 'running' | 'stopped' | 'deploying' | 'failed';
  replicas: number;
  gpu_model: string;
  created_at: string;
  updated_at: string;
}

interface ABTest {
  id: string;
  name: string;
  model_a: string;
  model_b: string;
  traffic_split: number;
  status: 'running' | 'paused' | 'completed';
  winner: 'A' | 'B' | null;
  confidence: number;
  win_rate_a: number;
  win_rate_b: number;
  created_at: string;
}

interface DeployHistory {
  id: string;
  action: 'deploy' | 'rollback' | 'scale' | 'update';
  model: string;
  version: string;
  description: string;
  timestamp: string;
  user: string;
}

export default function ModelDeployments() {
  const [deployments, setDeployments] = useState<Deployment[]>([]);
  const [abTests, setAbTests] = useState<ABTest[]>([]);
  const [history, setHistory] = useState<DeployHistory[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'deployments' | 'ab-tests' | 'history'>('deployments');
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [showABTestModal, setShowABTestModal] = useState(false);
  const [showTrafficModal, setShowTrafficModal] = useState(false);
  const [selectedDeployment, setSelectedDeployment] = useState<Deployment | null>(null);
  const [message, setMessage] = useState('');

  const [deployForm, setDeployForm] = useState({
    model: '',
    version: '',
    type: 'production' as 'production' | 'staging' | 'canary',
    traffic_percent: 100,
    replicas: 1,
    gpu_model: 'H100',
  });

  const [abTestForm, setAbTestForm] = useState({
    name: '',
    model_a: '',
    model_b: '',
    traffic_split: 50,
  });

  const fetchData = useCallback(async () => {
    try {
      const [deployRes, abRes] = await Promise.all([
        fetch('/api/v1/deployments'),
        fetch('/api/v1/ab-tests'),
      ]);
      const deployJson = await deployRes.json();
      const abJson = await abRes.json();

      if (deployJson.success) {
        setDeployments(deployJson.data || []);
        // Generate history from deployments
        const hist: DeployHistory[] = [];
        (deployJson.data || []).forEach((d: Deployment) => {
          hist.push({
            id: `${d.id}-deploy`,
            action: 'deploy',
            model: d.model,
            version: d.version,
            description: `部署 ${d.model} v${d.version} (${d.type})`,
            timestamp: d.created_at,
            user: 'system',
          });
          if (d.updated_at !== d.created_at) {
            hist.push({
              id: `${d.id}-update`,
              action: 'update',
              model: d.model,
              version: d.version,
              description: `更新 ${d.model} 至 v${d.version}`,
              timestamp: d.updated_at,
              user: 'system',
            });
          }
        });
        setHistory(hist.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()));
      }
      if (abJson.success) {
        setAbTests(abJson.data || []);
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

  // Deploy handler
  const handleDeploy = async () => {
    try {
      const res = await fetch('/api/v1/deployments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(deployForm),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('部署已创建');
        setShowDeployModal(false);
        fetchData();
      } else {
        showMsg('部署失败: ' + json.error);
      }
    } catch (e) {
      showMsg('部署失败');
    }
  };

  // Rollback handler
  const handleRollback = async (deploymentId: string) => {
    try {
      const res = await fetch(`/api/v1/deployments/${deploymentId}/rollback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        showMsg('已回滚到上一版本');
        fetchData();
      } else {
        showMsg('回滚失败: ' + json.error);
      }
    } catch (e) {
      showMsg('回滚失败');
    }
  };

  // Adjust traffic handler
  const handleAdjustTraffic = async (deploymentId: string, traffic: number) => {
    try {
      const res = await fetch(`/api/v1/deployments/${deploymentId}/traffic`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ traffic_percent: traffic }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(`流量已调整至 ${traffic}%`);
        setShowTrafficModal(false);
        fetchData();
      } else {
        showMsg('调整失败: ' + json.error);
      }
    } catch (e) {
      showMsg('调整失败');
    }
  };

  // A/B test handlers
  const handleCreateABTest = async () => {
    try {
      const res = await fetch('/api/v1/ab-tests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(abTestForm),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('A/B测试已创建');
        setShowABTestModal(false);
        fetchData();
      } else {
        showMsg('创建失败: ' + json.error);
      }
    } catch (e) {
      showMsg('创建失败');
    }
  };

  const handlePauseABTest = async (testId: string) => {
    try {
      const res = await fetch(`/api/v1/ab-tests/${testId}/pause`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        showMsg('A/B测试已暂停');
        fetchData();
      }
    } catch (e) {
      showMsg('操作失败');
    }
  };

  const handleStopABTest = async (testId: string) => {
    try {
      const res = await fetch(`/api/v1/ab-tests/${testId}/stop`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      const json = await res.json();
      if (json.success) {
        showMsg('A/B测试已停止');
        fetchData();
      }
    } catch (e) {
      showMsg('操作失败');
    }
  };

  const handleDeclareWinner = async (testId: string, winner: 'A' | 'B') => {
    try {
      const res = await fetch(`/api/v1/ab-tests/${testId}/declare`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ winner }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(`已宣布模型${winner}为胜者`);
        fetchData();
      }
    } catch (e) {
      showMsg('操作失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const typeColors: Record<string, string> = {
    production: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    staging: 'bg-amber-900/50 text-amber-300 border-amber-800',
    canary: 'bg-purple-900/50 text-purple-300 border-purple-800',
  };

  const typeLabels: Record<string, string> = {
    production: '生产',
    staging: '预发',
    canary: '金丝雀',
  };

  const statusColors: Record<string, string> = {
    running: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    stopped: 'bg-slate-800 text-slate-400 border-slate-700',
    deploying: 'bg-cyan-900/50 text-cyan-300 border-cyan-800',
    failed: 'bg-red-900/50 text-red-300 border-red-800',
    paused: 'bg-amber-900/50 text-amber-300 border-amber-800',
    completed: 'bg-blue-900/50 text-blue-300 border-blue-800',
  };

  const statusLabels: Record<string, string> = {
    running: '运行中',
    stopped: '已停止',
    deploying: '部署中',
    failed: '失败',
    paused: '已暂停',
    completed: '已完成',
  };

  const actionIcons: Record<string, string> = {
    deploy: '🚀',
    rollback: '⏪',
    scale: '📐',
    update: '🔄',
  };

  const actionLabels: Record<string, string> = {
    deploy: '部署',
    rollback: '回滚',
    scale: '缩放',
    update: '更新',
  };

  const actionColors: Record<string, string> = {
    deploy: 'text-emerald-400',
    rollback: 'text-amber-400',
    scale: 'text-cyan-400',
    update: 'text-purple-400',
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
          { id: 'deployments', label: '📋 部署管理', count: deployments.length },
          { id: 'ab-tests', label: '🧪 A/B测试', count: abTests.length },
          { id: 'history', label: '📜 部署历史', count: history.length },
        ].map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors flex items-center gap-2 ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
            <span className="text-xs opacity-70">({t.count})</span>
          </button>
        ))}
      </div>

      {/* ==================== 部署管理 ==================== */}
      {activeTab === 'deployments' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">部署管理</h2>
            <button
              onClick={() => { setDeployForm({ model: '', version: '', type: 'production', traffic_percent: 100, replicas: 1, gpu_model: 'H100' }); setShowDeployModal(true); }}
              className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
            >
              + 新建部署
            </button>
          </div>

          {/* 部署统计 */}
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {[
              { label: '生产部署', value: deployments.filter(d => d.type === 'production').length, color: 'text-emerald-400', bg: 'bg-emerald-900/20 border-emerald-800' },
              { label: '预发环境', value: deployments.filter(d => d.type === 'staging').length, color: 'text-amber-400', bg: 'bg-amber-900/20 border-amber-800' },
              { label: '金丝雀', value: deployments.filter(d => d.type === 'canary').length, color: 'text-purple-400', bg: 'bg-purple-900/20 border-purple-800' },
              { label: '运行中', value: deployments.filter(d => d.status === 'running').length, color: 'text-cyan-400', bg: 'bg-cyan-900/20 border-cyan-800' },
            ].map((stat, i) => (
              <div key={i} className={`bg-slate-900 border ${stat.bg} rounded-xl p-4`}>
                <div className="text-xs text-slate-400">{stat.label}</div>
                <div className={`text-2xl font-bold ${stat.color} mt-1`}>{stat.value}</div>
              </div>
            ))}
          </div>

          {/* 部署列表 */}
          <div className="grid gap-3">
            {deployments.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
                暂无部署，点击"新建部署"开始
              </div>
            ) : (
              deployments.map(d => (
                <div key={d.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">
                        {d.type === 'production' ? '🟢' : d.type === 'staging' ? '🟡' : '🟣'}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white">{d.model}</span>
                          <span className="text-xs text-slate-500">v{d.version}</span>
                          <span className={`text-xs px-1.5 py-0.5 rounded border ${typeColors[d.type]}`}>
                            {typeLabels[d.type]}
                          </span>
                          <span className={`text-xs px-1.5 py-0.5 rounded border ${statusColors[d.status]}`}>
                            {statusLabels[d.status] || d.status}
                          </span>
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          {d.replicas} 副本 · GPU: {d.gpu_model}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      {/* 流量占比 */}
                      <div className="text-right">
                        <div className="text-xs text-slate-500">流量</div>
                        <div className="flex items-center gap-2 mt-1">
                          <div className="w-24 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${d.type === 'production' ? 'bg-emerald-500' : d.type === 'staging' ? 'bg-amber-500' : 'bg-purple-500'}`}
                              style={{ width: `${d.traffic_percent}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-300 w-10 text-right">{d.traffic_percent}%</span>
                        </div>
                      </div>
                      {/* 操作按钮 */}
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => { setSelectedDeployment(d); setShowTrafficModal(true); }}
                          className="px-2 py-1 text-xs text-cyan-400 hover:text-cyan-300 border border-cyan-900 rounded"
                          title="调整流量"
                        >
                          流量
                        </button>
                        <button
                          onClick={() => handleRollback(d.id)}
                          className="px-2 py-1 text-xs text-amber-400 hover:text-amber-300 border border-amber-900 rounded"
                          title="回滚"
                        >
                          回滚
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== A/B测试 ==================== */}
      {activeTab === 'ab-tests' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-white">A/B测试</h2>
            <button
              onClick={() => { setAbTestForm({ name: '', model_a: '', model_b: '', traffic_split: 50 }); setShowABTestModal(true); }}
              className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
            >
              + 创建A/B测试
            </button>
          </div>

          {/* 测试列表 */}
          <div className="grid gap-4">
            {abTests.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
                暂无A/B测试，点击"创建A/B测试"开始
              </div>
            ) : (
              abTests.map(t => (
                <div key={t.id} className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition-colors">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-3">
                      <span className="text-xl">🧪</span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-white">{t.name}</span>
                          <span className={`text-xs px-1.5 py-0.5 rounded border ${statusColors[t.status]}`}>
                            {statusLabels[t.status] || t.status}
                          </span>
                          {t.winner && (
                            <span className="text-xs px-1.5 py-0.5 rounded border bg-yellow-900/50 text-yellow-300 border-yellow-700">
                              🏆 胜者: 模型{t.winner}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5">
                          创建于 {new Date(t.created_at).toLocaleDateString('zh-CN')}
                        </div>
                      </div>
                    </div>
                    {/* 操作 */}
                    <div className="flex items-center gap-2">
                      {t.status === 'running' && (
                        <button
                          onClick={() => handlePauseABTest(t.id)}
                          className="px-3 py-1 text-xs text-amber-400 hover:text-amber-300 border border-amber-900 rounded"
                        >
                          暂停
                        </button>
                      )}
                      {(t.status === 'running' || t.status === 'paused') && (
                        <button
                          onClick={() => handleStopABTest(t.id)}
                          className="px-3 py-1 text-xs text-red-400 hover:text-red-300 border border-red-900 rounded"
                        >
                          停止
                        </button>
                      )}
                      {(t.status === 'running' || t.status === 'paused') && !t.winner && (
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleDeclareWinner(t.id, 'A')}
                            className="px-2 py-1 text-xs text-emerald-400 hover:text-emerald-300 border border-emerald-900 rounded"
                            title="宣布模型A为胜者"
                          >
                            A胜出
                          </button>
                          <button
                            onClick={() => handleDeclareWinner(t.id, 'B')}
                            className="px-2 py-1 text-xs text-emerald-400 hover:text-emerald-300 border border-emerald-900 rounded"
                            title="宣布模型B为胜者"
                          >
                            B胜出
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 模型对比 */}
                  <div className="grid grid-cols-3 gap-4">
                    {/* 模型A */}
                    <div className={`bg-slate-800/50 rounded-lg p-3 border ${t.winner === 'A' ? 'border-emerald-700' : 'border-slate-700'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-slate-400">模型 A</span>
                        {t.winner === 'A' && <span className="text-xs text-yellow-400">🏆 胜者</span>}
                      </div>
                      <div className="text-sm font-medium text-white">{t.model_a}</div>
                      <div className="mt-2">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-500">胜率</span>
                          <span className="text-emerald-300">{(t.win_rate_a * 100).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${t.win_rate_a * 100}%` }} />
                        </div>
                      </div>
                    </div>

                    {/* VS / 流量分割 */}
                    <div className="flex flex-col items-center justify-center">
                      <div className="text-xs text-slate-500 mb-2">流量分割</div>
                      <div className="flex items-center gap-2 w-full">
                        <div className="flex-1 h-2 bg-slate-700 rounded-l-full overflow-hidden">
                          <div className="h-full bg-cyan-500 rounded-l-full" style={{ width: `${t.traffic_split}%` }} />
                        </div>
                        <div className="flex-1 h-2 bg-slate-700 rounded-r-full overflow-hidden flex justify-end">
                          <div className="h-full bg-purple-500 rounded-r-full" style={{ width: `${100 - t.traffic_split}%` }} />
                        </div>
                      </div>
                      <div className="text-xs mt-1">
                        <span className="text-cyan-400">{t.traffic_split}%</span>
                        <span className="text-slate-600"> / </span>
                        <span className="text-purple-400">{100 - t.traffic_split}%</span>
                      </div>
                      <div className="text-xs text-slate-500 mt-2">置信度</div>
                      <div className={`text-sm font-medium ${t.confidence >= 0.95 ? 'text-emerald-400' : t.confidence >= 0.8 ? 'text-amber-400' : 'text-slate-400'}`}>
                        {(t.confidence * 100).toFixed(1)}%
                      </div>
                    </div>

                    {/* 模型B */}
                    <div className={`bg-slate-800/50 rounded-lg p-3 border ${t.winner === 'B' ? 'border-emerald-700' : 'border-slate-700'}`}>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs text-slate-400">模型 B</span>
                        {t.winner === 'B' && <span className="text-xs text-yellow-400">🏆 胜者</span>}
                      </div>
                      <div className="text-sm font-medium text-white">{t.model_b}</div>
                      <div className="mt-2">
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="text-slate-500">胜率</span>
                          <span className="text-purple-300">{(t.win_rate_b * 100).toFixed(1)}%</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
                          <div className="h-full bg-purple-500 rounded-full" style={{ width: `${t.win_rate_b * 100}%` }} />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* ==================== 部署历史 ==================== */}
      {activeTab === 'history' && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-white">部署历史</h2>

          {history.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center text-slate-500">
              暂无部署历史记录
            </div>
          ) : (
            <div className="relative">
              {/* 时间线 */}
              <div className="absolute left-6 top-0 bottom-0 w-px bg-slate-800" />

              <div className="space-y-4">
                {history.map((h, idx) => (
                  <div key={h.id} className="relative flex items-start gap-4 pl-12">
                    {/* 时间线节点 */}
                    <div className={`absolute left-4 -translate-x-1/2 w-5 h-5 rounded-full border-2 border-slate-900 ${
                      h.action === 'deploy' ? 'bg-emerald-500' :
                      h.action === 'rollback' ? 'bg-amber-500' :
                      h.action === 'scale' ? 'bg-cyan-500' :
                      'bg-purple-500'
                    } flex items-center justify-center text-[8px]`}>
                    </div>

                    <div className="flex-1 bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-slate-700 transition-colors">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm">{actionIcons[h.action]}</span>
                          <span className={`text-xs px-2 py-0.5 rounded border ${actionColors[h.action]} bg-slate-800 border-slate-700`}>
                            {actionLabels[h.action]}
                          </span>
                          <span className="text-sm font-medium text-white">{h.model}</span>
                          <span className="text-xs text-slate-500">v{h.version}</span>
                        </div>
                        <div className="text-xs text-slate-500">
                          {new Date(h.timestamp).toLocaleString('zh-CN')}
                        </div>
                      </div>
                      <div className="text-xs text-slate-400 mt-1">{h.description}</div>
                      <div className="text-xs text-slate-600 mt-1">操作者: {h.user}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ==================== 新建部署弹窗 ==================== */}
      {showDeployModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowDeployModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">🚀 新建部署</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">模型名称</label>
                <input
                  value={deployForm.model}
                  onChange={e => setDeployForm({ ...deployForm, model: e.target.value })}
                  placeholder="例如: llama-3-70b"
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">版本</label>
                <input
                  value={deployForm.version}
                  onChange={e => setDeployForm({ ...deployForm, version: e.target.value })}
                  placeholder="例如: 1.0.0"
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">部署类型</label>
                  <select
                    value={deployForm.type}
                    onChange={e => setDeployForm({ ...deployForm, type: e.target.value as any })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="production">生产</option>
                    <option value="staging">预发</option>
                    <option value="canary">金丝雀</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">流量 (%)</label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    value={deployForm.traffic_percent}
                    onChange={e => setDeployForm({ ...deployForm, traffic_percent: +e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">副本数</label>
                  <input
                    type="number"
                    min="1"
                    value={deployForm.replicas}
                    onChange={e => setDeployForm({ ...deployForm, replicas: +e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">GPU 型号</label>
                  <select
                    value={deployForm.gpu_model}
                    onChange={e => setDeployForm({ ...deployForm, gpu_model: e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="H100">H100</option>
                    <option value="A100-SXM4-80GB">A100</option>
                    <option value="L40S">L40S</option>
                    <option value="Ascend-910C">昇腾910C</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleDeploy} className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
                  确认部署
                </button>
                <button onClick={() => setShowDeployModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== A/B测试弹窗 ==================== */}
      {showABTestModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowABTestModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">🧪 创建A/B测试</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">测试名称</label>
                <input
                  value={abTestForm.name}
                  onChange={e => setAbTestForm({ ...abTestForm, name: e.target.value })}
                  placeholder="例如: llama-3 vs qwen-2"
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">模型 A</label>
                  <input
                    value={abTestForm.model_a}
                    onChange={e => setAbTestForm({ ...abTestForm, model_a: e.target.value })}
                    placeholder="模型A名称"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">模型 B</label>
                  <input
                    value={abTestForm.model_b}
                    onChange={e => setAbTestForm({ ...abTestForm, model_b: e.target.value })}
                    placeholder="模型B名称"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">流量分割 (模型A占比)</label>
                <div className="flex items-center gap-3 mt-1">
                  <input
                    type="range"
                    min="10"
                    max="90"
                    value={abTestForm.traffic_split}
                    onChange={e => setAbTestForm({ ...abTestForm, traffic_split: +e.target.value })}
                    className="flex-1"
                  />
                  <span className="text-sm text-cyan-300 w-12 text-right">{abTestForm.traffic_split}%</span>
                </div>
                <div className="flex justify-between text-xs text-slate-600 mt-1">
                  <span>模型A: {abTestForm.traffic_split}%</span>
                  <span>模型B: {100 - abTestForm.traffic_split}%</span>
                </div>
              </div>
              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3 mt-2">
                <div className="text-xs text-slate-400 mb-1">测试预览</div>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-3 bg-slate-700 rounded-l-full overflow-hidden">
                    <div className="h-full bg-cyan-500 rounded-l-full" style={{ width: `${abTestForm.traffic_split}%` }} />
                  </div>
                  <div className="flex-1 h-3 bg-slate-700 rounded-r-full overflow-hidden flex justify-end">
                    <div className="h-full bg-purple-500 rounded-r-full" style={{ width: `${100 - abTestForm.traffic_split}%` }} />
                  </div>
                </div>
                <div className="flex justify-between text-xs mt-1">
                  <span className="text-cyan-400">{abTestForm.model_a || '模型A'}</span>
                  <span className="text-purple-400">{abTestForm.model_b || '模型B'}</span>
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleCreateABTest} className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
                  创建测试
                </button>
                <button onClick={() => setShowABTestModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== 调整流量弹窗 ==================== */}
      {showTrafficModal && selectedDeployment && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowTrafficModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">📐 调整流量</h3>
            <div className="space-y-4">
              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-3">
                <div className="text-sm text-white font-medium">{selectedDeployment.model}</div>
                <div className="text-xs text-slate-400">v{selectedDeployment.version} · {typeLabels[selectedDeployment.type]}</div>
              </div>
              <div>
                <label className="text-xs text-slate-400">流量占比 (%)</label>
                <div className="flex items-center gap-3 mt-2">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    defaultValue={selectedDeployment.traffic_percent}
                    id="traffic-slider"
                    className="flex-1"
                  />
                  <span className="text-sm text-cyan-300 w-12 text-right" id="traffic-value">
                    {selectedDeployment.traffic_percent}%
                  </span>
                </div>
              </div>
              <div className="flex gap-3">
                <button
                  onClick={() => {
                    const slider = document.getElementById('traffic-slider') as HTMLInputElement;
                    handleAdjustTraffic(selectedDeployment.id, parseInt(slider.value));
                  }}
                  className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
                >
                  确认调整
                </button>
                <button onClick={() => setShowTrafficModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">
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
