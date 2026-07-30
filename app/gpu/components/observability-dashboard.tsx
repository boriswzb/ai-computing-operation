'use client';

import { useState, useEffect, useCallback } from 'react';

// ============ 类型定义 ============
interface TimeSeriesPoint {
  timestamp: number;
  requests: number;
  latency: number;
  cost: number;
}

interface DistributionBucket {
  range: string;
  count: number;
}

interface ModelUsage {
  model: string;
  requests: number;
  tokens: number;
  percentage: number;
}

interface ProviderLatency {
  provider: string;
  avgLatency: number;
  p99Latency: number;
  requests: number;
}

interface TraceEntry {
  id: string;
  timestamp: number;
  model: string;
  status: number;
  latency: number;
  tokens: number;
  provider: string;
}

interface KPIOverview {
  totalRequests: number;
  totalTokens: number;
  avgLatency: number;
  errorRate: number;
  totalCost: number;
}

// ============ SVG 图表组件 ============

// 折线图
function LineChart({ data, width = 600, height = 200, metrics }: {
  data: TimeSeriesPoint[];
  width?: number;
  height?: number;
  metrics: Array<{ key: keyof TimeSeriesPoint; color: string; label: string }>;
}) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[200px] text-slate-500">
        暂无数据
      </div>
    );
  }

  const padding = { top: 20, right: 20, bottom: 30, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;

  // 计算每个指标的最大值
  const maxValues: Record<string, number> = {};
  metrics.forEach(m => {
    maxValues[m.key as string] = Math.max(...data.map(d => Number(d[m.key])), 1);
  });

  // 生成路径
  const getPath = (key: keyof TimeSeriesPoint, maxVal: number) => {
    return data.map((d, i) => {
      const x = padding.left + (i / Math.max(data.length - 1, 1)) * chartWidth;
      const y = padding.top + chartHeight - (Number(d[key]) / maxVal) * chartHeight;
      return `${i === 0 ? 'M' : 'L'} ${x} ${y}`;
    }).join(' ');
  };

  // Y轴刻度
  const yTicks = 4;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {/* 网格线 */}
      {Array.from({ length: yTicks + 1 }).map((_, i) => {
        const y = padding.top + (i / yTicks) * chartHeight;
        return (
          <line
            key={i}
            x1={padding.left}
            y1={y}
            x2={width - padding.right}
            y2={y}
            stroke="#1e293b"
            strokeWidth="1"
          />
        );
      })}

      {/* Y轴标签 (使用第一个指标) */}
      {Array.from({ length: yTicks + 1 }).map((_, i) => {
        const y = padding.top + (i / yTicks) * chartHeight;
        const maxVal = maxValues[metrics[0].key as string];
        const value = maxVal - (i / yTicks) * maxVal;
        return (
          <text
            key={i}
            x={padding.left - 5}
            y={y + 4}
            textAnchor="end"
            fill="#64748b"
            fontSize="10"
          >
            {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(0)}
          </text>
        );
      })}

      {/* X轴时间标签 */}
      {data.filter((_, i) => i % Math.max(Math.floor(data.length / 5), 1) === 0).map((d, i) => {
        const idx = data.indexOf(d);
        const x = padding.left + (idx / Math.max(data.length - 1, 1)) * chartWidth;
        const date = new Date(d.timestamp * 1000);
        return (
          <text
            key={i}
            x={x}
            y={height - 5}
            textAnchor="middle"
            fill="#64748b"
            fontSize="9"
          >
            {date.getHours().toString().padStart(2, '0')}:{date.getMinutes().toString().padStart(2, '0')}
          </text>
        );
      })}

      {/* 折线 */}
      {metrics.map(m => (
        <path
          key={m.key as string}
          d={getPath(m.key, maxValues[m.key as string])}
          fill="none"
          stroke={m.color}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ))}

      {/* 图例 */}
      {metrics.map((m, i) => (
        <g key={m.key as string}>
          <rect x={padding.left + i * 100} y={2} width="10" height="10" fill={m.color} rx="2" />
          <text x={padding.left + i * 100 + 14} y={11} fill="#94a3b8" fontSize="10">
            {m.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

// 柱状图 (直方图)
function BarChart({ data, width = 600, height = 200, color = '#06b6d4' }: {
  data: DistributionBucket[];
  width?: number;
  height?: number;
  color?: string;
}) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[200px] text-slate-500">
        暂无数据
      </div>
    );
  }

  const padding = { top: 20, right: 20, bottom: 40, left: 50 };
  const chartWidth = width - padding.left - padding.right;
  const chartHeight = height - padding.top - padding.bottom;
  const maxCount = Math.max(...data.map(d => d.count), 1);
  const barWidth = (chartWidth / data.length) * 0.8;
  const barGap = (chartWidth / data.length) * 0.2;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto">
      {/* Y轴网格线 */}
      {Array.from({ length: 5 }).map((_, i) => {
        const y = padding.top + (i / 4) * chartHeight;
        const value = maxCount - (i / 4) * maxCount;
        return (
          <g key={i}>
            <line
              x1={padding.left}
              y1={y}
              x2={width - padding.right}
              y2={y}
              stroke="#1e293b"
              strokeWidth="1"
            />
            <text
              x={padding.left - 5}
              y={y + 4}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
            >
              {value >= 1000 ? `${(value / 1000).toFixed(1)}k` : value.toFixed(0)}
            </text>
          </g>
        );
      })}

      {/* 柱状条 */}
      {data.map((d, i) => {
        const barHeight = (d.count / maxCount) * chartHeight;
        const x = padding.left + i * (barWidth + barGap) + barGap / 2;
        const y = padding.top + chartHeight - barHeight;

        return (
          <g key={i}>
            <rect
              x={x}
              y={y}
              width={barWidth}
              height={barHeight}
              fill={color}
              rx="3"
              opacity="0.8"
            >
              <title>{d.range}: {d.count}</title>
            </rect>
            <text
              x={x + barWidth / 2}
              y={height - 8}
              textAnchor="middle"
              fill="#64748b"
              fontSize="8"
            >
              {d.range}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// 饼图
function PieChart({ data, size = 200 }: {
  data: ModelUsage[];
  size?: number;
}) {
  if (!data || data.length === 0) {
    return (
      <div className="flex items-center justify-center h-[200px] text-slate-500">
        暂无数据
      </div>
    );
  }

  const colors = ['#06b6d4', '#8b5cf6', '#10b981', '#f59e0b', '#ec4899', '#6366f1', '#14b8a6', '#f43f5e'];
  const total = data.reduce((s, d) => s + d.requests, 0);
  const center = size / 2;
  const radius = size / 2 - 10;
  const innerRadius = radius * 0.5;

  let currentAngle = -90;

  const slices = data.map((d, i) => {
    const percentage = total > 0 ? d.requests / total : 0;
    const angle = percentage * 360;
    const startAngle = currentAngle;
    currentAngle += angle;
    const endAngle = currentAngle;

    const x1 = center + radius * Math.cos((startAngle * Math.PI) / 180);
    const y1 = center + radius * Math.sin((startAngle * Math.PI) / 180);
    const x2 = center + radius * Math.cos((endAngle * Math.PI) / 180);
    const y2 = center + radius * Math.sin((endAngle * Math.PI) / 180);

    const ix1 = center + innerRadius * Math.cos((startAngle * Math.PI) / 180);
    const iy1 = center + innerRadius * Math.sin((startAngle * Math.PI) / 180);
    const ix2 = center + innerRadius * Math.cos((endAngle * Math.PI) / 180);
    const iy2 = center + innerRadius * Math.sin((endAngle * Math.PI) / 180);

    const largeArc = angle > 180 ? 1 : 0;

    const path = `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} L ${ix2} ${iy2} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${ix1} ${iy1} Z`;

    return {
      path,
      color: colors[i % colors.length],
      model: d.model,
      percentage: (percentage * 100).toFixed(1),
    };
  });

  return (
    <div className="flex flex-col items-center">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        {slices.map((s, i) => (
          <path
            key={i}
            d={s.path}
            fill={s.color}
            opacity="0.85"
            stroke="#0f172a"
            strokeWidth="2"
          >
            <title>{s.model}: {s.percentage}%</title>
          </path>
        ))}
        <text x={center} y={center - 5} textAnchor="middle" fill="#fff" fontSize="14" fontWeight="bold">
          {total}
        </text>
        <text x={center} y={center + 12} textAnchor="middle" fill="#94a3b8" fontSize="9">
          总请求
        </text>
      </svg>
      <div className="flex flex-wrap justify-center gap-3 mt-3">
        {slices.map((s, i) => (
          <div key={i} className="flex items-center gap-1 text-xs text-slate-400">
            <div className="w-3 h-3 rounded" style={{ backgroundColor: s.color }}></div>
            {s.model} ({s.percentage}%)
          </div>
        ))}
      </div>
    </div>
  );
}

// ============ KPI 卡片 ============
function KPICard({ title, value, unit, icon, color }: {
  title: string;
  value: string | number;
  unit?: string;
  icon: string;
  color: string;
}) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-slate-400">{title}</span>
        <span className="text-lg">{icon}</span>
      </div>
      <div className="text-2xl font-bold" style={{ color }}>
        {value}
        {unit && <span className="text-sm font-normal text-slate-500 ml-1">{unit}</span>}
      </div>
    </div>
  );
}

// ============ 主组件 ============
export default function ObservabilityDashboard() {
  const [timeRange, setTimeRange] = useState<'hour' | 'day' | 'week' | 'month'>('day');
  const [kpi, setKpi] = useState<KPIOverview | null>(null);
  const [timeSeries, setTimeSeries] = useState<TimeSeriesPoint[]>([]);
  const [distribution, setDistribution] = useState<DistributionBucket[]>([]);
  const [modelUsage, setModelUsage] = useState<ModelUsage[]>([]);
  const [providerLatency, setProviderLatency] = useState<ProviderLatency[]>([]);
  const [traces, setTraces] = useState<TraceEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date>(new Date());

  const fetchData = useCallback(async () => {
    try {
      const [tsRes, distRes, traceRes] = await Promise.all([
        fetch(`/api/v1/analytics/timeseries?range=${timeRange}`),
        fetch(`/api/v1/analytics/distribution?range=${timeRange}`),
        fetch(`/api/v1/analytics/traces?range=${timeRange}`),
      ]);

      const tsJson = await tsRes.json();
      const distJson = await distRes.json();
      const traceJson = await traceRes.json();

      // 解析时序数据
      if (tsJson.success && tsJson.data) {
        const points: TimeSeriesPoint[] = (tsJson.data.points || []).map((p: any) => ({
          timestamp: p.timestamp || p[0],
          requests: p.requests || p[1] || 0,
          latency: p.latency || p[2] || 0,
          cost: p.cost || p[3] || 0,
        }));
        setTimeSeries(points);

        // KPI 汇总
        setKpi({
          totalRequests: tsJson.data.totalRequests || points.reduce((s, p) => s + p.requests, 0),
          totalTokens: tsJson.data.totalTokens || 0,
          avgLatency: tsJson.data.avgLatency || (points.length > 0 ? points.reduce((s, p) => s + p.latency, 0) / points.length : 0),
          errorRate: tsJson.data.errorRate || 0,
          totalCost: tsJson.data.totalCost || points.reduce((s, p) => s + p.cost, 0),
        });
      }

      // 解析分布数据
      if (distJson.success && distJson.data) {
        const buckets: DistributionBucket[] = (distJson.data.latencyBuckets || []).map((b: any) => ({
          range: b.range || b[0],
          count: b.count || b[1] || 0,
        }));
        setDistribution(buckets);

        const models: ModelUsage[] = (distJson.data.modelUsage || []).map((m: any) => ({
          model: m.model || m[0],
          requests: m.requests || m[1] || 0,
          tokens: m.tokens || m[2] || 0,
          percentage: m.percentage || m[3] || 0,
        }));
        setModelUsage(models);

        const providers: ProviderLatency[] = (distJson.data.providerLatency || []).map((p: any) => ({
          provider: p.provider || p[0],
          avgLatency: p.avgLatency || p[1] || 0,
          p99Latency: p.p99Latency || p[2] || 0,
          requests: p.requests || p[3] || 0,
        }));
        setProviderLatency(providers);
      }

      // 解析追踪数据
      if (traceJson.success && traceJson.data) {
        const entries: TraceEntry[] = (traceJson.data.traces || []).map((t: any) => ({
          id: t.id || t[0],
          timestamp: t.timestamp || t[1],
          model: t.model || t[2],
          status: t.status || t[3],
          latency: t.latency || t[4],
          tokens: t.tokens || t[5],
          provider: t.provider || t[6],
        }));
        setTraces(entries);
      }

      setLastUpdated(new Date());
    } catch (e) {
      console.error('Failed to fetch analytics data:', e);
    } finally {
      setLoading(false);
    }
  }, [timeRange]);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 30000);
    return () => clearInterval(interval);
  }, [fetchData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-slate-400">加载中...</div>
      </div>
    );
  }

  const hasData = kpi !== null || timeSeries.length > 0;

  return (
    <div className="space-y-6">
      {/* 顶部控制栏 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <h2 className="text-lg font-medium text-white">可观测性仪表板</h2>
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-xs text-slate-500">
            最后更新: {lastUpdated.toLocaleTimeString('zh-CN')}
          </span>
          <div className="flex items-center gap-1">
            {(['hour', 'day', 'week', 'month'] as const).map(r => (
              <button
                key={r}
                onClick={() => setTimeRange(r)}
                className={`px-3 py-1.5 text-xs rounded-lg transition-colors ${
                  timeRange === r
                    ? 'bg-cyan-600 text-white'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {r === 'hour' ? '1小时' : r === 'day' ? '1天' : r === 'week' ? '1周' : '1月'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!hasData ? (
        <div className="text-center py-20 text-slate-500">
          <div className="text-4xl mb-3">📊</div>
          <div>暂无数据</div>
        </div>
      ) : (
        <>
          {/* KPI 卡片 */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <KPICard
              title="总请求数"
              value={kpi?.totalRequests?.toLocaleString() || '0'}
              icon="📨"
              color="#06b6d4"
            />
            <KPICard
              title="总Token"
              value={kpi?.totalTokens ? kpi.totalTokens >= 1000000
                ? `${(kpi.totalTokens / 1000000).toFixed(1)}M`
                : kpi.totalTokens >= 1000
                  ? `${(kpi.totalTokens / 1000).toFixed(1)}K`
                  : kpi.totalTokens.toString()
                : '0'}
              icon="🧮"
              color="#8b5cf6"
            />
            <KPICard
              title="平均延迟"
              value={kpi?.avgLatency?.toFixed(0) || '0'}
              unit="ms"
              icon="⚡"
              color="#10b981"
            />
            <KPICard
              title="错误率"
              value={kpi?.errorRate?.toFixed(2) || '0'}
              unit="%"
              icon="⚠️"
              color="#f59e0b"
            />
            <KPICard
              title="成本"
              value={`¥${kpi?.totalCost?.toFixed(2) || '0.00'}`}
              icon="💰"
              color="#ec4899"
            />
          </div>

          {/* 时序图 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400"></span>
              请求量 / 延迟 / 成本趋势
            </h3>
            <LineChart
              data={timeSeries}
              metrics={[
                { key: 'requests', color: '#06b6d4', label: '请求量' },
                { key: 'latency', color: '#10b981', label: '延迟(ms)' },
                { key: 'cost', color: '#ec4899', label: '成本(¥)' },
              ]}
            />
          </div>

          {/* 分布图 + 模型使用 */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 延迟分布直方图 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                延迟分布
              </h3>
              <BarChart data={distribution} color="#10b981" />
            </div>

            {/* 模型使用分布 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-purple-400"></span>
                模型使用分布
              </h3>
              <PieChart data={modelUsage} />
            </div>
          </div>

          {/* 供应商延迟对比 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              供应商延迟对比
            </h3>
            {providerLatency.length === 0 ? (
              <div className="text-center py-8 text-slate-500">暂无数据</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">供应商</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">平均延迟</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">P99延迟</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">请求数</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
                    </tr>
                  </thead>
                  <tbody>
                    {providerLatency.map((p, i) => (
                      <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                        <td className="px-4 py-3 text-white font-medium">{p.provider}</td>
                        <td className="px-4 py-3">
                          <span className={p.avgLatency < 200 ? 'text-emerald-300' : p.avgLatency < 500 ? 'text-amber-300' : 'text-red-300'}>
                            {p.avgLatency.toFixed(0)} ms
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={p.p99Latency < 500 ? 'text-emerald-300' : p.p99Latency < 1000 ? 'text-amber-300' : 'text-red-300'}>
                            {p.p99Latency.toFixed(0)} ms
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">{p.requests.toLocaleString()}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 text-xs rounded-full ${
                            p.avgLatency < 200
                              ? 'bg-emerald-900/50 text-emerald-300 border border-emerald-800'
                              : p.avgLatency < 500
                                ? 'bg-amber-900/50 text-amber-300 border border-amber-800'
                                : 'bg-red-900/50 text-red-300 border border-red-800'
                          }`}>
                            {p.avgLatency < 200 ? '正常' : p.avgLatency < 500 ? '偏高' : '异常'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* 最近请求列表 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-white mb-4 flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-pink-400"></span>
              最近请求
            </h3>
            {traces.length === 0 ? (
              <div className="text-center py-8 text-slate-500">暂无数据</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-800/50">
                    <tr>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">时间</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">模型</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">供应商</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">状态码</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">延迟</th>
                      <th className="px-4 py-3 text-left text-xs text-slate-400">Token</th>
                    </tr>
                  </thead>
                  <tbody>
                    {traces.slice(0, 20).map((t, i) => (
                      <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                        <td className="px-4 py-3 text-slate-400 text-xs">
                          {new Date(t.timestamp * 1000).toLocaleTimeString('zh-CN')}
                        </td>
                        <td className="px-4 py-3 text-white font-medium">{t.model}</td>
                        <td className="px-4 py-3 text-slate-300">{t.provider}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 text-xs rounded-full ${
                            t.status >= 200 && t.status < 300
                              ? 'bg-emerald-900/50 text-emerald-300 border border-emerald-800'
                              : t.status >= 400 && t.status < 500
                                ? 'bg-amber-900/50 text-amber-300 border border-amber-800'
                                : 'bg-red-900/50 text-red-300 border border-red-800'
                          }`}>
                            {t.status}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={t.latency < 200 ? 'text-emerald-300' : t.latency < 500 ? 'text-amber-300' : 'text-red-300'}>
                            {t.latency} ms
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-300">{t.tokens.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
