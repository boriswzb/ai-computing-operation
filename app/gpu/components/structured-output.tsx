'use client';

import { useState, useEffect, useCallback } from 'react';

interface Schema {
  id: string;
  name: string;
  description: string;
  schema_definition: Record<string, any>;
  use_count: number;
  total_validations: number;
  success_validations: number;
  created_at: number;
  updated_at: number;
}

interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export default function StructuredOutputPanel() {
  const [schemas, setSchemas] = useState<Schema[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'list' | 'detail' | 'validate' | 'docs'>('list');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedSchema, setSelectedSchema] = useState<Schema | null>(null);
  const [message, setMessage] = useState('');

  // Create form state
  const [formName, setFormName] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formSchema, setFormSchema] = useState('{\n  "type": "object",\n  "properties": {\n    "answer": { "type": "string" }\n  },\n  "required": ["answer"]\n}');

  // Validation tool state
  const [validateData, setValidateData] = useState('{\n  "answer": "Hello world"\n}');
  const [validateSchemaId, setValidateSchemaId] = useState('');
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [validating, setValidating] = useState(false);

  const fetchSchemas = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/schemas');
      const json = await res.json();
      if (json.success) {
        setSchemas(json.data || []);
      }
    } catch (e) {
      console.error('fetchSchemas error:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSchemas(); }, [fetchSchemas]);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handleCreateSchema = async () => {
    if (!formName.trim()) {
      showMsg('请输入 Schema 名称');
      return;
    }
    let parsedSchema: Record<string, any>;
    try {
      parsedSchema = JSON.parse(formSchema);
    } catch {
      showMsg('Schema 定义不是有效的 JSON');
      return;
    }
    try {
      const res = await fetch('/api/v1/schemas', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: formName, description: formDesc, schema_definition: parsedSchema }),
      });
      const json = await res.json();
      if (json.success) {
        setShowCreateModal(false);
        setFormName('');
        setFormDesc('');
        setFormSchema('{\n  "type": "object",\n  "properties": {\n    "answer": { "type": "string" }\n  },\n  "required": ["answer"]\n}');
        showMsg('Schema 创建成功');
        fetchSchemas();
      } else {
        showMsg('创建失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('创建失败');
    }
  };

  const handleDeleteSchema = async (id: string) => {
    if (!confirm('确定删除此 Schema？此操作不可恢复。')) return;
    try {
      const res = await fetch(`/api/v1/schemas/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (json.success) {
        showMsg('Schema 已删除');
        if (selectedSchema?.id === id) setSelectedSchema(null);
        fetchSchemas();
      } else {
        showMsg('删除失败: ' + (json.error || '未知错误'));
      }
    } catch (e) {
      showMsg('删除失败');
    }
  };

  const handleValidate = async () => {
    if (!validateData.trim()) {
      showMsg('请输入要验证的 JSON 数据');
      return;
    }
    let parsedData: any;
    try {
      parsedData = JSON.parse(validateData);
    } catch {
      showMsg('输入数据不是有效的 JSON');
      return;
    }
    setValidating(true);
    setValidationResult(null);
    try {
      const res = await fetch('/api/v1/schemas/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ schema_id: validateSchemaId, data: parsedData }),
      });
      const json = await res.json();
      if (json.success) {
        setValidationResult(json.data);
      } else {
        setValidationResult({ valid: false, errors: [json.error || '验证失败'] });
      }
    } catch (e) {
      setValidationResult({ valid: false, errors: ['网络请求失败'] });
    } finally {
      setValidating(false);
    }
  };

  const formatTimestamp = (ts: number) => {
    if (!ts) return '-';
    return new Date(ts * 1000).toLocaleString('zh-CN');
  };

  const formatJSON = (obj: any) => JSON.stringify(obj, null, 2);

  if (loading) return <div className="text-center py-20 text-slate-400">加载 Schema 数据中...</div>;

  return (
    <div className="space-y-6">
      {/* 消息提示 */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* Tab切换 */}
      <div className="flex items-center gap-2">
        {[
          { id: 'list', label: '📋 Schema 列表' },
          { id: 'detail', label: '🔍 Schema 详情' },
          { id: 'validate', label: '✅ 在线验证' },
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

      {/* Schema 列表 */}
      {activeTab === 'list' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-medium text-white">结构化输出 Schema ({schemas.length})</h3>
            <button
              onClick={() => setShowCreateModal(true)}
              className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
            >
              + 创建 Schema
            </button>
          </div>

          {schemas.length === 0 ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
              <div className="text-4xl mb-3">📐</div>
              <div>暂无 Schema，点击上方按钮创建</div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {schemas.map(schema => (
                <div key={schema.id} className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-cyan-700 transition-colors">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1 min-w-0">
                      <h4 className="text-sm font-medium text-white truncate">{schema.name}</h4>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">{schema.description || '无描述'}</p>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mb-4">
                    <div className="bg-slate-800 rounded-lg px-3 py-2">
                      <div className="text-[10px] text-slate-500">使用次数</div>
                      <div className="text-sm font-bold text-cyan-400">{schema.use_count || 0}</div>
                    </div>
                    <div className="bg-slate-800 rounded-lg px-3 py-2">
                      <div className="text-[10px] text-slate-500">验证成功率</div>
                      <div className="text-sm font-bold text-emerald-400">
                        {schema.total_validations > 0
                          ? ((schema.success_validations / schema.total_validations) * 100).toFixed(1)
                          : '—'}%
                      </div>
                    </div>
                  </div>

                  <div className="text-[10px] text-slate-500 mb-3">
                    创建于 {formatTimestamp(schema.created_at)}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => { setSelectedSchema(schema); setActiveTab('detail'); }}
                      className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors"
                    >
                      详情
                    </button>
                    <button
                      onClick={() => { setValidateSchemaId(schema.id); setActiveTab('validate'); }}
                      className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors"
                    >
                      验证
                    </button>
                    <button
                      onClick={() => handleDeleteSchema(schema.id)}
                      className="px-3 py-1.5 text-xs text-red-400 hover:text-red-300 border border-red-900/50 hover:border-red-700 rounded transition-colors"
                    >
                      删除
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Schema 详情 */}
      {activeTab === 'detail' && (
        <div className="space-y-4">
          {!selectedSchema ? (
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center text-slate-500">
              <div className="text-4xl mb-3">🔍</div>
              <div>请从列表中选择一个 Schema 查看详情</div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium text-white">Schema: {selectedSchema.name}</h3>
                <button
                  onClick={() => setActiveTab('list')}
                  className="px-3 py-1.5 text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 rounded transition-colors"
                >
                  ← 返回列表
                </button>
              </div>

              {/* 基本信息 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h4 className="text-xs font-medium text-slate-400 mb-3">基本信息</h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <div className="text-[10px] text-slate-500">名称</div>
                    <div className="text-sm text-white mt-0.5">{selectedSchema.name}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">描述</div>
                    <div className="text-sm text-slate-300 mt-0.5">{selectedSchema.description || '—'}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">创建时间</div>
                    <div className="text-sm text-slate-300 mt-0.5">{formatTimestamp(selectedSchema.created_at)}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500">更新时间</div>
                    <div className="text-sm text-slate-300 mt-0.5">{formatTimestamp(selectedSchema.updated_at)}</div>
                  </div>
                </div>
              </div>

              {/* Schema 定义 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h4 className="text-xs font-medium text-slate-400 mb-3">Schema 定义 (JSON)</h4>
                <pre className="bg-slate-800 rounded-lg p-4 text-xs text-cyan-300 overflow-x-auto font-mono leading-relaxed">
                  {formatJSON(selectedSchema.schema_definition)}
                </pre>
              </div>

              {/* 验证统计 */}
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <h4 className="text-xs font-medium text-slate-400 mb-3">验证统计</h4>
                <div className="grid grid-cols-3 gap-4">
                  <div className="bg-slate-800 rounded-lg p-4 text-center">
                    <div className="text-[10px] text-slate-500 mb-1">总验证次数</div>
                    <div className="text-xl font-bold text-white">{selectedSchema.total_validations || 0}</div>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-4 text-center">
                    <div className="text-[10px] text-slate-500 mb-1">成功次数</div>
                    <div className="text-xl font-bold text-emerald-400">{selectedSchema.success_validations || 0}</div>
                  </div>
                  <div className="bg-slate-800 rounded-lg p-4 text-center">
                    <div className="text-[10px] text-slate-500 mb-1">成功率</div>
                    <div className="text-xl font-bold text-cyan-400">
                      {selectedSchema.total_validations > 0
                        ? ((selectedSchema.success_validations / selectedSchema.total_validations) * 100).toFixed(1)
                        : '—'}%
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* 在线验证工具 */}
      {activeTab === 'validate' && (
        <div className="space-y-4">
          <h3 className="text-sm font-medium text-white">✅ 在线验证工具</h3>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* 输入区 */}
            <div className="space-y-4">
              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <label className="text-xs font-medium text-slate-400 mb-2 block">选择 Schema</label>
                <select
                  value={validateSchemaId}
                  onChange={e => setValidateSchemaId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white focus:border-cyan-600 focus:outline-none"
                >
                  <option value="">-- 选择要验证的 Schema --</option>
                  {schemas.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
                <label className="text-xs font-medium text-slate-400 mb-2 block">待验证的 JSON 数据</label>
                <textarea
                  value={validateData}
                  onChange={e => setValidateData(e.target.value)}
                  rows={12}
                  placeholder='{"answer": "Hello world"}'
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500 focus:border-cyan-600 focus:outline-none resize-none font-mono"
                />
              </div>

              <button
                onClick={handleValidate}
                disabled={validating || !validateSchemaId}
                className="w-full px-4 py-2.5 text-sm bg-cyan-600 hover:bg-cyan-500 disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-lg transition-colors"
              >
                {validating ? '验证中...' : '🔍 开始验证'}
              </button>
            </div>

            {/* 结果区 */}
            <div className="bg-slate-900 border border-slate-800 rounded-xl p-5">
              <h4 className="text-xs font-medium text-slate-400 mb-3">验证结果</h4>
              {!validationResult ? (
                <div className="text-center py-16 text-slate-500 text-sm">
                  <div className="text-3xl mb-2">📋</div>
                  选择 Schema 并输入数据后点击验证
                </div>
              ) : (
                <div className="space-y-4">
                  <div className={`flex items-center gap-2 px-4 py-3 rounded-lg ${
                    validationResult.valid
                      ? 'bg-emerald-900/30 border border-emerald-700'
                      : 'bg-red-900/30 border border-red-700'
                  }`}>
                    <span className="text-lg">{validationResult.valid ? '✅' : '❌'}</span>
                    <span className={`text-sm font-medium ${validationResult.valid ? 'text-emerald-400' : 'text-red-400'}`}>
                      {validationResult.valid ? '验证通过 (Valid)' : '验证失败 (Invalid)'}
                    </span>
                  </div>

                  {validationResult.errors.length > 0 && (
                    <div className="space-y-2">
                      <div className="text-xs text-slate-400">错误信息:</div>
                      {validationResult.errors.map((err, i) => (
                        <div key={i} className="bg-red-900/20 border border-red-900/50 rounded-lg px-3 py-2 text-xs text-red-300 font-mono">
                          {err}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* API 文档 */}
      {activeTab === 'docs' && (
        <div className="space-y-4">
          <h3 className="text-sm font-medium text-white">📖 API 文档 — 结构化输出 (Structured Output)</h3>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-6">
            {/* 概述 */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">概述</h4>
              <p className="text-sm text-slate-300 leading-relaxed">
                结构化输出功能允许你通过 JSON Schema 定义模型输出的格式，确保返回结果严格符合预期结构。
                通过 <code className="text-cyan-300 bg-slate-800 px-1.5 py-0.5 rounded text-xs">response_format</code> 参数，
                模型将生成符合指定 Schema 的 JSON 响应。
              </p>
            </div>

            {/* 使用方式 */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">使用方式</h4>
              <div className="bg-slate-800 rounded-lg p-3 mb-2">
                <code className="text-xs text-emerald-400">POST /api/v1/chat/completions</code>
              </div>
              <pre className="bg-slate-800 rounded-lg p-4 text-xs text-slate-300 overflow-x-auto font-mono leading-relaxed">{`curl https://ai4uclassroom.com/api/v1/chat/completions \\\\
  -H "Authorization: Bearer $YOUR_API_KEY" \\\\
  -H "Content-Type: application/json" \\\\
  -d '{
    "model": "deepseek-chat",
    "messages": [
      {"role": "user", "content": "什么是量子计算？用JSON格式回答"}
    ],
    "response_format": {
      "type": "json_schema",
      "json_schema": {
        "name": "quantum_explanation",
        "strict": true,
        "schema": {
          "type": "object",
          "properties": {
            "topic": { "type": "string" },
            "summary": { "type": "string" },
            "key_concepts": {
              "type": "array",
              "items": { "type": "string" }
            }
          },
          "required": ["topic", "summary", "key_concepts"],
          "additionalProperties": false
        }
      }
    }
  }'`}</pre>
            </div>

            {/* 响应示例 */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">响应示例</h4>
              <pre className="bg-slate-800 rounded-lg p-4 text-xs text-slate-300 overflow-x-auto font-mono leading-relaxed">{`{
  "id": "chatcmpl-xxx",
  "choices": [{
    "message": {
      "role": "assistant",
      "content": "{\\"topic\\":\\"量子计算\\",\\"summary\\":\\"...\\",\\"key_concepts\\":[...]}"
    }
  }]
}`}</pre>
            </div>

            {/* 使用已保存的 Schema */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">引用已保存的 Schema</h4>
              <p className="text-sm text-slate-300 mb-2">
                如果你已创建并保存了 Schema，可以通过 Schema ID 直接引用：
              </p>
              <pre className="bg-slate-800 rounded-lg p-4 text-xs text-slate-300 overflow-x-auto font-mono leading-relaxed">{`"response_format": {
  "type": "json_schema",
  "json_schema": {
    "schema_id": "your-schema-id-here"
  }
}`}</pre>
            </div>

            {/* 注意事项 */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">注意事项</h4>
              <ul className="space-y-2 text-sm text-slate-300">
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>Schema 必须符合 <code className="text-cyan-300 bg-slate-800 px-1 rounded text-xs">JSON Schema Draft 2020-12</code> 规范</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>建议开启 <code className="text-cyan-300 bg-slate-800 px-1 rounded text-xs">strict: true</code> 确保严格模式验证</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>使用 <code className="text-cyan-300 bg-slate-800 px-1 rounded text-xs">additionalProperties: false</code> 防止模型输出未定义字段</span>
                </li>
                <li className="flex items-start gap-2">
                  <span className="text-amber-400 mt-0.5">•</span>
                  <span>复杂 Schema 可能增加响应延迟，建议保持结构简洁</span>
                </li>
              </ul>
            </div>

            {/* API 端点 */}
            <div>
              <h4 className="text-sm font-medium text-cyan-400 mb-2">Schema 管理 API</h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-slate-400 border-b border-slate-700">
                      <th className="pb-2 font-medium">方法</th>
                      <th className="pb-2 font-medium">端点</th>
                      <th className="pb-2 font-medium">说明</th>
                    </tr>
                  </thead>
                  <tbody className="text-slate-300">
                    <tr className="border-b border-slate-800">
                      <td className="py-2"><span className="text-emerald-400 font-mono">GET</span></td>
                      <td className="py-2 font-mono">/api/v1/schemas</td>
                      <td className="py-2">获取所有 Schema 列表</td>
                    </tr>
                    <tr className="border-b border-slate-800">
                      <td className="py-2"><span className="text-cyan-400 font-mono">POST</span></td>
                      <td className="py-2 font-mono">/api/v1/schemas</td>
                      <td className="py-2">创建新 Schema</td>
                    </tr>
                    <tr className="border-b border-slate-800">
                      <td className="py-2"><span className="text-amber-400 font-mono">GET</span></td>
                      <td className="py-2 font-mono">/api/v1/schemas/&#123;id&#125;</td>
                      <td className="py-2">获取单个 Schema 详情</td>
                    </tr>
                    <tr className="border-b border-slate-800">
                      <td className="py-2"><span className="text-rose-400 font-mono">DELETE</span></td>
                      <td className="py-2 font-mono">/api/v1/schemas/&#123;id&#125;</td>
                      <td className="py-2">删除 Schema</td>
                    </tr>
                    <tr className="border-b border-slate-800">
                      <td className="py-2"><span className="text-purple-400 font-mono">POST</span></td>
                      <td className="py-2 font-mono">/api/v1/schemas/validate</td>
                      <td className="py-2">在线验证数据是否符合 Schema</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 创建 Schema 模态框 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl p-6 w-full max-w-2xl max-h-[85vh] overflow-y-auto mx-4">
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-lg font-bold text-white">创建 Schema</h3>
              <button
                onClick={() => setShowCreateModal(false)}
                className="text-slate-400 hover:text-white text-xl leading-none"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-medium text-slate-400 mb-1 block">Schema 名称 *</label>
                <input
                  type="text"
                  value={formName}
                  onChange={e => setFormName(e.target.value)}
                  placeholder="如: qa_response"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500 focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 mb-1 block">描述</label>
                <input
                  type="text"
                  value={formDesc}
                  onChange={e => setFormDesc(e.target.value)}
                  placeholder="如: 问答回复的标准格式"
                  className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500 focus:border-cyan-600 focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-slate-400 mb-1 block">JSON Schema 定义 *</label>
                <textarea
                  value={formSchema}
                  onChange={e => setFormSchema(e.target.value)}
                  rows={14}
                  placeholder='{"type": "object", "properties": {...}}'
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-cyan-300 placeholder-slate-500 focus:border-cyan-600 focus:outline-none resize-none font-mono"
                />
                <p className="text-[10px] text-slate-500 mt-1">请输入符合 JSON Schema Draft 2020-12 规范的定义</p>
              </div>

              <div className="flex items-center gap-3 pt-2">
                <button
                  onClick={handleCreateSchema}
                  className="px-5 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
                >
                  创建
                </button>
                <button
                  onClick={() => setShowCreateModal(false)}
                  className="px-5 py-2 text-sm bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors"
                >
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
