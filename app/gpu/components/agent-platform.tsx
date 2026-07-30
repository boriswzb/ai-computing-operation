'use client';

import { useState, useEffect, useCallback } from 'react';

export default function AgentPlatformPanel() {
  const [skills, setSkills] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'marketplace' | 'mySkills' | 'executions'>('marketplace');
  const [showForm, setShowForm] = useState(false);
  const [showInvoke, setShowInvoke] = useState(false);
  const [selectedSkill, setSelectedSkill] = useState<any>(null);
  const [invokeInput, setInvokeInput] = useState('');
  const [invokeResult, setInvokeResult] = useState('');
  const [form, setForm] = useState({ name: '', description: '', category: 'general', icon: '🤖', pricing_type: 'free', price_per_call: 0, prompt_template: '' });

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/agent/skills');
      const json = await res.json();
      if (json.success) setSkills(json.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handlePublish = async () => {
    try {
      const res = await fetch('/api/agent/skills', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, workflow_config: { prompt_template: form.prompt_template } }),
      });
      const json = await res.json();
      if (json.success) {
        setShowForm(false);
        fetchData();
        alert('Skill 已发布到广场');
      } else {
        alert('错误: ' + json.error);
      }
    } catch (e) {
      alert('发布失败');
    }
  };

  const handleInvoke = async () => {
    if (!selectedSkill) return;
    setInvokeResult('执行中...');
    try {
      const res = await fetch('/api/agent/invoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          skill_id: selectedSkill[0],
          input: invokeInput,
          org_id: 'org-default',
          user_id: 'user-admin',
        }),
      });
      const json = await res.json();
      if (json.success) {
        setInvokeResult(json.data.output + `\n\n[Token: ${json.data.tokens_used}] [费用: ¥${json.data.cost.toFixed(4)}] [耗时: ${json.data.duration_ms}ms]`);
      } else {
        setInvokeResult('执行失败: ' + json.error);
      }
    } catch (e) {
      setInvokeResult('执行失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const categoryLabels: Record<string, string> = {
    general: '通用', data_analysis: '数据分析', finance: '金融量化',
    content: '内容生成', code: '代码开发', agent: '智能体',
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        {[
          { id: 'marketplace', label: '🏪 Skill 广场', desc: '发现与订阅Skill' },
          { id: 'mySkills', label: '📦 我的 Skill', desc: '已发布的管理' },
          { id: 'executions', label: '⚡ 执行记录', desc: '运行历史' },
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
          <button onClick={() => setShowForm(!showForm)} className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
            + 发布 Skill
          </button>
        </div>
      </div>

      {/* 发布表单 */}
      {showForm && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
          <h3 className="text-sm font-medium text-white mb-4">🚀 发布新 Skill</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="text-xs text-slate-400">Skill 名称</label>
              <input type="text" value={form.name} placeholder="智能选股助手"
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
            <div>
              <label className="text-xs text-slate-400">分类</label>
              <select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                <option value="general">通用</option>
                <option value="finance">金融量化</option>
                <option value="data_analysis">数据分析</option>
                <option value="content">内容生成</option>
                <option value="code">代码开发</option>
                <option value="agent">智能体</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">定价模式</label>
              <select value={form.pricing_type} onChange={e => setForm({ ...form, pricing_type: e.target.value })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white">
                <option value="free">免费</option>
                <option value="per_call">按次付费</option>
                <option value="subscription">订阅</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400">单次价格(¥)</label>
              <input type="number" step="0.01" value={form.price_per_call}
                onChange={e => setForm({ ...form, price_per_call: parseFloat(e.target.value) || 0 })}
                className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
            </div>
          </div>
          <div className="mt-4">
            <label className="text-xs text-slate-400">Prompt 模板</label>
            <textarea value={form.prompt_template} placeholder="请分析以下股票... {input}"
              onChange={e => setForm({ ...form, prompt_template: e.target.value })}
              rows={3}
              className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white resize-none" />
          </div>
          <div className="mt-4">
            <label className="text-xs text-slate-400">描述</label>
            <input type="text" value={form.description} placeholder="简要描述功能"
              onChange={e => setForm({ ...form, description: e.target.value })}
              className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white" />
          </div>
          <div className="flex items-center gap-3 mt-4">
            <button onClick={handlePublish} className="px-4 py-2 text-sm bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg">发布</button>
            <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg">取消</button>
          </div>
        </div>
      )}

      {/* Skill 广场 */}
      {activeTab === 'marketplace' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {skills.length === 0 ? (
            <div className="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
              <div className="text-4xl mb-3">🏪</div>
              <div>广场暂无 Skill，点击"发布 Skill"成为第一个贡献者</div>
            </div>
          ) : (
            skills.map((skill: any, i: number) => (
              <div key={i} className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-cyan-700 transition-colors">
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">{skill[4] || '🤖'}</span>
                    <div>
                      <h4 className="text-sm font-medium text-white">{skill[1]}</h4>
                      <span className="text-xs text-slate-400">{skill[11] || 'platform'} · v{skill[12] || '1.0.0'}</span>
                    </div>
                  </div>
                  <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-300 rounded">
                    {categoryLabels[skill[3]] || skill[3]}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mb-4 line-clamp-2">{skill[2] || '暂无描述'}</p>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 text-xs text-slate-500">
                    <span>📞 {skill[14] || 0} 次调用</span>
                    <span>⭐ {Number(skill[15] || 5.0).toFixed(1)}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`text-xs ${skill[9] === 'free' ? 'text-emerald-400' : 'text-amber-300'}`}>
                      {skill[9] === 'free' ? '免费' : `¥${skill[10]}/次`}
                    </span>
                    <button
                      onClick={() => { setSelectedSkill(skill); setShowInvoke(true); setInvokeResult(''); setInvokeInput(''); }}
                      className="px-3 py-1 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded"
                    >
                      运行
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 我的 Skill */}
      {activeTab === 'mySkills' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
          <div className="text-4xl mb-3">📦</div>
          <div>已发布的 Skill 将在此展示</div>
        </div>
      )}

      {/* 执行记录 */}
      {activeTab === 'executions' && (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
          <div className="text-4xl mb-3">⚡</div>
          <div>Skill 执行历史记录</div>
        </div>
      )}

      {/* 运行弹窗 */}
      {showInvoke && selectedSkill && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-[600px] max-h-[80vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-medium text-white">⚡ 运行: {selectedSkill[1]}</h3>
              <button onClick={() => setShowInvoke(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="text-xs text-slate-400">输入</label>
                <textarea value={invokeInput} placeholder="输入内容..."
                  onChange={e => setInvokeInput(e.target.value)}
                  rows={4}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white resize-none" />
              </div>
              <button onClick={handleInvoke} className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg">
                执行
              </button>
              {invokeResult && (
                <div className="bg-slate-800 rounded-lg p-4">
                  <pre className="text-xs text-slate-300 whitespace-pre-wrap">{invokeResult}</pre>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
