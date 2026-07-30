'use client';

import { useState, useEffect, useCallback } from 'react';

// ============ 图形组件 ============

// 圆形仪表盘
function GaugeChart({ value, max, label, unit, color = '#06b6d4', size = 120 }: {
  value: number; max: number; label: string; unit?: string; color?: string; size?: number;
}) {
  const percentage = max > 0 ? (value / max) * 100 : 0;
  const radius = (size - 12) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percentage / 100) * circumference * 0.75;
  const angle = (percentage / 100) * 270;

  return (
    <div className="flex flex-col items-center">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        {/* 背景圆弧 */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke="#1e293b" strokeWidth="8"
          strokeDasharray={`${circumference * 0.75} ${circumference * 0.25}`}
          strokeDashoffset={0}
          strokeLinecap="round"
          transform={`rotate(135 ${size / 2} ${size / 2})`}
        />
        {/* 数值圆弧 */}
        <circle
          cx={size / 2} cy={size / 2} r={radius}
          fill="none" stroke={color} strokeWidth="8"
          strokeDasharray={`${circumference * 0.75} ${circumference * 0.25}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          transform={`rotate(135 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.8s ease-out' }}
        />
        {/* 中心文字 */}
        <text x={size / 2} y={size / 2 - 5} textAnchor="middle" fill="#fff" fontSize="20" fontWeight="bold">
          {value.toFixed(0)}
        </text>
        <text x={size / 2} y={size / 2 + 12} textAnchor="middle" fill="#94a3b8" fontSize="10">
          {unit || ''}
        </text>
      </svg>
      <div className="text-xs text-slate-400 mt-1">{label}</div>
    </div>
  );
}

// 横向条形图
function HorizontalBar({ value, max, label, color = '#06b6d4', showPercent = true }: {
  value: number; max: number; label: string; color?: string; showPercent?: boolean;
}) {
  const percent = max > 0 ? (value / max) * 100 : 0;
  return (
    <div className="flex items-center gap-3">
      <div className="w-20 text-xs text-slate-400 text-right truncate">{label}</div>
      <div className="flex-1 h-4 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-700"
          style={{ width: `${Math.min(percent, 100)}%`, background: `linear-gradient(90deg, ${color}88, ${color})` }}
        />
      </div>
      <div className="w-16 text-xs text-slate-300 text-right">
        {value}{showPercent ? ` (${percent.toFixed(0)}%)` : ''}
      </div>
    </div>
  );
}

// 状态指示灯
function StatusLight({ status, pulse = true }: { status: 'online' | 'offline' | 'warning' | 'critical'; pulse?: boolean }) {
  const colors = {
    online: '#10b981',
    offline: '#64748b',
    warning: '#f59e0b',
    critical: '#ef4444',
  };
  return (
    <div className="relative">
      <div
        className="w-3 h-3 rounded-full"
        style={{ backgroundColor: colors[status], boxShadow: `0 0 8px ${colors[status]}` }}
      />
      {pulse === true && status === 'online' && (
        <div
          className="absolute inset-0 w-3 h-3 rounded-full animate-ping"
          style={{ backgroundColor: colors[status], opacity: 0.4 }}
        />
      )}
    </div>
  );
}

// 热力图单元格
function HeatCell({ value, max, label }: { value: number; max: number; label: string }) {
  const intensity = max > 0 ? value / max : 0;
  const getColor = (i: number) => {
    if (i > 0.8) return `rgba(239, 68, 68, ${0.3 + i * 0.7})`;
    if (i > 0.6) return `rgba(245, 158, 11, ${0.3 + i * 0.5})`;
    if (i > 0.3) return `rgba(6, 182, 212, ${0.3 + i * 0.5})`;
    return `rgba(16, 185, 129, ${0.2 + i * 0.5})`;
  };

  return (
    <div
      className="rounded-lg p-2 text-center cursor-pointer hover:scale-105 transition-transform border border-slate-700/50"
      style={{ backgroundColor: getColor(intensity) }}
      title={`${label}: ${(intensity * 100).toFixed(0)}%`}
    >
      <div className="text-xs text-white font-medium truncate">{label}</div>
      <div className="text-lg font-bold text-white">{(intensity * 100).toFixed(0)}%</div>
    </div>
  );
}

// 树形节点
function TreeNode({ label, value, children, level = 0, color = '#06b6d4', icon = '📦' }: {
  label: string; value?: string | number; children?: React.ReactNode; level?: number; color?: string; icon?: string;
}) {
  const [expanded, setExpanded] = useState(true);
  const hasChildren = !!children;

  return (
    <div style={{ marginLeft: level * 20 }}>
      <div
        className="flex items-center gap-2 py-1 px-2 rounded hover:bg-slate-800/50 cursor-pointer group"
        onClick={() => hasChildren && setExpanded(!expanded)}
      >
        {hasChildren && (
          <span className={`text-xs text-slate-500 transition-transform ${expanded ? 'rotate-90' : ''}`}>▶</span>
        )}
        <span className="text-sm">{icon}</span>
        <span className="text-sm text-white flex-1">{label}</span>
        {value !== undefined && (
          <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: `${color}33`, color }}>
            {value}
          </span>
        )}
      </div>
      {expanded && children && (
        <div className="border-l border-slate-700/50 ml-3 pl-1">
          {children}
        </div>
      )}
    </div>
  );
}

// ============ 主组件 ============
export default function VisualDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<'topology' | 'heatmap' | 'capacity'>('topology');

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/topology');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return null;

  // 构建层级数据
  const regionMap = new Map<string, any>();
  (data.vdcs || []).forEach((vdc: any[]) => {
    const region = vdc[3] || '未分配';
    const az = vdc[4] || '未分配';
    if (!regionMap.has(region)) {
      regionMap.set(region, { azs: new Map(), totalGpus: 0, totalNodes: 0, onlineGpus: 0 });
    }
    const r = regionMap.get(region);
    if (!r.azs.has(az)) {
      r.azs.set(az, { vdcs: [], totalGpus: 0, totalNodes: 0 });
    }
    const a = r.azs.get(az);
    a.vdcs.push(vdc);
    a.totalGpus += (vdc[13] || 0);
    a.totalNodes += (vdc[12] || 0);
    r.totalGpus += (vdc[13] || 0);
    r.totalNodes += (vdc[12] || 0);
  });

  // GPU型号分布
  const modelDist = new Map<string, number>();
  (data.rackNodes || []).forEach((node: any[]) => {
    const models = (node[18] || '').split(',');
    models.forEach((m: string) => {
      if (m) modelDist.set(m, (modelDist.get(m) || 0) + (node[9] || 0) / models.length);
    });
  });
  const maxModelCount = Math.max(...Array.from(modelDist.values()), 1);

  // 热图数据
  const heatData = Array.from(regionMap.entries()).flatMap(([region, r]) =>
    Array.from(r.azs.entries()).map(([az, a]) => ({
      label: `${region}\n${az}`,
      value: a.totalGpus,
      max: r.totalGpus,
    }))
  );

  const totalGpus = Array.from(regionMap.values()).reduce((s, r) => s + r.totalGpus, 0);
  const totalNodes = Array.from(regionMap.values()).reduce((s, r) => s + r.totalNodes, 0);

  return (
    <div className="space-y-6">
      {/* 视图切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'topology', label: '🗺️ 资源拓扑', desc: '层级拓扑视图' },
          { id: 'heatmap', label: '🌡️ 资源热图', desc: '利用率分布' },
          { id: 'capacity', label: '📊 容量分析', desc: '配额与使用' },
        ].map(v => (
          <button
            key={v.id}
            onClick={() => setActiveView(v.id as any)}
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              activeView === v.id
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* 总览仪表盘 */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
        <GaugeChart value={totalGpus} max={1000} label="GPU总数" color="#06b6d4" size={100} />
        <GaugeChart value={totalNodes} max={100} label="节点数" color="#8b5cf6" size={100} />
        <GaugeChart value={regionMap.size} max={10} label="Region" color="#10b981" size={100} />
        <GaugeChart value={Array.from(regionMap.values()).reduce((s, r) => s + r.azs.size, 0)} max={10} label="AZ" color="#f59e0b" size={100} />
        <GaugeChart value={(data.vdcs || []).length} max={20} label="VDC" color="#ec4899" size={100} />
        <GaugeChart value={modelDist.size} max={10} label="GPU型号" color="#6366f1" size={100} />
      </div>

      {/* 拓扑视图 */}
      {activeView === 'topology' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* 左侧：树形拓扑 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
              资源层级拓扑
            </h3>
            <div className="space-y-1 max-h-[500px] overflow-y-auto">
              {Array.from(regionMap.entries()).map(([region, r]) => (
                <TreeNode
                  key={region}
                  label={region}
                  value={`${r.totalGpus} GPU · ${r.totalNodes} 节点`}
                  icon="🌍"
                  color="#06b6d4"
                  level={0}
                >
                  {Array.from(r.azs.entries()).map(([az, a]) => (
                    <TreeNode
                      key={az}
                      label={az}
                      value={`${a.totalGpus} GPU · ${a.totalNodes} 节点`}
                      icon="🏢"
                      color="#8b5cf6"
                      level={1}
                    >
                      {a.vdcs.map((vdc: any[]) => (
                        <TreeNode
                          key={vdc[0]}
                          label={vdc[1]}
                          value={`${vdc[13] || 0} GPU`}
                          icon="📦"
                          color="#10b981"
                          level={2}
                        />
                      ))}
                    </TreeNode>
                  ))}
                </TreeNode>
              ))}
            </div>
          </div>

          {/* 右侧：SVG拓扑图 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-purple-400"></span>
              集群拓扑图
            </h3>
            <svg viewBox="0 0 400 400" className="w-full h-[400px]">
              {/* 中心圆 - 集群 */}
              <circle cx="200" cy="200" r="35" fill="#0f172a" stroke="#06b6d4" strokeWidth="2" />
              <text x="200" y="195" textAnchor="middle" fill="#06b6d4" fontSize="10" fontWeight="bold">集群</text>
              <text x="200" y="210" textAnchor="middle" fill="#94a3b8" fontSize="9">{totalGpus} GPU</text>

              {/* Region节点 */}
              {Array.from(regionMap.entries()).map(([region, r], i) => {
                const regions = Array.from(regionMap.keys());
                const angle = (i / regions.length) * Math.PI * 2 - Math.PI / 2;
                const x = 200 + Math.cos(angle) * 120;
                const y = 200 + Math.sin(angle) * 120;
                const colors = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];
                const color = colors[i % colors.length];

                return (
                  <g key={region}>
                    {/* 连接线 */}
                    <line x1="200" y1="200" x2={x} y2={y} stroke={color} strokeWidth="2" opacity="0.5" />
                    {/* Region圆 */}
                    <circle cx={x} cy={y} r="28" fill="#0f172a" stroke={color} strokeWidth="2" />
                    <text x={x} y={y - 5} textAnchor="middle" fill={color} fontSize="9" fontWeight="bold">{region}</text>
                    <text x={x} y={y + 8} textAnchor="middle" fill="#94a3b8" fontSize="8">{r.totalGpus} GPU</text>
                    <text x={x} y={y + 18} textAnchor="middle" fill="#64748b" fontSize="7">{r.totalNodes} 节点</text>

                    {/* AZ节点 */}
                    {Array.from(r.azs.entries()).map(([az, a], j) => {
                      const azAngle = angle + (j - (r.azs.size - 1) / 2) * 0.4;
                      const azX = x + Math.cos(azAngle) * 70;
                      const azY = y + Math.sin(azAngle) * 70;

                      return (
                        <g key={az}>
                          <line x1={x} y1={y} x2={azX} y2={azY} stroke={color} strokeWidth="1" opacity="0.3" />
                          <circle cx={azX} cy={azY} r="18" fill="#1e293b" stroke={color} strokeWidth="1" opacity="0.8" />
                          <text x={azX} y={azY - 3} textAnchor="middle" fill="#94a3b8" fontSize="7">{az}</text>
                          <text x={azX} y={azY + 7} textAnchor="middle" fill="#64748b" fontSize="6">{a.totalGpus} GPU</text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* 热图视图 */}
      {activeView === 'heatmap' && (
        <div className="space-y-6">
          {/* AZ利用率热图 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              Region/AZ 资源分布热图
            </h3>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 gap-3">
              {heatData.map((h, i) => (
                <HeatCell key={i} value={h.value} max={totalGpus} label={h.label} />
              ))}
            </div>
            <div className="flex items-center justify-center gap-4 mt-4 text-xs text-slate-400">
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-emerald-500/50"></span> &lt;30%</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-cyan-500/50"></span> 30-60%</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-amber-500/50"></span> 60-80%</span>
              <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-red-500/50"></span> &gt;80%</span>
            </div>
          </div>

          {/* GPU型号分布 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-indigo-400"></span>
              GPU型号分布
            </h3>
            <div className="space-y-3">
              {Array.from(modelDist.entries()).map(([model, count]) => (
                <HorizontalBar
                  key={model}
                  value={Math.round(count)}
                  max={maxModelCount}
                  label={model}
                  color={
                    model.includes('H100') ? '#ef4444' :
                    model.includes('A100') ? '#f59e0b' :
                    model.includes('910C') ? '#8b5cf6' :
                    model.includes('910B') ? '#ec4899' :
                    '#06b6d4'
                  }
                  showPercent={false}
                />
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 容量分析视图 */}
      {activeView === 'capacity' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* VDC配额使用情况 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-pink-400"></span>
              VDC配额分配
            </h3>
            <div className="space-y-3">
              {(data.vdcs || []).map((vdc: any[]) => {
                const allocated = vdc[13] || 0;
                const quota = vdc[8] || vdc[13] || 1;
                return (
                  <HorizontalBar
                    key={vdc[0]}
                    value={allocated}
                    max={quota}
                    label={vdc[1]}
                    color={vdc[6] === 'active' ? '#06b6d4' : '#64748b'}
                  />
                );
              })}
            </div>
          </div>

          {/* Region资源占比 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
              Region资源占比
            </h3>
            <svg viewBox="0 0 200 200" className="w-48 h-48 mx-auto">
              {(() => {
                let currentAngle = 0;
                const colors = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];
                return Array.from(regionMap.entries()).map(([region, r], i) => {
                  const percentage = totalGpus > 0 ? r.totalGpus / totalGpus : 0;
                  const angle = percentage * 360;
                  const startAngle = currentAngle;
                  currentAngle += angle;
                  const endAngle = currentAngle;

                  const x1 = 100 + 80 * Math.cos((startAngle - 90) * Math.PI / 180);
                  const y1 = 100 + 80 * Math.sin((startAngle - 90) * Math.PI / 180);
                  const x2 = 100 + 80 * Math.cos((endAngle - 90) * Math.PI / 180);
                  const y2 = 100 + 80 * Math.sin((endAngle - 90) * Math.PI / 180);
                  const largeArc = angle > 180 ? 1 : 0;

                  return (
                    <path
                      key={region}
                      d={`M 100 100 L ${x1} ${y1} A 80 80 0 ${largeArc} 1 ${x2} ${y2} Z`}
                      fill={colors[i % colors.length]}
                      opacity="0.8"
                      stroke="#0f172a"
                      strokeWidth="2"
                    />
                  );
                });
              })()}
              <circle cx="100" cy="100" r="40" fill="#0f172a" />
              <text x="100" y="95" textAnchor="middle" fill="#fff" fontSize="12" fontWeight="bold">{totalGpus}</text>
              <text x="100" y="110" textAnchor="middle" fill="#94a3b8" fontSize="8">GPU总数</text>
            </svg>
            <div className="flex flex-wrap justify-center gap-3 mt-4">
              {Array.from(regionMap.entries()).map(([region, r], i) => {
                const colors = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899'];
                return (
                  <div key={region} className="flex items-center gap-1 text-xs text-slate-400">
                    <div className="w-3 h-3 rounded" style={{ backgroundColor: colors[i % colors.length] }}></div>
                    {region} ({r.totalGpus})
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 节点状态总览 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
        <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-green-400 animate-pulse"></span>
          节点状态总览
        </h3>
        <div className="grid grid-cols-4 md:grid-cols-8 lg:grid-cols-12 gap-2">
          {(data.rackNodes || []).slice(0, 48).map((node: any[], i: number) => (
            <div
              key={i}
              className="relative group"
              title={`${node[1]}\n状态: ${node[8]}\nGPU: ${node[17] || 0}/${node[9] || 0}\n位置: ${node[7]}`}
            >
              <div
                className="w-full aspect-square rounded border cursor-pointer hover:scale-110 transition-transform"
                style={{
                  backgroundColor: node[8] === 'online' ? '#10b98133' :
                                   node[8] === 'fault' ? '#ef444433' :
                                   node[8] === 'maintenance' ? '#f59e0b33' : '#64748b33',
                  borderColor: node[8] === 'online' ? '#10b981' :
                               node[8] === 'fault' ? '#ef4444' :
                               node[8] === 'maintenance' ? '#f59e0b' : '#64748b',
                }}
              />
              {node[8] === 'online' && (
                <div className="absolute top-0 right-0 w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
              )}
            </div>
          ))}
        </div>
        <div className="flex items-center justify-center gap-6 mt-4 text-xs text-slate-400">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border border-emerald-500 bg-emerald-500/20"></span> 在线</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border border-red-500 bg-red-500/20"></span> 故障</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border border-amber-500 bg-amber-500/20"></span> 维护</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border border-slate-500 bg-slate-500/20"></span> 离线</span>
        </div>
      </div>
    </div>
  );
}
