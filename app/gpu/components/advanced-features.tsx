'use client';

import { useState, useEffect, useCallback } from 'react';

// ==================== Spot 竞价实例 ====================
function SpotInstances() {
  const [spots, setSpots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');

  const fetchSpots = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/spot');
      const json = await res.json();
      if (json.success) setSpots(json.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchSpots(); }, [fetchSpots]);

  const handleClaim = async (instanceId: string) => {
    try {
      const res = await fetch('/api/gpu/spot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claim', userId: 'usr_admin', instanceId }),
      });
      const json = await res.json();
      if (json.success) {
        setMessage(json.data.message);
        fetchSpots();
      } else {
        setMessage(json.error);
      }
    } catch (e) { setMessage('操作失败'); }
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      {message && <div className="bg-emerald-900/30 border border-emerald-700 rounded-lg p-3 text-sm text-emerald-300">{message}</div>}
      <div className="bg-amber-900/20 border border-amber-800 rounded-lg p-4 text-sm text-amber-300">
        ⚡ Spot 竞价实例可节省 50-70% 成本。实例可能被回收（提前 2 分钟通知），请确保启用检查点保存。
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {spots.map(spot => (
          <div key={spot.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-white">{spot.gpu_model}</span>
              <span className="text-xs px-2 py-0.5 bg-emerald-900 text-emerald-400 rounded">省{spot.discount_percent}%</span>
            </div>
            <div className="flex items-baseline gap-2 mb-2">
              <span className="text-xl font-bold text-amber-400">¥{spot.spot_price}/时</span>
              <span className="text-sm text-slate-500 line-through">¥{spot.on_demand_price}/时</span>
            </div>
            <div className="text-xs text-slate-400 mb-3">
              最长 {spot.max_duration_hours} 小时 · {spot.node_name} · {spot.rack_location}
            </div>
            <button
              onClick={() => handleClaim(spot.id)}
              className="w-full px-3 py-2 text-sm bg-amber-600 hover:bg-amber-500 text-white rounded-lg"
            >
              立即领取
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== 自动扩缩容 ====================
function AutoScaling() {
  const [policies, setPolicies] = useState<any[]>([]);
  const [endpoints, setEndpoints] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ endpoint_id: '', name: '', min_replicas: 0, max_replicas: 10, metric: 'requests_per_second', target_value: 100 });

  const fetchData = useCallback(async () => {
    try {
      const [polRes, epRes] = await Promise.all([
        fetch('/api/gpu/autoscaling'),
        fetch('/api/gpu/endpoints'),
      ]);
      const pol = await polRes.json();
      const ep = await epRes.json();
      if (pol.success) setPolicies(pol.data);
      if (ep.success) setEndpoints(ep.data || []);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreate = async () => {
    await fetch('/api/gpu/autoscaling', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    setShowForm(false);
    fetchData();
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-white">扩缩容策略 ({policies.length})</h3>
        <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">+ 创建策略</button>
      </div>

      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <select value={form.endpoint_id} onChange={e => setForm({ ...form, endpoint_id: e.target.value })} className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
            <option value="">选择端点</option>
            {endpoints.map((ep: any) => <option key={ep.id} value={ep.id}>{ep.name}</option>)}
          </select>
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="策略名称" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="serverless-mode"
              checked={form.min_replicas === 0}
              onChange={e => setForm({ ...form, min_replicas: e.target.checked ? 0 : 1 })}
              className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-cyan-600 focus:ring-cyan-500"
            />
            <label htmlFor="serverless-mode" className="text-sm text-slate-300">Serverless 模式（缩到零）</label>
          </div>
          {form.min_replicas === 0 && (
            <div className="bg-violet-900/20 border border-violet-800 rounded-lg p-3 text-xs text-violet-300">
              💤 min_replicas=0 时，空闲时自动缩到零节省成本。首个请求到达时有冷启动延迟（约 10-30 秒）。
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <input type="number" value={form.min_replicas} onChange={e => setForm({ ...form, min_replicas: +e.target.value })} placeholder="最小副本" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" min={0} />
            <input type="number" value={form.max_replicas} onChange={e => setForm({ ...form, max_replicas: +e.target.value })} placeholder="最大副本" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <select value={form.metric} onChange={e => setForm({ ...form, metric: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="requests_per_second">请求/秒</option>
              <option value="gpu_utilization">GPU利用率</option>
              <option value="queue_depth">队列深度</option>
              <option value="latency_p99">P99延迟</option>
            </select>
            <input type="number" value={form.target_value} onChange={e => setForm({ ...form, target_value: +e.target.value })} placeholder="目标值" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          </div>
          <button onClick={handleCreate} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg">创建</button>
        </div>
      )}

      <div className="space-y-3">
        {policies.map(pol => (
          <div key={pol.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white flex items-center gap-2">
                  {pol.name}
                  {pol.min_replicas === 0 && (
                    <span className="text-xs px-2 py-0.5 bg-violet-900/50 text-violet-300 border border-violet-700 rounded">💤 Serverless</span>
                  )}
                </div>
                <div className="text-xs text-slate-400">{pol.endpoint_name} · {pol.model_name}</div>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded ${pol.status === 'active' ? 'bg-emerald-900 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>{pol.status}</span>
            </div>
            <div className="mt-2 grid grid-cols-5 gap-2 text-xs text-slate-400">
              <div>副本: {pol.min_replicas}-{pol.max_replicas}</div>
              <div>当前: {pol.current_replicas ?? '—'}</div>
              <div>指标: {pol.metric}</div>
              <div>目标: {pol.target_value}</div>
              <div>冷却: {pol.scale_up_cooldown}s/{pol.scale_down_cooldown}s</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== 持久化存储 ====================
function StorageVolumes() {
  const [volumes, setVolumes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', size_gb: 100, volume_type: 'ssd', region: 'cn-north-1' });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/storage?userId=usr_admin');
      const json = await res.json();
      if (json.success) setVolumes(json.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreate = async () => {
    await fetch('/api/gpu/storage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, userId: 'usr_admin' }),
    });
    setShowForm(false);
    fetchData();
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-white">存储卷 ({volumes.length})</h3>
        <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">+ 创建卷</button>
      </div>

      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="卷名称" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          <div className="grid grid-cols-3 gap-3">
            <input type="number" value={form.size_gb} onChange={e => setForm({ ...form, size_gb: +e.target.value })} placeholder="容量(GB)" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            <select value={form.volume_type} onChange={e => setForm({ ...form, volume_type: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="ssd">SSD</option>
              <option value="hdd">HDD</option>
              <option value="nvme">NVMe</option>
            </select>
            <select value={form.region} onChange={e => setForm({ ...form, region: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="cn-north-1">华北-1</option>
              <option value="cn-east-1">华东-1</option>
              <option value="cn-south-1">华南-1</option>
            </select>
          </div>
          <button onClick={handleCreate} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg">创建</button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {volumes.map(vol => (
          <div key={vol.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium text-white">{vol.name}</span>
              <span className={`text-xs px-2 py-0.5 rounded ${vol.status === 'active' ? 'bg-emerald-900 text-emerald-400' : 'bg-blue-900 text-blue-400'}`}>{vol.status}</span>
            </div>
            <div className="text-xs text-slate-400">
              <div>{vol.size_gb} GB · {vol.volume_type.toUpperCase()} · {vol.region}</div>
              <div>已用: {vol.used_gb.toFixed(1)} GB ({(vol.used_gb / vol.size_gb * 100).toFixed(0)}%)</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== 定时任务 ====================
function ScheduledJobs() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', type: 'training', cron_expression: '0 2 * * *', command: '', gpu_count: 1, gpu_model: '' });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/scheduled?userId=usr_admin');
      const json = await res.json();
      if (json.success) setJobs(json.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreate = async () => {
    await fetch('/api/gpu/scheduled', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, userId: 'usr_admin' }),
    });
    setShowForm(false);
    fetchData();
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-white">定时任务 ({jobs.length})</h3>
        <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">+ 创建任务</button>
      </div>

      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="任务名称" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="training">训练</option>
              <option value="inference">推理</option>
              <option value="data_processing">数据处理</option>
              <option value="backup">备份</option>
              <option value="custom">自定义</option>
            </select>
            <input value={form.cron_expression} onChange={e => setForm({ ...form, cron_expression: e.target.value })} placeholder="Cron 表达式" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white font-mono" />
          </div>
          <input value={form.command} onChange={e => setForm({ ...form, command: e.target.value })} placeholder="命令（可选）" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          <div className="grid grid-cols-2 gap-3">
            <input type="number" value={form.gpu_count} onChange={e => setForm({ ...form, gpu_count: +e.target.value })} placeholder="GPU数量" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            <input value={form.gpu_model} onChange={e => setForm({ ...form, gpu_model: e.target.value })} placeholder="GPU型号（可选）" className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          </div>
          <button onClick={handleCreate} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg">创建</button>
        </div>
      )}

      <div className="space-y-3">
        {jobs.map(job => (
          <div key={job.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-sm font-medium text-white">{job.name}</div>
                <div className="text-xs text-slate-400">{job.type} · {job.cron_expression} · {job.gpu_count}x {job.gpu_model || '任意'}</div>
              </div>
              <span className={`text-xs px-2 py-0.5 rounded ${job.status === 'active' ? 'bg-emerald-900 text-emerald-400' : 'bg-slate-800 text-slate-400'}`}>{job.status}</span>
            </div>
            <div className="mt-1 text-xs text-slate-500">运行 {job.run_count} 次 · 成功 {job.success_count} 次</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ==================== 成本分析 ====================
function CostAnalysis() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/cost-analysis');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="text-center py-10 text-slate-400">分析中...</div>;

  return (
    <div className="space-y-4">
      {/* 优化建议 */}
      <div className="bg-emerald-900/20 border border-emerald-800 rounded-xl p-4">
        <h4 className="text-sm font-medium text-emerald-300 mb-2">💡 成本优化建议</h4>
        <div className="space-y-1">
          {data?.recommendations?.map((rec: string, i: number) => (
            <div key={i} className="text-xs text-emerald-400">• {rec}</div>
          ))}
        </div>
      </div>

      {/* 按 GPU 型号统计 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <h4 className="text-sm font-medium text-white mb-3">按 GPU 型号</h4>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="pb-2">型号</th>
                <th className="pb-2">费用</th>
                <th className="pb-2">时长</th>
                <th className="pb-2">任务数</th>
              </tr>
            </thead>
            <tbody>
              {data?.byGpuModel?.map((row: any, i: number) => (
                <tr key={i} className="border-b border-slate-800/50">
                  <td className="py-2 text-white">{row[0]}</td>
                  <td className="py-2 text-amber-300">¥{(row[1] || 0).toFixed(2)}</td>
                  <td className="py-2 text-slate-300">{(row[2] || 0).toFixed(1)}h</td>
                  <td className="py-2 text-slate-300">{row[3] || 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 闲置资源 */}
      {data?.idleResources?.length > 0 && (
        <div className="bg-red-900/20 border border-red-800 rounded-xl p-4">
          <h4 className="text-sm font-medium text-red-300 mb-2">⚠️ 闲置资源（利用率 &lt; 10%）</h4>
          <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
            {data.idleResources.map((r: any, i: number) => (
              <div key={i} className="bg-slate-800 rounded-lg p-2 text-xs">
                <div className="text-white">{r[1]}</div>
                <div className="text-slate-400">{r[2]} · 利用率: {(r[3] || 0).toFixed(1)}%</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ==================== 模型市场 ====================
function ModelMarketplace() {
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', description: '', model_type: 'llm', pricing_type: 'free', price_per_call: 0, price_per_token: 0, price_fixed: 0 });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/marketplace');
      const json = await res.json();
      if (json.success) setModels(json.data);
    } catch (e) { console.error(e); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handlePublish = async () => {
    await fetch('/api/gpu/marketplace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...form, userId: 'usr_admin' }),
    });
    setShowForm(false);
    fetchData();
  };

  const handlePurchase = async (modelId: string) => {
    await fetch('/api/gpu/marketplace', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'purchase', userId: 'usr_admin', modelId }),
    });
    fetchData();
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-medium text-white">模型市场 ({models.length})</h3>
        <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">+ 发布模型</button>
      </div>

      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
          <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="模型名称" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          <textarea value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="描述" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" rows={2} />
          <div className="grid grid-cols-2 gap-3">
            <select value={form.model_type} onChange={e => setForm({ ...form, model_type: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="llm">LLM</option>
              <option value="embedding">嵌入</option>
              <option value="image">图像</option>
              <option value="audio">音频</option>
              <option value="code">代码</option>
            </select>
            <select value={form.pricing_type} onChange={e => setForm({ ...form, pricing_type: e.target.value })} className="px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
              <option value="free">免费</option>
              <option value="per_call">按次</option>
              <option value="per_token">按Token</option>
              <option value="fixed">固定价格</option>
            </select>
          </div>
          {form.pricing_type !== 'free' && (
            <input type="number" value={form.price_per_token || form.price_per_call || form.price_fixed} onChange={e => {
              const v = +e.target.value;
              const update = form.pricing_type === 'per_token' ? { price_per_token: v } : form.pricing_type === 'per_call' ? { price_per_call: v } : { price_fixed: v };
              setForm({ ...form, ...update });
            }} placeholder="价格" className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          )}
          <button onClick={handlePublish} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg">提交审核</button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {models.length === 0 ? (
          <div className="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
            <div className="text-4xl mb-3">🏪</div>
            <div>市场暂无模型，成为第一个发布者</div>
          </div>
        ) : (
          models.map(m => (
            <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-medium text-white">{m.name}</span>
                <span className="text-xs text-slate-400">{m.model_type}</span>
              </div>
              <p className="text-xs text-slate-400 mb-2">{m.description}</p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500">by {m.creator_name} · ⭐{m.rating.toFixed(1)} · 📥{m.downloads}</span>
                <button onClick={() => handlePurchase(m.id)} className="px-3 py-1 text-xs bg-cyan-600 text-white rounded">
                  {m.pricing_type === 'free' ? '免费获取' : `购买 ¥${m.price_fixed || m.price_per_call || m.price_per_token}`}
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

// ==================== 主组件 ====================
export default function AdvancedFeatures() {
  const [activeTab, setActiveTab] = useState<'spot' | 'autoscaling' | 'storage' | 'scheduled' | 'cost' | 'marketplace'>('spot');

  const tabs = [
    { id: 'spot', label: '⚡ Spot 竞价' },
    { id: 'autoscaling', label: '📐 自动扩缩' },
    { id: 'storage', label: '💾 存储卷' },
    { id: 'scheduled', label: '⏰ 定时任务' },
    { id: 'cost', label: '📊 成本分析' },
    { id: 'marketplace', label: '🏪 模型市场' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 overflow-x-auto">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 text-sm rounded-lg whitespace-nowrap transition-colors ${
              activeTab === t.id ? 'bg-cyan-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === 'spot' && <SpotInstances />}
      {activeTab === 'autoscaling' && <AutoScaling />}
      {activeTab === 'storage' && <StorageVolumes />}
      {activeTab === 'scheduled' && <ScheduledJobs />}
      {activeTab === 'cost' && <CostAnalysis />}
      {activeTab === 'marketplace' && <ModelMarketplace />}
    </div>
  );
}
