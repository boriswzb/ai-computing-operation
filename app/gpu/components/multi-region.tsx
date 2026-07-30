'use client';

import { useState, useEffect, useCallback } from 'react';

// ─── Types ───────────────────────────────────────────────────────────────────

interface Region {
  id: string;
  name: string;
  country: string;
  city: string;
  gpuCapacity: number;
  gpuAvailable: number;
  latency: number;
  costFactor: number;
  status: 'online' | 'degraded' | 'offline' | 'maintenance';
  gpuDistribution: { model: string; count: number }[];
  nodeCount: number;
  activeJobs: number;
  coordinates: { x: number; y: number };
}

interface Recommendation {
  regionId: string;
  regionName: string;
  score: number;
  reason: string;
  estimatedLatency: number;
  estimatedCost: number;
}

interface SchedulePolicy {
  id: string;
  name: string;
  priorityRegions: string[];
  failoverEnabled: boolean;
  loadBalanceStrategy: 'round-robin' | 'least-loaded' | 'cost-optimized' | 'latency-optimized';
  enabled: boolean;
}

interface RegionQuota {
  regionId: string;
  regionName: string;
  maxGpus: number;
  usedGpus: number;
  maxJobs: number;
  usedJobs: number;
  maxStorageGb: number;
  usedStorageGb: number;
}

type SubTab = 'map' | 'recommend' | 'policies' | 'quotas';

// ─── Component ───────────────────────────────────────────────────────────────

export default function MultiRegionPanel() {
  const [subTab, setSubTab] = useState<SubTab>('map');
  const [regions, setRegions] = useState<Region[]>([]);
  const [policies, setPolicies] = useState<SchedulePolicy[]>([]);
  const [quotas, setQuotas] = useState<RegionQuota[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);

  // Recommend form state
  const [recGpuCount, setRecGpuCount] = useState(4);
  const [recGpuModel, setRecGpuModel] = useState('A100-80G');
  const [recPriority, setRecPriority] = useState<'latency' | 'cost' | 'availability'>('latency');
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [recLoading, setRecLoading] = useState(false);

  // Policy form state
  const [editingPolicy, setEditingPolicy] = useState<SchedulePolicy | null>(null);
  const [policyForm, setPolicyForm] = useState({
    name: '',
    priorityRegions: '',
    failoverEnabled: true,
    loadBalanceStrategy: 'least-loaded' as SchedulePolicy['loadBalanceStrategy'],
  });

  const fetchData = useCallback(async () => {
    try {
      const [regionsRes, policiesRes] = await Promise.all([
        fetch('/api/v1/regions'),
        fetch('/api/v1/regions/policies'),
      ]);
      const regionsJson = await regionsRes.json();
      const policiesJson = await policiesRes.json();
      if (regionsJson.success) setRegions(regionsJson.data);
      if (policiesJson.success) setPolicies(policiesJson.data);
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

  // Fetch recommendations
  const fetchRecommendations = async () => {
    setRecLoading(true);
    try {
      const params = new URLSearchParams({
        gpuCount: String(recGpuCount),
        gpuModel: recGpuModel,
        priority: recPriority,
      });
      const res = await fetch(`/api/v1/regions/recommend?${params}`);
      const json = await res.json();
      if (json.success) setRecommendations(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setRecLoading(false);
    }
  };

  // Save policy
  const savePolicy = async () => {
    try {
      const payload = {
        ...editingPolicy,
        name: policyForm.name,
        priorityRegions: policyForm.priorityRegions.split(',').map((s) => s.trim()).filter(Boolean),
        failoverEnabled: policyForm.failoverEnabled,
        loadBalanceStrategy: policyForm.loadBalanceStrategy,
      };
      const res = await fetch('/api/v1/regions/policies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (json.success) {
        fetchData();
        setEditingPolicy(null);
        setPolicyForm({ name: '', priorityRegions: '', failoverEnabled: true, loadBalanceStrategy: 'least-loaded' });
      }
    } catch (e) {
      console.error(e);
    }
  };

  const statusColor = (status: Region['status']) => {
    switch (status) {
      case 'online': return 'text-emerald-400';
      case 'degraded': return 'text-amber-400';
      case 'offline': return 'text-red-400';
      case 'maintenance': return 'text-blue-400';
    }
  };

  const statusLabel = (status: Region['status']) => {
    switch (status) {
      case 'online': return '在线';
      case 'degraded': return '降级';
      case 'offline': return '离线';
      case 'maintenance': return '维护';
    }
  };

  const statusBg = (status: Region['status']) => {
    switch (status) {
      case 'online': return 'bg-emerald-400/10 border-emerald-800';
      case 'degraded': return 'bg-amber-400/10 border-amber-800';
      case 'offline': return 'bg-red-400/10 border-red-800';
      case 'maintenance': return 'bg-blue-400/10 border-blue-800';
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载区域数据中...</div>;

  return (
    <div className="space-y-4">
      {/* Sub-tab navigation */}
      <div className="flex items-center justify-between">
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setSubTab('map')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'map' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🗺️ 区域地图
          </button>
          <button
            onClick={() => setSubTab('recommend')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'recommend' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🤖 智能推荐
          </button>
          <button
            onClick={() => setSubTab('policies')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'policies' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            📋 调度策略
          </button>
          <button
            onClick={() => setSubTab('quotas')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'quotas' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            📊 跨区域配额
          </button>
        </div>
        <div className="text-xs text-slate-500">
          {subTab === 'map' && '多区域资源分布与网络拓扑'}
          {subTab === 'recommend' && '基于AI的智能区域推荐'}
          {subTab === 'policies' && '调度策略配置与管理'}
          {subTab === 'quotas' && '跨区域资源配额管理'}
        </div>
      </div>

      {/* ─── Map / List Tab ─── */}
      {subTab === 'map' && (
        <div className="space-y-4">
          {/* SVG Region Connection Map */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <h3 className="text-sm font-medium text-white mb-4">🌐 区域网络拓扑</h3>
            <svg viewBox="0 0 800 400" className="w-full h-64 bg-slate-950 rounded-lg">
              {/* Connection lines */}
              {regions.map((region, i) =>
                regions.slice(i + 1).map((other) => (
                  <line
                    key={`${region.id}-${other.id}`}
                    x1={region.coordinates.x}
                    y1={region.coordinates.y}
                    x2={other.coordinates.x}
                    y2={other.coordinates.y}
                    stroke="#334155"
                    strokeWidth="1.5"
                    strokeDasharray="4 4"
                  />
                ))
              )}
              {/* Region nodes */}
              {regions.map((region) => (
                <g
                  key={region.id}
                  onClick={() => setSelectedRegion(region)}
                  className="cursor-pointer"
                >
                  <circle
                    cx={region.coordinates.x}
                    cy={region.coordinates.y}
                    r={region.status === 'online' ? 18 : 14}
                    fill={
                      region.status === 'online'
                        ? '#065f46'
                        : region.status === 'degraded'
                        ? '#78350f'
                        : region.status === 'maintenance'
                        ? '#1e3a5f'
                        : '#7f1d1d'
                    }
                    stroke={
                      region.status === 'online'
                        ? '#34d399'
                        : region.status === 'degraded'
                        ? '#fbbf24'
                        : region.status === 'maintenance'
                        ? '#60a5fa'
                        : '#f87171'
                    }
                    strokeWidth="2"
                  />
                  <text
                    x={region.coordinates.x}
                    y={region.coordinates.y + 32}
                    textAnchor="middle"
                    fill="#94a3b8"
                    fontSize="11"
                  >
                    {region.name}
                  </text>
                  <text
                    x={region.coordinates.x}
                    y={region.coordinates.y + 4}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="10"
                    fontWeight="bold"
                  >
                    {region.gpuAvailable}
                  </text>
                </g>
              ))}
            </svg>
            <div className="flex items-center gap-4 mt-3 text-xs text-slate-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" /> 在线</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-400 inline-block" /> 降级</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-400 inline-block" /> 维护</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-400 inline-block" /> 离线</span>
            </div>
          </div>

          {/* Region Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {regions.map((region) => (
              <div
                key={region.id}
                onClick={() => setSelectedRegion(region)}
                className={`bg-slate-900 border rounded-xl p-4 cursor-pointer transition-all hover:border-cyan-700 ${statusBg(region.status)}`}
              >
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h4 className="text-white font-medium">{region.name}</h4>
                    <p className="text-xs text-slate-400">{region.country} · {region.city}</p>
                  </div>
                  <span className={`text-xs font-medium ${statusColor(region.status)}`}>
                    ● {statusLabel(region.status)}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500">GPU容量</span>
                    <p className="text-white font-medium">{region.gpuCapacity}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">可用</span>
                    <p className="text-emerald-400 font-medium">{region.gpuAvailable}</p>
                  </div>
                  <div>
                    <span className="text-slate-500">延迟</span>
                    <p className="text-white font-medium">{region.latency}ms</p>
                  </div>
                  <div>
                    <span className="text-slate-500">成本因子</span>
                    <p className="text-white font-medium">×{region.costFactor}</p>
                  </div>
                </div>
                {/* Utilization bar */}
                <div className="mt-3">
                  <div className="flex justify-between text-xs text-slate-500 mb-1">
                    <span>利用率</span>
                    <span>{region.gpuCapacity > 0 ? (((region.gpuCapacity - region.gpuAvailable) / region.gpuCapacity) * 100).toFixed(0) : 0}%</span>
                  </div>
                  <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 rounded-full"
                      style={{ width: `${region.gpuCapacity > 0 ? ((region.gpuCapacity - region.gpuAvailable) / region.gpuCapacity) * 100 : 0}%` }}
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Region Detail Panel */}
          {selectedRegion && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-sm font-medium text-white">📍 {selectedRegion.name} — 区域详情</h3>
                <button
                  onClick={() => setSelectedRegion(null)}
                  className="text-xs text-slate-500 hover:text-white"
                >
                  ✕ 关闭
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* GPU Distribution */}
                <div>
                  <h4 className="text-xs text-slate-400 mb-2">GPU 分布</h4>
                  <div className="space-y-2">
                    {selectedRegion.gpuDistribution.map((gpu, i) => (
                      <div key={i} className="flex items-center justify-between text-xs">
                        <span className="text-slate-300">{gpu.model}</span>
                        <span className="text-cyan-400 font-medium">{gpu.count} 卡</span>
                      </div>
                    ))}
                  </div>
                </div>
                {/* Nodes & Jobs */}
                <div>
                  <h4 className="text-xs text-slate-400 mb-2">节点与作业</h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-300">节点数</span>
                      <span className="text-white font-medium">{selectedRegion.nodeCount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">活跃作业</span>
                      <span className="text-amber-400 font-medium">{selectedRegion.activeJobs}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">每节点GPU</span>
                      <span className="text-white font-medium">
                        {selectedRegion.nodeCount > 0 ? (selectedRegion.gpuCapacity / selectedRegion.nodeCount).toFixed(1) : 0}
                      </span>
                    </div>
                  </div>
                </div>
                {/* Cost & Latency */}
                <div>
                  <h4 className="text-xs text-slate-400 mb-2">成本与延迟</h4>
                  <div className="space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-300">网络延迟</span>
                      <span className="text-white font-medium">{selectedRegion.latency}ms</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">成本因子</span>
                      <span className="text-white font-medium">×{selectedRegion.costFactor}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-300">状态</span>
                      <span className={`font-medium ${statusColor(selectedRegion.status)}`}>
                        {statusLabel(selectedRegion.status)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Recommend Tab ─── */}
      {subTab === 'recommend' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <h3 className="text-sm font-medium text-white mb-4">🤖 智能区域推荐</h3>
            <p className="text-xs text-slate-400 mb-4">
              输入您的资源需求，系统将根据当前区域状态、延迟和成本为您推荐最优部署区域。
            </p>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="text-xs text-slate-400 block mb-1">GPU 数量</label>
                <input
                  type="number"
                  min={1}
                  value={recGpuCount}
                  onChange={(e) => setRecGpuCount(Number(e.target.value))}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">GPU 型号</label>
                <select
                  value={recGpuModel}
                  onChange={(e) => setRecGpuModel(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                >
                  <option value="A100-80G">A100-80G</option>
                  <option value="A100-40G">A100-40G</option>
                  <option value="H100-80G">H100-80G</option>
                  <option value="V100-32G">V100-32G</option>
                  <option value="RTX-4090">RTX 4090</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 block mb-1">优先级</label>
                <select
                  value={recPriority}
                  onChange={(e) => setRecPriority(e.target.value as typeof recPriority)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                >
                  <option value="latency">最低延迟</option>
                  <option value="cost">最低成本</option>
                  <option value="availability">最大可用量</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  onClick={fetchRecommendations}
                  disabled={recLoading}
                  className="w-full bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-700 text-white text-sm font-medium rounded-lg px-4 py-2 transition-colors"
                >
                  {recLoading ? '分析中...' : '🔍 获取推荐'}
                </button>
              </div>
            </div>
          </div>

          {/* Recommendation Results */}
          {recommendations.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
              <h3 className="text-sm font-medium text-white mb-4">🏆 推荐结果</h3>
              <div className="space-y-3">
                {recommendations.map((rec, i) => (
                  <div
                    key={rec.regionId}
                    className={`flex items-center justify-between p-4 rounded-lg border ${
                      i === 0
                        ? 'bg-cyan-900/20 border-cyan-800'
                        : 'bg-slate-800/50 border-slate-700'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-lg font-bold text-slate-500">#{i + 1}</span>
                      <div>
                        <p className="text-white font-medium">{rec.regionName}</p>
                        <p className="text-xs text-slate-400">{rec.reason}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-6 text-xs">
                      <div className="text-center">
                        <p className="text-slate-500">评分</p>
                        <p className="text-cyan-400 font-bold text-sm">{rec.score.toFixed(1)}</p>
                      </div>
                      <div className="text-center">
                        <p className="text-slate-500">延迟</p>
                        <p className="text-white font-medium">{rec.estimatedLatency}ms</p>
                      </div>
                      <div className="text-center">
                        <p className="text-slate-500">成本</p>
                        <p className="text-white font-medium">${rec.estimatedCost}/h</p>
                      </div>
                      {i === 0 && (
                        <span className="bg-cyan-600 text-white text-xs px-2 py-1 rounded">推荐</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Policies Tab ─── */}
      {subTab === 'policies' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-white">📋 调度策略管理</h3>
              <button
                onClick={() => {
                  setEditingPolicy({ id: '', name: '', priorityRegions: [], failoverEnabled: true, loadBalanceStrategy: 'least-loaded', enabled: true });
                  setPolicyForm({ name: '', priorityRegions: '', failoverEnabled: true, loadBalanceStrategy: 'least-loaded' });
                }}
                className="bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium rounded-lg px-3 py-1.5 transition-colors"
              >
                + 新建策略
              </button>
            </div>

            {/* Policy List */}
            <div className="space-y-3">
              {policies.map((policy) => (
                <div
                  key={policy.id}
                  className="bg-slate-800/50 border border-slate-700 rounded-lg p-4"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className={`w-2 h-2 rounded-full ${policy.enabled ? 'bg-emerald-400' : 'bg-slate-500'}`} />
                      <div>
                        <p className="text-white text-sm font-medium">{policy.name}</p>
                        <p className="text-xs text-slate-400">
                          优先区域: {policy.priorityRegions.join(', ') || '无'} · 故障转移: {policy.failoverEnabled ? '启用' : '禁用'} · 策略: {policy.loadBalanceStrategy}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => {
                          setEditingPolicy(policy);
                          setPolicyForm({
                            name: policy.name,
                            priorityRegions: policy.priorityRegions.join(', '),
                            failoverEnabled: policy.failoverEnabled,
                            loadBalanceStrategy: policy.loadBalanceStrategy,
                          });
                        }}
                        className="text-xs text-cyan-400 hover:text-cyan-300"
                      >
                        编辑
                      </button>
                      <button
                        onClick={async () => {
                          try {
                            await fetch(`/api/v1/regions/policies/${policy.id}`, { method: 'DELETE' });
                            fetchData();
                          } catch (e) {
                            console.error(e);
                          }
                        }}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        删除
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {policies.length === 0 && (
                <p className="text-center text-sm text-slate-500 py-8">暂无调度策略，点击"新建策略"开始配置</p>
              )}
            </div>
          </div>

          {/* Policy Edit Form */}
          {editingPolicy && (
            <div className="bg-slate-900 border border-cyan-800 rounded-xl p-6">
              <h3 className="text-sm font-medium text-white mb-4">
                {editingPolicy.id ? '✏️ 编辑策略' : '➕ 新建策略'}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs text-slate-400 block mb-1">策略名称</label>
                  <input
                    type="text"
                    value={policyForm.name}
                    onChange={(e) => setPolicyForm({ ...policyForm, name: e.target.value })}
                    placeholder="例如: 训练作业优先策略"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">优先区域 (逗号分隔)</label>
                  <input
                    type="text"
                    value={policyForm.priorityRegions}
                    onChange={(e) => setPolicyForm({ ...policyForm, priorityRegions: e.target.value })}
                    placeholder="例如: cn-east-1, us-west-2"
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">负载均衡策略</label>
                  <select
                    value={policyForm.loadBalanceStrategy}
                    onChange={(e) => setPolicyForm({ ...policyForm, loadBalanceStrategy: e.target.value as SchedulePolicy['loadBalanceStrategy'] })}
                    className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-cyan-600"
                  >
                    <option value="round-robin">轮询 (Round Robin)</option>
                    <option value="least-loaded">最小负载 (Least Loaded)</option>
                    <option value="cost-optimized">成本优化 (Cost Optimized)</option>
                    <option value="latency-optimized">延迟优化 (Latency Optimized)</option>
                  </select>
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={policyForm.failoverEnabled}
                      onChange={(e) => setPolicyForm({ ...policyForm, failoverEnabled: e.target.checked })}
                      className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-cyan-600 focus:ring-cyan-600"
                    />
                    <span className="text-sm text-slate-300">启用故障转移</span>
                  </label>
                </div>
              </div>
              <div className="flex items-center gap-3 mt-4">
                <button
                  onClick={savePolicy}
                  disabled={!policyForm.name}
                  className="bg-cyan-600 hover:bg-cyan-700 disabled:bg-slate-700 text-white text-sm font-medium rounded-lg px-4 py-2 transition-colors"
                >
                  保存策略
                </button>
                <button
                  onClick={() => {
                    setEditingPolicy(null);
                    setPolicyForm({ name: '', priorityRegions: '', failoverEnabled: true, loadBalanceStrategy: 'least-loaded' });
                  }}
                  className="text-sm text-slate-400 hover:text-white transition-colors"
                >
                  取消
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ─── Quotas Tab ─── */}
      {subTab === 'quotas' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">📊 跨区域配额配置</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-slate-400 border-b border-slate-800">
                  <th className="pb-3 pr-4">区域</th>
                  <th className="pb-3 pr-4">GPU 配额</th>
                  <th className="pb-3 pr-4">GPU 使用</th>
                  <th className="pb-3 pr-4">作业配额</th>
                  <th className="pb-3 pr-4">作业使用</th>
                  <th className="pb-3 pr-4">存储配额 (GB)</th>
                  <th className="pb-3 pr-4">存储使用 (GB)</th>
                  <th className="pb-3">使用率</th>
                </tr>
              </thead>
              <tbody>
                {quotas.map((quota) => {
                  const gpuUsage = quota.maxGpus > 0 ? (quota.usedGpus / quota.maxGpus) * 100 : 0;
                  const jobUsage = quota.maxJobs > 0 ? (quota.usedJobs / quota.maxJobs) * 100 : 0;
                  const storageUsage = quota.maxStorageGb > 0 ? (quota.usedStorageGb / quota.maxStorageGb) * 100 : 0;
                  const avgUsage = (gpuUsage + jobUsage + storageUsage) / 3;
                  return (
                    <tr key={quota.regionId} className="border-b border-slate-800/50">
                      <td className="py-3 pr-4 text-white font-medium">{quota.regionName}</td>
                      <td className="py-3 pr-4 text-slate-300">{quota.maxGpus}</td>
                      <td className="py-3 pr-4">
                        <span className={gpuUsage > 80 ? 'text-red-400' : gpuUsage > 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {quota.usedGpus}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{quota.maxJobs}</td>
                      <td className="py-3 pr-4">
                        <span className={jobUsage > 80 ? 'text-red-400' : jobUsage > 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {quota.usedJobs}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-slate-300">{quota.maxStorageGb.toLocaleString()}</td>
                      <td className="py-3 pr-4">
                        <span className={storageUsage > 80 ? 'text-red-400' : storageUsage > 60 ? 'text-amber-400' : 'text-emerald-400'}>
                          {quota.usedStorageGb.toLocaleString()}
                        </span>
                      </td>
                      <td className="py-3">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                avgUsage > 80 ? 'bg-red-500' : avgUsage > 60 ? 'bg-amber-500' : 'bg-emerald-500'
                              }`}
                              style={{ width: `${Math.min(avgUsage, 100)}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-400">{avgUsage.toFixed(0)}%</span>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {quotas.length === 0 && (
              <p className="text-center text-sm text-slate-500 py-8">暂无配额数据</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
