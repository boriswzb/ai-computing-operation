'use client';

import { useState, useEffect, useCallback } from 'react';

interface CacheStats {
  hit_rate: number;
  hit_count: number;
  saved_compute_ms: number;
  saved_cost: number;
  entry_count: number;
  total_size_mb: number;
  trend: { time: string; hit_rate: number }[];
}

interface CacheEntry {
  prefix_hash: string;
  cached_tokens: number;
  hit_count: number;
  last_hit_at: string;
  size_mb: number;
}

interface CacheConfig {
  enabled: boolean;
  ttl_seconds: number;
  max_entries: number;
  min_prefix_length: number;
}

export default function KvCacheManager() {
  const [stats, setStats] = useState<CacheStats | null>(null);
  const [entries, setEntries] = useState<CacheEntry[]>([]);
  const [config, setConfig] = useState<CacheConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [warmupText, setWarmupText] = useState('');
  const [savingConfig, setSavingConfig] = useState(false);

  const fetchStats = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/cache');
      const json = await res.json();
      if (json.success) setStats(json.data);
    } catch (e) {
      console.error('fetchStats error:', e);
    }
  }, []);

  const fetchEntries = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/cache/entries');
      const json = await res.json();
      if (json.success) setEntries(json.data || []);
    } catch (e) {
      console.error('fetchEntries error:', e);
    }
  }, []);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/cache/config');
      const json = await res.json();
      if (json.success) setConfig(json.data);
    } catch (e) {
      console.error('fetchConfig error:', e);
    }
  }, []);

  const fetchAll = useCallback(async () => {
    await Promise.all([fetchStats(), fetchEntries(), fetchConfig()]);
    setLoading(false);
  }, [fetchStats, fetchEntries, fetchConfig]);

  useEffect(() => {
    fetchAll();
    const interval = setInterval(fetchAll, 30000);
    return () => clearInterval(interval);
  }, [fetchAll]);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handleDeleteEntry = async (prefixHash: string) => {
    try {
      const res = await fetch(`/api/v1/cache/entries/${prefixHash}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showMsg('缓存条目已删除');
        fetchEntries();
        fetchStats();
      } else {
        showMsg('删除失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('删除失败');
    }
  };

  const handleUpdateConfig = async () => {
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await fetch('/api/v1/cache/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('配置已更新');
      } else {
        showMsg('更新失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('更新失败');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleWarmup = async () => {
    if (!warmupText.trim()) {
      showMsg('请输入预热文本');
      return;
    }
    try {
      const res = await fetch('/api/v1/cache/warmup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prefix: warmupText }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('缓存预热成功');
        setWarmupText('');
        fetchEntries();
        fetchStats();
      } else {
        showMsg('预热失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('预热失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载缓存数据中...</div>;

  return (
    <div className="space-y-6">
      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* KPI 指标 */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        <KpiCard
          label="缓存命中率"
          value={`${((stats?.hit_rate || 0) * 100).toFixed(1)}%`}
          color="cyan"
        />
        <KpiCard
          label="命中次数"
          value={(stats?.hit_count || 0).toLocaleString()}
          color="emerald"
        />
        <KpiCard
          label="节省计算时间"
          value={`${((stats?.saved_compute_ms || 0) / 1000).toFixed(1)}s`}
          color="amber"
        />
        <KpiCard
          label="节省成本"
          value={`¥${(stats?.saved_cost || 0).toFixed(2)}`}
          color="purple"
        />
        <KpiCard
          label="缓存条目数"
          value={(stats?.entry_count || 0).toLocaleString()}
          color="blue"
        />
        <KpiCard
          label="总缓存大小"
          value={`${(stats?.total_size_mb || 0).toFixed(1)} MB`}
          color="rose"
        />
      </div>

      {/* 命中率趋势图 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📈 命中率趋势</h3>
        <HitRateTrendChart data={stats?.trend || []} />
      </div>

      {/* 缓存条目列表 */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
        <h3 className="text-sm font-medium text-white mb-4">📋 缓存条目</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-slate-400 border-b border-slate-800">
                <th className="pb-2 font-medium">Prefix Hash</th>
                <th className="pb-2 font-medium">Cached Tokens</th>
                <th className="pb-2 font-medium">Hit Count</th>
                <th className="pb-2 font-medium">Last Hit</th>
                <th className="pb-2 font-medium">Size (MB)</th>
                <th className="pb-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-500">暂无缓存条目</td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.prefix_hash} className="border-b border-slate-800/50 hover:bg-slate-800/30">
                    <td className="py-2.5">
                      <code className="text-xs text-cyan-300 bg-slate-800 px-1.5 py-0.5 rounded">
                        {entry.prefix_hash.substring(0, 12)}...
                      </code>
                    </td>
                    <td className="py-2.5 text-slate-300">{entry.cached_tokens.toLocaleString()}</td>
                    <td className="py-2.5">
                      <span className="text-emerald-300 font-medium">{entry.hit_count}</span>
                    </td>
                    <td className="py-2.5 text-slate-400 text-xs">{entry.last_hit_at || '-'}</td>
                    <td className="py-2.5 text-slate-300">{entry.size_mb.toFixed(2)}</td>
                    <td className="py-2.5">
                      <button
                        onClick={() => handleDeleteEntry(entry.prefix_hash)}
                        className="px-2 py-1 text-xs text-red-400 hover:text-red-300 border border-red-900/50 hover:border-red-700 rounded transition-colors"
                      >
                        删除
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 底部: 配置 + 预热 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 缓存配置面板 */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">⚙️ 缓存配置</h3>
          {config && (
            <div className="space-y-4">
              {/* 启用/禁用开关 */}
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-300">启用缓存</span>
                <button
                  onClick={() => setConfig({ ...config, enabled: !config.enabled })}
                  className={`relative w-11 h-6 rounded-full transition-colors ${
                    config.enabled ? 'bg-cyan-600' : 'bg-slate-700'
                  }`}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 bg-white rounded-full transition-transform ${
                      config.enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* TTL */}
              <div>
                <label className="text-xs text-slate-400">TTL (秒)</label>
                <input
                  type="number"
                  value={config.ttl_seconds}
                  onChange={(e) => setConfig({ ...config, ttl_seconds: +e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white focus:border-cyan-600 focus:outline-none"
                />
              </div>

              {/* 最大条目数 */}
              <div>
                <label className="text-xs text-slate-400">最大条目数</label>
                <input
                  type="number"
                  value={config.max_entries}
                  onChange={(e) => setConfig({ ...config, max_entries: +e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white focus:border-cyan-600 focus:outline-none"
                />
              </div>

              {/* 最小前缀长度 */}
              <div>
                <label className="text-xs text-slate-400">最小前缀长度</label>
                <input
                  type="number"
                  value={config.min_prefix_length}
                  onChange={(e) => setConfig({ ...config, min_prefix_length: +e.target.value })}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <button
                onClick={handleUpdateConfig}
                disabled={savingConfig}
                className="w-full px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-lg transition-colors"
              >
                {savingConfig ? '保存中...' : '保存配置'}
              </button>
            </div>
          )}
        </div>

        {/* 缓存预热工具 */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
          <h3 className="text-sm font-medium text-white mb-4">🔥 缓存预热</h3>
          <div className="space-y-4">
            <div>
              <label className="text-xs text-slate-400">Prefix 文本</label>
              <textarea
                value={warmupText}
                onChange={(e) => setWarmupText(e.target.value)}
                placeholder="输入需要预热的 prefix 文本，系统将计算其 KV Cache 并加入缓存..."
                rows={6}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500 focus:border-cyan-600 focus:outline-none resize-none"
              />
            </div>
            <button
              onClick={handleWarmup}
              disabled={!warmupText.trim()}
              className="w-full px-4 py-2 text-sm bg-amber-600 hover:bg-amber-500 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-lg transition-colors"
            >
              ⚡ 预热缓存
            </button>
            <p className="text-xs text-slate-500">
              预热将计算输入文本的 KV Cache 并存储，后续相同前缀的请求可直接命中缓存，减少重复计算。
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* KPI 卡片子组件 */
function KpiCard({ label, value, color }: { label: string; value: string; color: string }) {
  const colorMap: Record<string, string> = {
    cyan: 'text-cyan-400',
    emerald: 'text-emerald-400',
    amber: 'text-amber-400',
    purple: 'text-purple-400',
    blue: 'text-blue-400',
    rose: 'text-rose-400',
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
      <div className="text-xs text-slate-500 mb-1">{label}</div>
      <div className={`text-lg font-bold ${colorMap[color] || 'text-white'}`}>{value}</div>
    </div>
  );
}

/* 命中率趋势 SVG 折线图 */
function HitRateTrendChart({ data }: { data: { time: string; hit_rate: number }[] }) {
  if (!data || data.length === 0) {
    return <div className="text-center py-10 text-slate-500 text-sm">暂无趋势数据</div>;
  }

  const width = 700;
  const height = 200;
  const padding = { top: 20, right: 20, bottom: 30, left: 50 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const maxRate = Math.max(...data.map((d) => d.hit_rate), 1);
  const minRate = Math.min(...data.map((d) => d.hit_rate), 0);
  const range = maxRate - minRate || 1;

  const points = data.map((d, i) => {
    const x = padding.left + (i / (data.length - 1 || 1)) * chartW;
    const y = padding.top + chartH - ((d.hit_rate - minRate) / range) * chartH;
    return { x, y, ...d };
  });

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath = `${linePath} L ${points[points.length - 1].x} ${padding.top + chartH} L ${points[0].x} ${padding.top + chartH} Z`;

  const yTicks = 5;
  const yTickValues = Array.from({ length: yTicks + 1 }, (_, i) => minRate + (i / yTicks) * range);

  return (
    <div className="w-full overflow-x-auto">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" preserveAspectRatio="xMidYMid meet">
        {/* 背景网格 */}
        {yTickValues.map((v, i) => {
          const y = padding.top + chartH - ((v - minRate) / range) * chartH;
          return (
            <g key={i}>
              <line x1={padding.left} y1={y} x2={width - padding.right} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text x={padding.left - 8} y={y + 4} textAnchor="end" className="text-[10px]" fill="#64748b">
                {(v * 100).toFixed(0)}%
              </text>
            </g>
          );
        })}

        {/* 面积填充 */}
        <defs>
          <linearGradient id="areaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.3" />
            <stop offset="100%" stopColor="#06b6d4" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#areaGrad)" />

        {/* 折线 */}
        <path d={linePath} fill="none" stroke="#06b6d4" strokeWidth="2" strokeLinejoin="round" />

        {/* 数据点 */}
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="3" fill="#06b6d4" stroke="#0f172a" strokeWidth="1.5" />
            {i % Math.ceil(data.length / 6) === 0 && (
              <text x={p.x} y={height - 5} textAnchor="middle" className="text-[9px]" fill="#64748b">
                {p.time}
              </text>
            )}
          </g>
        ))}

        {/* 基线 */}
        <line
          x1={padding.left}
          y1={padding.top + chartH}
          x2={width - padding.right}
          y2={padding.top + chartH}
          stroke="#334155"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}
