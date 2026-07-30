'use client';

import { useState, useEffect, useCallback } from 'react';

interface ApiKey {
  id: string;
  name: string;
  key_value: string;
  permissions: string;
  rate_limit_rpm: number;
  status: string;
  created_at: number;
  last_used_at: number | null;
}

interface UsageStats {
  totalRequests: number;
  totalTokens: number;
  totalCost: number;
  avgLatency: number;
  recentRequests: any[];
}

export default function DeveloperPortal() {
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [usage, setUsage] = useState<UsageStats | null>(null);
  const [models, setModels] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'overview' | 'api-keys' | 'models' | 'docs'>('overview');
  const [showCreateKey, setShowCreateKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [keysRes, usageRes, modelsRes] = await Promise.all([
        fetch('/api/gpu/api-keys'),
        fetch('/api/v1/analytics/requests?period=month'),
        fetch('/api/v1/models'),
      ]);
      const keys = await keysRes.json();
      const usageData = await usageRes.json();
      const modelsData = await modelsRes.json();
      if (keys.success) setApiKeys(keys.data || []);
      if (usageData.success) setUsage(usageData.data);
      if (modelsData.object === 'list') setModels(modelsData.data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleCreateKey = async () => {
    if (!newKeyName.trim()) return;
    try {
      const res = await fetch('/api/gpu/api-keys', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newKeyName, org_id: 'org-default', user_id: 'user-admin' }),
      });
      const json = await res.json();
      if (json.success) {
        setShowCreateKey(false);
        setNewKeyName('');
        fetchData();
      }
    } catch (e) {
      alert('创建失败');
    }
  };

  const handleRevokeKey = async (id: string) => {
    if (!confirm('确定吊销此 API Key？')) return;
    await fetch(`/api/gpu/api-keys/${id}`, { method: 'DELETE' });
    fetchData();
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(text);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const maskKey = (key: string) => key.slice(0, 8) + '••••••••' + key.slice(-4);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  return (
    <div className="space-y-6">
      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'overview', label: '📊 用量概览' },
          { id: 'api-keys', label: '🔑 API Keys' },
          { id: 'models', label: '🧠 模型广场' },
          { id: 'docs', label: '📖 API 文档' },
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

      {/* 用量概览 */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">本月请求</div>
              <div className="text-2xl font-bold text-white">{usage?.totalRequests?.toLocaleString() || 0}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">Token 消耗</div>
              <div className="text-2xl font-bold text-cyan-400">{((usage?.totalTokens || 0) / 1000).toFixed(1)}K</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">总费用</div>
              <div className="text-2xl font-bold text-amber-400">¥{((usage?.totalCost || 0)).toFixed(2)}</div>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="text-xs text-slate-400">平均延迟</div>
              <div className="text-2xl font-bold text-emerald-400">{usage?.avgLatency?.toFixed(0) || 0}ms</div>
            </div>
          </div>

          {/* 快速开始 */}
          <div className="bg-gradient-to-r from-cyan-900/30 to-blue-900/30 border border-cyan-800 rounded-xl p-6">
            <h3 className="text-lg font-bold text-white mb-3">🚀 快速开始</h3>
            <div className="space-y-3 text-sm">
              <div className="bg-slate-900 rounded-lg p-3">
                <div className="text-xs text-slate-400 mb-1">1. 安装 SDK</div>
                <code className="text-cyan-300">pip install openai</code>
              </div>
              <div className="bg-slate-900 rounded-lg p-3">
                <div className="text-xs text-slate-400 mb-1">2. 配置客户端（替换 base_url 和 api_key）</div>
                <pre className="text-cyan-300 text-xs overflow-x-auto">{`from openai import OpenAI
client = OpenAI(
    api_key="YOUR_API_KEY",
    base_url="https://ai4uclassroom.com/api/v1"
)`}</pre>
              </div>
              <div className="bg-slate-900 rounded-lg p-3">
                <div className="text-xs text-slate-400 mb-1">3. 调用模型</div>
                <pre className="text-cyan-300 text-xs overflow-x-auto">{`response = client.chat.completions.create(
    model="deepseek-chat",
    messages=[{"role": "user", "content": "Hello"}]
)
print(response.choices[0].message.content)`}</pre>
              </div>
            </div>
          </div>

          {/* 最近请求 */}
          {usage?.recentRequests?.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h3 className="text-sm font-medium text-white mb-3">最近请求</h3>
              <div className="space-y-2">
                {usage.recentRequests.slice(0, 5).map((req: any, i: number) => (
                  <div key={i} className="flex items-center justify-between text-xs py-2 border-b border-slate-800">
                    <span className="text-slate-300">{req.model_requested || req[3]}</span>
                    <span className="text-slate-500">{req.created_at ? new Date(req.created_at * 1000).toLocaleString() : ''}</span>
                    <span className={`${req.status_code === 200 ? 'text-emerald-400' : 'text-red-400'}`}>
                      {req.status_code || 200}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* API Keys 管理 */}
      {activeTab === 'api-keys' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-white">API Keys ({apiKeys.length})</h3>
            <button
              onClick={() => setShowCreateKey(true)}
              className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
            >
              + 创建 API Key
            </button>
          </div>

          {showCreateKey && (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center gap-3">
                <input
                  type="text"
                  value={newKeyName}
                  onChange={e => setNewKeyName(e.target.value)}
                  placeholder="Key 名称（如：生产环境）"
                  className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                />
                <button onClick={handleCreateKey} className="px-4 py-2 text-sm bg-emerald-600 text-white rounded-lg">创建</button>
                <button onClick={() => setShowCreateKey(false)} className="px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          )}

          <div className="space-y-3">
            {apiKeys.length === 0 ? (
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
                <div className="text-4xl mb-3">🔑</div>
                <div>暂无 API Key，点击上方按钮创建</div>
              </div>
            ) : (
              apiKeys.map(key => (
                <div key={key.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm font-medium text-white">{key.name}</div>
                      <div className="flex items-center gap-2 mt-1">
                        <code className="text-xs text-cyan-300 bg-slate-800 px-2 py-0.5 rounded font-mono">
                          {maskKey(key.key_value)}
                        </code>
                        <button
                          onClick={() => copyToClipboard(key.key_value)}
                          className="text-xs text-slate-400 hover:text-white"
                        >
                          {copiedKey === key.key_value ? '✓ 已复制' : '复制'}
                        </button>
                      </div>
                      <div className="text-xs text-slate-500 mt-1">
                        限流: {key.rate_limit_rpm} RPM · 权限: {JSON.parse(key.permissions || '[]').join(', ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs px-2 py-0.5 rounded ${key.status === 'active' ? 'bg-emerald-900 text-emerald-400' : 'bg-red-900 text-red-400'}`}>
                        {key.status}
                      </span>
                      <button
                        onClick={() => handleRevokeKey(key.id)}
                        className="text-xs text-red-400 hover:text-red-300"
                      >
                        吊销
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 模型广场 */}
      {activeTab === 'models' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {models.length === 0 ? (
              <div className="col-span-full bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
                <div className="text-4xl mb-3">🧠</div>
                <div>暂无可用模型</div>
              </div>
            ) : (
              models.map((m: any) => (
                <div key={m.id} className="bg-slate-900 border border-slate-800 rounded-xl p-4 hover:border-cyan-700 transition-colors">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-300 rounded">{m.type || 'llm'}</span>
                    <span className="text-xs text-slate-500">{(m.context_length / 1000).toFixed(0)}K</span>
                  </div>
                  <h4 className="text-sm font-medium text-white mb-1">{m.id}</h4>
                  <p className="text-xs text-slate-400">提供方: {m.owned_by}</p>
                  <p className="text-xs text-slate-500 mt-1">参数: {m.parameter_count}</p>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* API 文档 */}
      {activeTab === 'docs' && (
        <div className="space-y-4">
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6">
            <h3 className="text-lg font-bold text-white mb-4">📖 API 参考</h3>
            
            <div className="space-y-6">
              <div>
                <h4 className="text-sm font-medium text-cyan-400 mb-2">聊天补全</h4>
                <div className="bg-slate-800 rounded-lg p-3">
                  <code className="text-xs text-emerald-400">POST /api/v1/chat/completions</code>
                </div>
                <pre className="bg-slate-800 rounded-lg p-3 mt-2 text-xs text-slate-300 overflow-x-auto">{`curl https://ai4uclassroom.com/api/v1/chat/completions \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "deepseek-chat",
    "messages": [{"role": "user", "content": "Hello"}],
    "temperature": 0.7
  }'`}</pre>
              </div>

              <div>
                <h4 className="text-sm font-medium text-cyan-400 mb-2">模型列表</h4>
                <div className="bg-slate-800 rounded-lg p-3">
                  <code className="text-xs text-emerald-400">GET /api/v1/models</code>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-medium text-cyan-400 mb-2">错误码</h4>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-slate-400 border-b border-slate-700">
                        <th className="pb-2">状态码</th>
                        <th className="pb-2">含义</th>
                      </tr>
                    </thead>
                    <tbody className="text-slate-300">
                      <tr className="border-b border-slate-800"><td className="py-2">401</td><td>API Key 无效</td></tr>
                      <tr className="border-b border-slate-800"><td className="py-2">429</td><td>请求频率超限</td></tr>
                      <tr className="border-b border-slate-800"><td className="py-2">500</td><td>服务器内部错误</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
