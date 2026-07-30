'use client';

import { useState, useEffect, useCallback } from 'react';

export default function BareMetalPanel() {
  const [poolStats, setPoolStats] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pool' | 'reservations' | 'allocations'>('pool');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ gpu_model: 'H100', count: 1, type: 'on_demand', duration_hours: 24, purpose: '' });

  const fetchData = useCallback(async () => {
    try {
      const [poolRes, resRes, allocRes] = await Promise.all([
        fetch('/api/gpu/allocations'),
        fetch('/api/gpu/reservations'),
        fetch('/api/gpu/allocations'),
      ]);
      const pool = await poolRes.json();
      const res = await resRes.json();
      const alloc = await allocRes.json();
      if (pool.success) setPoolStats(pool.data.poolStats || []);
      if (res.success) setReservations(res.data || []);
      if (alloc.success) setAllocations(alloc.data.activeAllocations || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleSubmit = async () => {
    try {
      const res = await fetch('/api/gpu/reservations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: 'org_nvidia_pilot',
          user_id: 'usr_admin',
          ...form,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setShowForm(false);
        fetchData();
        alert(json.data.message);
      } else {
        alert('错误: ' + json.error);
      }
    } catch (e) {
      alert('提交失败');
    }
  };

  const handleAction = async (id: string, action: string) => {
    try {
      const res = await fetch(`/api/gpu/reservations/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, approved_by: 'admin' }),
      });
      const json = await res.json();
      if (json.success) {
        fetchData();
      } else {
        alert('操作失败: ' + json.error);
      }
    } catch (e) {
      alert('操作失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const statusColor: Record<string, string> = {
    pending: 'bg-amber-900/50 text-amber-300',
    approved: 'bg-blue-900/50 text-blue-300',
    active: 'bg-emerald-900/50 text-emerald-300',
    expired: 'bg-slate-800 text-slate-400',
    revoked: 'bg-red-900/50 text-red-300',
  };

  const statusLabel: Record<string, string> = {
    pending: '待审批', approved: '已批准', active: '运行中', expired: '已过期', revoked: '已撤销',
  };

  return (
    <div className="space-y-6">
      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'pool', label: '🖥️ 资源池', desc: '实时GPU可用量' },
          { id: 'reservations', label: '📋 预约管理', desc: '申请与审批' },
          { id: 'allocations', label: '🔗 活跃分配', desc: '当前运行中的分配' },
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
          <button
            onClick={() => setShowForm(!showForm)}
            className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
          >
            + 申请GPU
          </button>
        </div>
      </div>

      {/* 申请表单 */}
      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium text-white mb-4">📝 申请GPU算力</h3>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div>
              <label className="text-xs text-slate-400">GPU型号</label>
              <select value={form.gpu_model} onChange={e => setForm({ ...form, gpu_model: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                <option value="H100">H100 (¥25/h)</option>
                <option value="A100">A100 (¥12/h)</option>
                <option value="Ascend-910C">910C (¥18/h)</option>
                <option value="Ascend-910B">910B (¥15/h)</option>
                <option value="L40S">L40S (¥8/h)</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">数量</label>
              <input type="number" min={1} max={8} value={form.count}
                onChange={e => setForm({ ...form, count: parseInt(e.target.value) || 1 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">类型</label>
              <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                <option value="on_demand">按需</option>
                <option value="reserved">预留(包月)</option>
                <option value="spot">抢占式</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">时长(小时)</label>
              <input type="number" min={1} value={form.duration_hours}
                onChange={e => setForm({ ...form, duration_hours: parseInt(e.target.value) || 24 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">用途</label>
              <input type="text" value={form.purpose} placeholder="训练/推理/开发"
                onChange={e => setForm({ ...form, purpose: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500" />
            </div>
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button onClick={handleSubmit} className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg">
              提交申请
            </button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">
              取消
            </button>
          </div>
        </div>
      )}

      {/* 资源池视图 */}
      {activeTab === 'pool' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {poolStats.map((model: any, i: number) => {
            const total = model[1] || 0;
            const available = model[2] || 0;
            const allocated = model[3] || 0;
            const maintenance = model[4] || 0;
            const fault = model[5] || 0;
            const availPercent = total > 0 ? ((available / total) * 100).toFixed(0) : 0;
            return (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-base font-bold text-white">{model[0]}</h4>
                  <span className="text-xs px-2 py-0.5 bg-emerald-900/50 text-emerald-300 rounded">{availPercent}% 可用</span>
                </div>
                <div className="text-2xl font-bold text-white mb-2">{total} <span className="text-sm text-slate-400">卡</span></div>
                <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden flex">
                  {allocated > 0 && <div className="h-full bg-cyan-500" style={{ width: `${(allocated / total) * 100}%` }} />}
                  {maintenance > 0 && <div className="h-full bg-amber-500" style={{ width: `${(maintenance / total) * 100}%` }} />}
                  {fault > 0 && <div className="h-full bg-red-500" style={{ width: `${(fault / total) * 100}%` }} />}
                </div>
                <div className="flex items-center gap-4 mt-3 text-xs text-slate-400">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> {available} 可用</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-cyan-500" /> {allocated} 已分配</span>
                  {maintenance > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" /> {maintenance} 维护</span>}
                  {fault > 0 && <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> {fault} 故障</span>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* 预约列表 */}
      {activeTab === 'reservations' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-800/50">
              <tr>
                <th className="px-4 py-3 text-left text-xs text-slate-400">申请人</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">GPU型号</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">数量</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">类型</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">时长</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">费用/h</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
                <th className="px-4 py-3 text-left text-xs text-slate-400">操作</th>
              </tr>
            </thead>
            <tbody>
              {reservations.length === 0 ? (
                <tr><td colSpan={8} className="px-4 py-10 text-center text-slate-500">暂无预约记录</td></tr>
              ) : (
                reservations.map((r: any, i: number) => (
                  <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                    <td className="px-4 py-3 text-white">{r[15] || r[2]}</td>
                    <td className="px-4 py-3 text-cyan-300">{r[3]}</td>
                    <td className="px-4 py-3 text-white">{r[4]}</td>
                    <td className="px-4 py-3 text-slate-300">{r[5]}</td>
                    <td className="px-4 py-3 text-slate-400">{r[7]}h</td>
                    <td className="px-4 py-3 text-amber-300">¥{r[9]}/h</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 text-xs rounded ${statusColor[r[6]] || 'bg-slate-800 text-slate-400'}`}>
                        {statusLabel[r[6]] || r[6]}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {r[6] === 'pending' && (
                        <div className="flex gap-2">
                          <button onClick={() => handleAction(r[0], 'approve')} className="px-2 py-1 text-xs bg-emerald-600 text-white rounded">批准</button>
                          <button onClick={() => handleAction(r[0], 'revoke')} className="px-2 py-1 text-xs bg-red-600 text-white rounded">拒绝</button>
                        </div>
                      )}
                      {r[6] === 'active' && (
                        <button onClick={() => handleAction(r[0], 'revoke')} className="px-2 py-1 text-xs bg-red-600 text-white rounded">释放</button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 活跃分配 */}
      {activeTab === 'allocations' && (
        <div className="grid gap-3">
          {allocations.length === 0 ? (
            <div className="text-center py-10 text-slate-500">暂无活跃分配</div>
          ) : (
            allocations.map((a: any, i: number) => (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm font-medium text-white">{a[6] || a[5]}</div>
                  <div className="text-xs text-slate-400">{a[13] || 'GPU'} · 分配于 {a[4] ? new Date(a[4] * 1000).toLocaleString('zh-CN') : '-'}</div>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400">到期</div>
                  <div className="text-sm text-amber-300">{a[12] ? new Date(a[12] * 1000).toLocaleString('zh-CN') : '-'}</div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
