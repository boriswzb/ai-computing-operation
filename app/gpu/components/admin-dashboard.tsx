'use client';

import { useState, useEffect, useCallback } from 'react';

// 迷你趋势图
function MiniTrend({ data, color = '#06b6d4', height = 40 }: { data: number[]; color?: string; height?: number }) {
  if (!data || data.length < 2) return <div style={{ height }} className="flex items-center justify-center text-xs text-slate-600">暂无数据</div>;
  const max = Math.max(...data, 1);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const width = 100 / (data.length - 1);

  const points = data.map((v, i) => {
    const x = i * width;
    const y = height - ((v - min) / range) * (height - 4);
    return `${x},${y}`;
  }).join(' ');

  const areaPoints = `0,${height} ${points} ${100},${height}`;

  return (
    <svg viewBox={`0 0 100 ${height}`} className="w-full" style={{ height }} preserveAspectRatio="none">
      <defs>
        <linearGradient id={`grad-${color.replace('#','')}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.3" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={areaPoints} fill={`url(#grad-${color.replace('#','')})`} />
      <polyline points={points} fill="none" stroke={color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// 告警级别标识
function AlertBadge({ severity, count }: { severity: string; count: number }) {
  const config: Record<string, { color: string; bg: string; label: string }> = {
    critical: { color: 'text-red-300', bg: 'bg-red-900/50 border-red-800', label: '严重' },
    warning: { color: 'text-amber-300', bg: 'bg-amber-900/50 border-amber-800', label: '警告' },
    info: { color: 'text-blue-300', bg: 'bg-blue-900/50 border-blue-800', label: '信息' },
  };
  const c = config[severity] || config.info;
  return (
    <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${c.bg}`}>
      <span className={`text-xs font-medium ${c.color}`}>{c.label}</span>
      <span className={`text-sm font-bold ${c.color}`}>{count}</span>
    </div>
  );
}

export default function AdminDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'alerts' | 'jobs'>('overview');

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/admin/overview');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error('Failed to fetch overview:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000); // 30秒自动刷新
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return <div className="text-center py-20 text-slate-400">暂无数据</div>;

  const gpu = data.infrastructure?.gpu || [0, 0, 0, 0, 0, 0, 0];
  const utilizationRate = gpu[0] > 0 ? ((gpu[1] / gpu[0]) * 100).toFixed(1) : '0';

  // 模拟趋势数据
  const gpuTrend = Array.from({ length: 24 }, (_, i) => 40 + Math.random() * 50);

  return (
    <div className="space-y-6">
      {/* 顶部Tab */}
      <div className="flex items-center gap-2">
        {[
          { id: 'overview', label: '📊 总览', desc: '平台运营概览' },
          { id: 'alerts', label: '🚨 告警', desc: '告警中心' },
          { id: 'jobs', label: '⚡ 任务', desc: '任务调度' },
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
        <div className="ml-auto text-xs text-slate-500">
          自动刷新: 30s | 最后更新: {new Date().toLocaleTimeString('zh-CN')}
        </div>
      </div>

      {activeTab === 'overview' && (
        <>
          {/* KPI卡片 */}
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
            <KpiCard label="GPU总数" value={gpu[0]} icon="🖥️" color="blue" trend={gpuTrend} />
            <KpiCard label="在线" value={gpu[1]} icon="✅" color="green" />
            <KpiCard label="利用率" value={`${data.operations?.avgUtilization || 0}%`} icon="⚡" color="cyan" />
            <KpiCard label="在线率" value={`${utilizationRate}%`} icon="📶" color="emerald" />
            <KpiCard label="活跃租户" value={data.tenants?.organizations?.[1] || 0} icon="👥" color="purple" />
            <KpiCard label="运行作业" value={data.jobs?.today?.[2] || 0} icon="🔄" color="amber" />
            <KpiCard label="推理端点" value={data.modelServices?.endpoints?.[1] || 0} icon="🧠" color="pink" />
            <KpiCard label="本月收入" value={`¥${(data.operations?.revenue || 0).toFixed(0)}`} icon="💰" color="yellow" />
          </div>

          {/* 基础设施 + 租户 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 基础设施 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                🖥️ 算力基础设施
                <span className="text-xs text-slate-500">按GPU型号</span>
              </h3>
              <div className="space-y-3">
                {(data.infrastructure?.byModel || []).map((model: any[], i: number) => (
                  <div key={i} className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs px-2 py-0.5 bg-slate-800 rounded text-slate-300">{model[0]}</span>
                      <span className="text-xs text-slate-500">{model[2]}GB</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-medium text-white">{model[1]} 卡</span>
                      <span className="text-xs text-emerald-400">{model[3]} 在线</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-4 pt-4 border-t border-slate-800 flex justify-between text-xs text-slate-400">
                <span>节点: {data.infrastructure?.nodes?.[0] || 0} (在线 {data.infrastructure?.nodes?.[1] || 0})</span>
                <span>总显存: {gpu[6] || 0}GB</span>
              </div>
            </div>

            {/* 租户概览 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                👥 租户概览
              </h3>
              <div className="grid grid-cols-2 gap-4">
                <StatBox label="组织总数" value={data.tenants?.organizations?.[0] || 0} />
                <StatBox label="活跃组织" value={data.tenants?.organizations?.[1] || 0} color="text-emerald-300" />
                <StatBox label="用户总数" value={data.tenants?.users?.[0] || 0} />
                <StatBox label="活跃用户" value={data.tenants?.users?.[1] || 0} color="text-emerald-300" />
              </div>
            </div>
          </div>

          {/* 模型服务 + 作业 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 模型服务 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                🧠 模型与算力服务
              </h3>
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-white">{data.modelServices?.models?.[1] || 0}</div>
                  <div className="text-xs text-slate-400">活跃模型</div>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-white">{data.modelServices?.endpoints?.[1] || 0}</div>
                  <div className="text-xs text-slate-400">推理端点</div>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-white">{((data.modelServices?.tokens?.[2] || 0) / 1000).toFixed(0)}K</div>
                  <div className="text-xs text-slate-400">今日Token</div>
                </div>
              </div>
              <div className="text-xs text-slate-500">
                今日请求: {(data.modelServices?.tokens?.[4] || 0).toLocaleString()} ·
                Token费用: ¥{(data.modelServices?.tokens?.[3] || 0).toFixed(4)}
              </div>
            </div>

            {/* 作业统计 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                ⚡ 作业统计（今日）
              </h3>
              <div className="grid grid-cols-5 gap-2">
                <JobStat label="总数" value={data.jobs?.today?.[0] || 0} color="text-white" />
                <JobStat label="排队" value={data.jobs?.today?.[1] || 0} color="text-slate-300" />
                <JobStat label="运行" value={data.jobs?.today?.[2] || 0} color="text-cyan-300" />
                <JobStat label="完成" value={data.jobs?.today?.[3] || 0} color="text-emerald-300" />
                <JobStat label="失败" value={data.jobs?.today?.[4] || 0} color="text-red-300" />
              </div>
              <div className="mt-4 text-xs text-slate-500">
                本月作业: {data.jobs?.month?.[0] || 0} · 本月费用: ¥{(data.jobs?.month?.[1] || 0).toFixed(2)}
              </div>
            </div>
          </div>

          {/* 告警 + SLA */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                ⚠️ 平台告警
              </h3>
              <div className="flex items-center gap-3">
                <AlertBadge severity="critical" count={data.operations?.alerts?.[1] || 0} />
                <AlertBadge severity="warning" count={data.operations?.alerts?.[2] || 0} />
              </div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-slate-300 mb-4 flex items-center gap-2">
                📋 SLA 合规
              </h3>
              <div className="flex items-center gap-4">
                <div className="flex-1 bg-slate-800/50 rounded-lg p-4 text-center">
                  <div className="text-2xl font-bold text-white">{data.operations?.slaViolations || 0}</div>
                  <div className="text-xs text-slate-400">本月违规</div>
                </div>
                <div className="flex-1 bg-emerald-900/20 border border-emerald-800/50 rounded-lg p-4 text-center">
                  <div className="text-2xl font-bold text-emerald-300">99.5%</div>
                  <div className="text-xs text-slate-400">目标可用率</div>
                </div>
              </div>
            </div>
          </div>
        </>
      )}

      {activeTab === 'alerts' && <AlertCenter />}
      {activeTab === 'jobs' && <JobCenter />}
    </div>
  );
}

// ============ 子组件 ============

function KpiCard({ label, value, icon, color, trend }: {
  label: string; value: string | number; icon: string; color: string; trend?: number[];
}) {
  const colorMap: Record<string, string> = {
    blue: 'from-blue-900/40 to-blue-950/40 border-blue-800',
    green: 'from-emerald-900/40 to-emerald-950/40 border-emerald-800',
    cyan: 'from-cyan-900/40 to-cyan-950/40 border-cyan-800',
    emerald: 'from-emerald-900/40 to-emerald-950/40 border-emerald-800',
    purple: 'from-purple-900/40 to-purple-950/40 border-purple-800',
    amber: 'from-amber-900/40 to-amber-950/40 border-amber-800',
    pink: 'from-pink-900/40 to-pink-950/40 border-pink-800',
    yellow: 'from-yellow-900/40 to-yellow-950/40 border-yellow-800',
  };

  return (
    <div className={`bg-gradient-to-br ${colorMap[color]} border rounded-lg p-3`}>
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-slate-400">{label}</span>
        <span className="text-sm">{icon}</span>
      </div>
      <div className="text-lg font-bold text-white">{value}</div>
      {trend && (
        <div className="mt-1">
          <MiniTrend data={trend} color={color === 'green' ? '#10b981' : color === 'cyan' ? '#06b6d4' : '#06b6d4'} height={24} />
        </div>
      )}
    </div>
  );
}

function StatBox({ label, value, color = 'text-white' }: { label: string; value: number; color?: string }) {
  return (
    <div className="bg-slate-800/50 rounded-lg p-4 text-center">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-slate-400 mt-1">{label}</div>
    </div>
  );
}

function JobStat({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="bg-slate-800/50 rounded-lg p-3 text-center">
      <div className={`text-lg font-bold ${color}`}>{value}</div>
      <div className="text-xs text-slate-400">{label}</div>
    </div>
  );
}

// 告警中心
function AlertCenter() {
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/alerts?status=unresolved');
      const json = await res.json();
      if (json.success) {
        const cols = json.columns || [];
        setAlerts((json.data || []).map((d: any[]) => {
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

  useEffect(() => { fetchAlerts(); }, [fetchAlerts]);

  const handleAction = async (action: string, ids: string[]) => {
    await fetch('/api/gpu/alerts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, alertIds: ids }),
    });
    fetchAlerts();
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-sm text-white">未解决告警</span>
          <span className="px-2 py-0.5 bg-red-900/50 text-red-300 text-xs rounded-full border border-red-800">
            {alerts.length} 条
          </span>
        </div>
        {alerts.length > 0 && (
          <button
            onClick={() => handleAction('acknowledge', alerts.map(a => a.id))}
            className="px-3 py-1.5 text-xs bg-slate-800 text-slate-300 hover:text-white rounded-lg"
          >
            全部确认
          </button>
        )}
      </div>
      <div className="space-y-2">
        {alerts.map((alert, i) => (
          <div key={i} className="bg-slate-900 border border-slate-800 rounded-lg p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className={`w-2 h-2 rounded-full ${
                alert.severity === 'critical' ? 'bg-red-500 animate-pulse' :
                alert.severity === 'warning' ? 'bg-amber-500' : 'bg-blue-500'
              }`} />
              <div>
                <div className="text-sm text-white">{alert.message}</div>
                <div className="text-xs text-slate-500">
                  {alert.gpu_name || alert.node_name || '平台级'} · {new Date(alert.created_at * 1000).toLocaleString('zh-CN')}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {alert.acknowledged === 0 && (
                <button onClick={() => handleAction('acknowledge', [alert.id])}
                  className="px-2 py-1 text-xs border border-slate-700 text-slate-400 hover:text-white rounded">
                  确认
                </button>
              )}
              <button onClick={() => handleAction('resolve', [alert.id])}
                className="px-2 py-1 text-xs bg-emerald-600 hover:bg-emerald-500 text-white rounded">
                解决
              </button>
            </div>
          </div>
        ))}
        {alerts.length === 0 && (
          <div className="text-center py-10 text-slate-500">
            <div className="text-4xl mb-2">✅</div>
            <div>暂无未解决告警</div>
          </div>
        )}
      </div>
    </div>
  );
}

// 任务中心
function JobCenter() {
  const [jobs, setJobs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchJobs = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/jobs');
      const json = await res.json();
      if (json.success) {
        const cols = json.columns || [];
        setJobs((json.data || []).map((d: any[]) => {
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

  useEffect(() => { fetchJobs(); }, [fetchJobs]);

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  const statusColors: Record<string, string> = {
    running: 'bg-cyan-900/50 text-cyan-300 border-cyan-800',
    queued: 'bg-slate-800 text-slate-400 border-slate-700',
    completed: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    failed: 'bg-red-900/50 text-red-300 border-red-800',
    paused: 'bg-amber-900/50 text-amber-300 border-amber-800',
    cancelled: 'bg-slate-800 text-slate-500 border-slate-700',
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        {['all', 'running', 'queued', 'completed', 'failed'].map(status => (
          <span key={status} className="text-xs text-slate-400">
            {status === 'all' ? '全部' : status === 'running' ? '运行中' : status === 'queued' ? '排队' : status === 'completed' ? '完成' : '失败'}:
            <span className="text-white ml-1">{status === 'all' ? jobs.length : jobs.filter(j => j.status === status).length}</span>
          </span>
        ))}
      </div>
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-800/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs text-slate-400">任务名称</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">用户</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">类型</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">GPU</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">进度</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">费用</th>
            </tr>
          </thead>
          <tbody>
            {jobs.slice(0, 20).map((job, i) => (
              <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                <td className="px-4 py-3 text-white">{job.name}</td>
                <td className="px-4 py-3 text-slate-400">{job.username || job.user_id}</td>
                <td className="px-4 py-3 text-slate-400">{job.type}</td>
                <td className="px-4 py-3 text-cyan-300">{job.gpu_count}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                      <div className="h-full bg-cyan-500 rounded-full" style={{ width: `${job.progress || 0}%` }} />
                    </div>
                    <span className="text-xs text-slate-400">{(job.progress || 0).toFixed(0)}%</span>
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 text-xs rounded border ${statusColors[job.status] || statusColors.queued}`}>
                    {job.status === 'running' ? '运行中' : job.status === 'queued' ? '排队' : job.status === 'completed' ? '完成' : job.status === 'failed' ? '失败' : job.status}
                  </span>
                </td>
                <td className="px-4 py-3 text-amber-300">¥{(job.cost || 0).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
