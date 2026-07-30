'use client';

import { useState, useEffect, useCallback } from 'react';

export default function TenantDashboard() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'resources' | 'billing' | 'members'>('overview');
  const [showQuotaForm, setShowQuotaForm] = useState(false);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [showVdcForm, setShowVdcForm] = useState(false);
  const [showAdjustQuota, setShowAdjustQuota] = useState<any>(null);
  const [message, setMessage] = useState('');
  const [quotaForm, setQuotaForm] = useState({ maxGpus: 4, maxConcurrentJobs: 2, maxGpuHoursPerDay: 96, maxTokenQuota: 1000000, priority: 0 });
  const [inviteForm, setInviteForm] = useState({ email: '', role: 'user' });
  const [vdcForm, setVdcForm] = useState({ name: '', description: '', region: 'cn-north-1', az: 'az-1', gpuQuota: 8 });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/organizations');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const showMessage = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  // 申请配额
  const handleQuotaApply = async () => {
    try {
      const res = await fetch('/api/gpu/quotas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'apply', userId: 'usr_admin', ...quotaForm }),
      });
      const json = await res.json();
      if (json.success) {
        showMessage(json.data.message);
        setShowQuotaForm(false);
        fetchData();
      } else {
        showMessage('申请失败: ' + json.error);
      }
    } catch (e) {
      showMessage('申请失败');
    }
  };

  // 调整配额
  const handleQuotaAdjust = async (quotaId: string) => {
    try {
      const res = await fetch('/api/gpu/quotas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'adjust', quotaId, ...quotaForm }),
      });
      const json = await res.json();
      if (json.success) {
        showMessage(json.data.message);
        setShowAdjustQuota(null);
        fetchData();
      }
    } catch (e) {
      showMessage('调整失败');
    }
  };

  // 邀请成员
  const handleInvite = async () => {
    try {
      const res = await fetch('/api/gpu/members/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...inviteForm, orgId: 'org_deepmind_lab', invitedBy: 'usr_admin' }),
      });
      const json = await res.json();
      if (json.success) {
        showMessage(json.data.message);
        setShowInviteForm(false);
        setInviteForm({ email: '', role: 'user' });
      } else {
        showMessage('邀请失败: ' + json.error);
      }
    } catch (e) {
      showMessage('邀请失败');
    }
  };

  // 创建 VDC
  const handleCreateVdc = async () => {
    try {
      const res = await fetch('/api/gpu/vdc', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...vdcForm, orgId: 'org_deepmind_lab' }),
      });
      const json = await res.json();
      if (json.success) {
        showMessage(json.data.message);
        setShowVdcForm(false);
        fetchData();
      } else {
        showMessage('创建失败: ' + json.error);
      }
    } catch (e) {
      showMessage('创建失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return null;

  const orgs = data.organizations || [];
  const users = data.users || [];
  const quotas = data.quotas || [];

  return (
    <div className="space-y-6">
      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">
          {message}
          <button onClick={() => setMessage('')} className="ml-2 text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'overview', label: '🏠 总览' },
          { id: 'resources', label: '📋 资源配额' },
          { id: 'billing', label: '💰 费用中心' },
          { id: 'members', label: '👥 成员管理' },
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
      </div>

      {activeTab === 'overview' && (
        <>
          {/* 概览卡片 */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">组织总数</div>
              <div className="text-2xl font-bold text-white">{orgs.length}</div>
              <div className="text-xs text-emerald-400 mt-1">{orgs.filter((o: any) => o[5] === 'active').length} 活跃</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">用户总数</div>
              <div className="text-2xl font-bold text-white">{users.length}</div>
              <div className="text-xs text-emerald-400 mt-1">{users.filter((u: any) => u[6] === 'active').length} 活跃</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">配额规则</div>
              <div className="text-2xl font-bold text-white">{quotas.length}</div>
              <div className="text-xs text-slate-500 mt-1">组织+用户级</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">角色分布</div>
              <div className="text-sm text-slate-300 mt-1">
                <span className="text-cyan-300">{users.filter((u: any) => u[3] === 'platform_admin').length}</span> 平台管理员 ·
                <span className="text-purple-300"> {users.filter((u: any) => u[3] === 'org_admin').length}</span> 组织管理员
              </div>
            </div>
          </div>

          {/* 快速操作 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-slate-300 mb-4">⚡ 快速操作</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <button onClick={() => setShowQuotaForm(true)} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 hover:border-cyan-700 hover:bg-slate-800 transition-all text-left group">
                <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">📋</div>
                <div className="text-sm font-medium text-white">申请配额</div>
                <div className="text-xs text-slate-500 mt-1">提交GPU配额申请</div>
              </button>
              <button onClick={() => setShowInviteForm(true)} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 hover:border-cyan-700 hover:bg-slate-800 transition-all text-left group">
                <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">👤</div>
                <div className="text-sm font-medium text-white">邀请成员</div>
                <div className="text-xs text-slate-500 mt-1">邀请用户加入组织</div>
              </button>
              <button onClick={() => setShowVdcForm(true)} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 hover:border-cyan-700 hover:bg-slate-800 transition-all text-left group">
                <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">📦</div>
                <div className="text-sm font-medium text-white">创建VDC</div>
                <div className="text-xs text-slate-500 mt-1">创建虚拟数据中心</div>
              </button>
              <button onClick={() => setActiveTab('billing')} className="bg-slate-800/50 border border-slate-700 rounded-xl p-4 hover:border-cyan-700 hover:bg-slate-800 transition-all text-left group">
                <div className="text-2xl mb-2 group-hover:scale-110 transition-transform">📊</div>
                <div className="text-sm font-medium text-white">查看账单</div>
                <div className="text-xs text-slate-500 mt-1">查看费用明细</div>
              </button>
            </div>
          </div>

          {/* 组织列表 */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-slate-300 mb-4">👥 组织列表</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">组织</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">描述</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">用户数</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">创建时间</th>
                  </tr>
                </thead>
                <tbody>
                  {orgs.map((org: any, i: number) => (
                    <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="text-white">{org[1]}</div>
                        <div className="text-xs text-slate-500">{org[0]}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-300">{org[2] || '-'}</td>
                      <td className="px-4 py-3 text-slate-300">{users.filter((u: any) => u[4] === org[0]).length}</td>
                      <td className="px-4 py-3"><span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-300 rounded">{org[5]}</span></td>
                      <td className="px-4 py-3 text-slate-400">{new Date(org[6] * 1000).toLocaleDateString()}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === 'resources' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-slate-300">📋 配额配置</h3>
              <button onClick={() => setShowQuotaForm(true)} className="px-3 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
                + 申请配额
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">对象</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">GPU上限</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">并发作业</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">日GPU时</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">Token配额</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">优先级</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {quotas.map((q: any, i: number) => (
                    <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-4 py-3">
                        <div className="text-white">{q[11] || q[10] || q[0]}</div>
                        <div className="text-xs text-slate-500">{q[10] ? '用户' : '组织'}</div>
                      </td>
                      <td className="px-4 py-3 text-cyan-300">{q[3]} 卡</td>
                      <td className="px-4 py-3 text-slate-300">{q[4]}</td>
                      <td className="px-4 py-3 text-amber-300">{q[5]}h</td>
                      <td className="px-4 py-3 text-purple-300">{q[6] >= 1000000 ? `${(q[6] / 1000000).toFixed(1)}M` : q[6] >= 1000 ? `${(q[6] / 1000).toFixed(0)}K` : q[6]}</td>
                      <td className="px-4 py-3">
                        <span className={`text-xs px-2 py-1 rounded ${q[7] >= 8 ? 'bg-red-900/50 text-red-300' : q[7] >= 5 ? 'bg-amber-900/50 text-amber-300' : 'bg-slate-800 text-slate-400'}`}>P{q[7]}</span>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => { setShowAdjustQuota(q); setQuotaForm({ maxGpus: q[3], maxConcurrentJobs: q[4], maxGpuHoursPerDay: q[5], maxTokenQuota: q[6], priority: q[7] }); }}
                          className="px-2 py-1 text-xs text-slate-400 hover:text-white border border-slate-700 rounded"
                        >
                          调整
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'billing' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">本月消费</div>
              <div className="text-2xl font-bold text-amber-300">¥{data?.billing?.monthCost?.toFixed(2) || '0.00'}</div>
              <div className="text-xs text-slate-500 mt-1">实时统计</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">账户余额</div>
              <div className="text-2xl font-bold text-emerald-300">¥{data?.wallet?.balance?.toFixed(2) || '0.00'}</div>
              <div className="text-xs text-slate-500 mt-1">预付费模式</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">待结算</div>
              <div className="text-2xl font-bold text-white">¥{data?.billing?.pending?.toFixed(2) || '0.00'}</div>
              <div className="text-xs text-slate-500 mt-1">本月未出账</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-sm text-slate-400">预算剩余</div>
              <div className="text-2xl font-bold text-cyan-300">{data?.budget?.remaining || 100}%</div>
              <div className="text-xs text-slate-500 mt-1">月度预算</div>
            </div>
          </div>
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <h3 className="text-sm font-medium text-slate-300 mb-3">📋 最近账单</h3>
            <div className="text-sm text-slate-400">账单数据将在每月1日生成，请稍后查看。</div>
          </div>
        </div>
      )}

      {activeTab === 'members' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-slate-300">👥 成员列表 ({users.length})</h3>
              <button onClick={() => setShowInviteForm(true)} className="px-3 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">+ 邀请成员</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">用户</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">邮箱</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">角色</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">团队</th>
                    <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u: any, i: number) => (
                    <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-4 py-3 text-white">{u[1]}</td>
                      <td className="px-4 py-3 text-slate-300">{u[2] || '-'}</td>
                      <td className="px-4 py-3"><span className="text-xs px-2 py-1 bg-slate-800 text-slate-300 rounded">{u[3]}</span></td>
                      <td className="px-4 py-3 text-slate-300">{u[5] || '-'}</td>
                      <td className="px-4 py-3"><span className="text-xs px-2 py-1 bg-emerald-900/50 text-emerald-300 rounded">{u[6]}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 配额申请弹窗 */}
      {showQuotaForm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowQuotaForm(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">📋 申请配额</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">GPU 上限（卡）</label>
                <input type="number" value={quotaForm.maxGpus} onChange={e => setQuotaForm({ ...quotaForm, maxGpus: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">并发作业数</label>
                <input type="number" value={quotaForm.maxConcurrentJobs} onChange={e => setQuotaForm({ ...quotaForm, maxConcurrentJobs: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">日 GPU 时长（小时）</label>
                <input type="number" value={quotaForm.maxGpuHoursPerDay} onChange={e => setQuotaForm({ ...quotaForm, maxGpuHoursPerDay: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Token 配额</label>
                <input type="number" value={quotaForm.maxTokenQuota} onChange={e => setQuotaForm({ ...quotaForm, maxTokenQuota: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleQuotaApply} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">提交申请</button>
                <button onClick={() => setShowQuotaForm(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 调整配额弹窗 */}
      {showAdjustQuota && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowAdjustQuota(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">调整配额</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">GPU 上限（卡）</label>
                <input type="number" value={quotaForm.maxGpus} onChange={e => setQuotaForm({ ...quotaForm, maxGpus: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">并发作业数</label>
                <input type="number" value={quotaForm.maxConcurrentJobs} onChange={e => setQuotaForm({ ...quotaForm, maxConcurrentJobs: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">日 GPU 时长（小时）</label>
                <input type="number" value={quotaForm.maxGpuHoursPerDay} onChange={e => setQuotaForm({ ...quotaForm, maxGpuHoursPerDay: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Token 配额</label>
                <input type="number" value={quotaForm.maxTokenQuota} onChange={e => setQuotaForm({ ...quotaForm, maxTokenQuota: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">优先级</label>
                <input type="number" value={quotaForm.priority} onChange={e => setQuotaForm({ ...quotaForm, priority: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={() => handleQuotaAdjust(showAdjustQuota[0])} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">保存</button>
                <button onClick={() => setShowAdjustQuota(null)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 邀请成员弹窗 */}
      {showInviteForm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowInviteForm(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">👤 邀请成员</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">邮箱</label>
                <input type="email" value={inviteForm.email} onChange={e => setInviteForm({ ...inviteForm, email: e.target.value })} placeholder="colleague@company.com" className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">角色</label>
                <select value={inviteForm.role} onChange={e => setInviteForm({ ...inviteForm, role: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                  <option value="user">普通用户</option>
                  <option value="org_admin">组织管理员</option>
                </select>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleInvite} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">发送邀请</button>
                <button onClick={() => setShowInviteForm(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 创建 VDC 弹窗 */}
      {showVdcForm && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowVdcForm(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">📦 创建 VDC</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">VDC 名称</label>
                <input value={vdcForm.name} onChange={e => setVdcForm({ ...vdcForm, name: e.target.value })} placeholder="my-vdc" className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">描述</label>
                <input value={vdcForm.description} onChange={e => setVdcForm({ ...vdcForm, description: e.target.value })} placeholder="描述" className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">区域</label>
                  <select value={vdcForm.region} onChange={e => setVdcForm({ ...vdcForm, region: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                    <option value="cn-north-1">华北-1</option>
                    <option value="cn-east-1">华东-1</option>
                    <option value="cn-south-1">华南-1</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">可用区</label>
                  <select value={vdcForm.az} onChange={e => setVdcForm({ ...vdcForm, az: e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                    <option value="az-1">AZ-1</option>
                    <option value="az-2">AZ-2</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">GPU 配额（卡）</label>
                <input type="number" value={vdcForm.gpuQuota} onChange={e => setVdcForm({ ...vdcForm, gpuQuota: +e.target.value })} className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleCreateVdc} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">创建</button>
                <button onClick={() => setShowVdcForm(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
