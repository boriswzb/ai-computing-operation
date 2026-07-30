'use client';

import { useState, useEffect, useCallback } from 'react';

interface MarketplaceModel {
  id: string;
  name: string;
  provider: string;
  parameter_count: string;
  description: string;
  category: string;
  downloads: number;
  rating: number;
  rating_count: number;
  created_at: string;
  updated_at: string;
  tags: string[];
  model_type: string;
  context_length: number;
  memory_requirement_gb: number;
  quantization: string;
  versions: ModelVersion[];
  reviews: ModelReview[];
  usage_stats: {
    total_requests: number;
    avg_latency_ms: number;
    uptime_pct: number;
  };
}

interface ModelVersion {
  id: string;
  version: string;
  size_gb: number;
  released_at: string;
  framework: string;
}

interface ModelReview {
  id: string;
  user: string;
  rating: number;
  comment: string;
  created_at: string;
}

interface Category {
  id: string;
  name: string;
  icon: string;
  count: number;
}

export default function ModelMarketplace() {
  const [models, setModels] = useState<MarketplaceModel[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'popular' | 'newest' | 'rating'>('popular');
  const [selectedModel, setSelectedModel] = useState<MarketplaceModel | null>(null);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [showDeployModal, setShowDeployModal] = useState(false);
  const [deployingModel, setDeployingModel] = useState<MarketplaceModel | null>(null);
  const [message, setMessage] = useState('');
  const [publishForm, setPublishForm] = useState({
    name: '',
    provider: '',
    description: '',
    category: '',
    parameter_count: '',
    model_type: 'llm',
    context_length: 8192,
    memory_requirement_gb: 0,
    tags: '',
  });
  const [deployForm, setDeployForm] = useState({
    replicas: 1,
    gpu_model: 'H100',
    min_replicas: 1,
    max_replicas: 4,
  });

  const fetchData = useCallback(async () => {
    try {
      const [modelsRes, categoriesRes] = await Promise.all([
        fetch('/api/v1/marketplace'),
        fetch('/api/v1/marketplace/categories'),
      ]);

      if (modelsRes.ok) {
        const modelsJson = await modelsRes.json();
        setModels(modelsJson.data || modelsJson || []);
      }
      if (categoriesRes.ok) {
        const categoriesJson = await categoriesRes.json();
        setCategories(categoriesJson.data || categoriesJson || []);
      }
    } catch (e) {
      console.error('Failed to fetch marketplace data:', e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
    const interval = setInterval(fetchData, 60000);
    return () => clearInterval(interval);
  }, [fetchData]);

  const showMsg = (msg: string) => {
    setMessage(msg);
    setTimeout(() => setMessage(''), 3000);
  };

  const handlePublishModel = async () => {
    try {
      const res = await fetch('/api/v1/marketplace', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...publishForm,
          tags: publishForm.tags.split(',').map(t => t.trim()).filter(Boolean),
        }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg('模型已发布到市场');
        setShowPublishModal(false);
        setPublishForm({ name: '', provider: '', description: '', category: '', parameter_count: '', model_type: 'llm', context_length: 8192, memory_requirement_gb: 0, tags: '' });
        fetchData();
      } else {
        showMsg('发布失败: ' + (json.error || '未知错误'));
      }
    } catch {
      showMsg('发布失败');
    }
  };

  const handleDeploy = async () => {
    if (!deployingModel) return;
    try {
      const res = await fetch('/api/v1/marketplace/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model_id: deployingModel.id,
          ...deployForm,
        }),
      });
      const json = await res.json();
      if (json.success) {
        showMsg(`已部署 ${deployingModel.name}`);
        setShowDeployModal(false);
        setDeployingModel(null);
      } else {
        showMsg('部署失败: ' + (json.error || '未知错误'));
      }
    } catch {
      showMsg('部署失败');
    }
  };

  // Filter and sort models
  const filteredModels = models
    .filter(m => {
      const matchesSearch = !searchQuery ||
        m.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.provider.toLowerCase().includes(searchQuery.toLowerCase()) ||
        m.description.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = selectedCategory === 'all' || m.category === selectedCategory;
      return matchesSearch && matchesCategory;
    })
    .sort((a, b) => {
      switch (sortBy) {
        case 'popular': return b.downloads - a.downloads;
        case 'newest': return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
        case 'rating': return b.rating - a.rating;
        default: return 0;
      }
    });

  const renderStars = (rating: number) => {
    return (
      <div className="flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map(star => (
          <span key={star} className={`text-xs ${star <= Math.round(rating) ? 'text-amber-400' : 'text-slate-600'}`}>
            ★
          </span>
        ))}
        <span className="text-xs text-slate-400 ml-1">{rating.toFixed(1)}</span>
      </div>
    );
  };

  const formatDownloads = (count: number) => {
    if (count >= 1000000) return `${(count / 1000000).toFixed(1)}M`;
    if (count >= 1000) return `${(count / 1000).toFixed(1)}K`;
    return count.toString();
  };

  const typeLabels: Record<string, string> = {
    llm: '大语言模型', vlm: '视觉语言模型', embedding: '嵌入模型',
    audio: '音频模型', image: '图像模型', video: '视频模型', code: '代码模型',
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载模型市场中...</div>;

  return (
    <div className="space-y-6">
      {/* Message Toast */}
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <span>🏪</span> 模型市场
          </h2>
          <p className="text-xs text-slate-400 mt-1">发现、评估和部署社区共享的AI模型</p>
        </div>
        <button
          onClick={() => setShowPublishModal(true)}
          className="px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
        >
          + 发布模型
        </button>
      </div>

      {/* Search & Filters Bar */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-4">
        <div className="flex flex-col md:flex-row gap-3">
          {/* Search */}
          <div className="flex-1 relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">🔍</span>
            <input
              type="text"
              placeholder="搜索模型名称、提供方、描述..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-600 focus:outline-none transition-colors"
            />
          </div>

          {/* Category Filter */}
          <select
            value={selectedCategory}
            onChange={e => setSelectedCategory(e.target.value)}
            className="px-3 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-white focus:border-cyan-600 focus:outline-none"
          >
            <option value="all">全部分类</option>
            {categories.map(cat => (
              <option key={cat.id} value={cat.id}>{cat.icon} {cat.name} ({cat.count})</option>
            ))}
          </select>

          {/* Sort */}
          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as any)}
            className="px-3 py-2 text-sm bg-slate-800 border border-slate-700 rounded-lg text-white focus:border-cyan-600 focus:outline-none"
          >
            <option value="popular">🔥 最受欢迎</option>
            <option value="newest">🆕 最新发布</option>
            <option value="rating">⭐ 最高评分</option>
          </select>
        </div>

        {/* Category Quick Tags */}
        <div className="flex flex-wrap gap-2 mt-3">
          <button
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1 text-xs rounded-full transition-colors ${
              selectedCategory === 'all'
                ? 'bg-cyan-600 text-white'
                : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
            }`}
          >
            全部
          </button>
          {categories.map(cat => (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`px-3 py-1 text-xs rounded-full transition-colors ${
                selectedCategory === cat.id
                  ? 'bg-cyan-600 text-white'
                  : 'bg-slate-800 text-slate-400 hover:text-white border border-slate-700'
              }`}
            >
              {cat.icon} {cat.name}
            </button>
          ))}
        </div>
      </div>

      {/* Results Count */}
      <div className="text-xs text-slate-500">
        共 {filteredModels.length} 个模型
      </div>

      {/* Model Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredModels.map(model => (
          <div
            key={model.id}
            className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-cyan-700 transition-all cursor-pointer group"
            onClick={() => setSelectedModel(model)}
          >
            {/* Card Header */}
            <div className="flex items-start justify-between mb-3">
              <div className="flex items-center gap-2">
                <span className="text-2xl">🤖</span>
                <div>
                  <h3 className="text-sm font-semibold text-white group-hover:text-cyan-300 transition-colors">
                    {model.name}
                  </h3>
                  <p className="text-xs text-slate-500">{model.provider}</p>
                </div>
              </div>
              <span className="text-xs px-2 py-0.5 bg-slate-800 text-slate-400 rounded border border-slate-700">
                {typeLabels[model.model_type] || model.model_type}
              </span>
            </div>

            {/* Description */}
            <p className="text-xs text-slate-400 mb-3 line-clamp-2">
              {model.description}
            </p>

            {/* Stats Row */}
            <div className="flex items-center justify-between mb-3">
              {renderStars(model.rating)}
              <div className="flex items-center gap-3 text-xs text-slate-500">
                <span>⬇️ {formatDownloads(model.downloads)}</span>
                {model.parameter_count && <span>📐 {model.parameter_count}</span>}
              </div>
            </div>

            {/* Tags */}
            <div className="flex flex-wrap gap-1 mb-4">
              {model.tags?.slice(0, 3).map(tag => (
                <span key={tag} className="text-xs px-2 py-0.5 bg-slate-800/50 text-slate-400 rounded border border-slate-700/50">
                  {tag}
                </span>
              ))}
              {model.tags && model.tags.length > 3 && (
                <span className="text-xs text-slate-500">+{model.tags.length - 3}</span>
              )}
            </div>

            {/* Deploy Button */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                setDeployingModel(model);
                setShowDeployModal(true);
              }}
              className="w-full px-3 py-2 text-xs bg-cyan-600/20 text-cyan-300 border border-cyan-800 rounded-lg hover:bg-cyan-600/40 transition-colors"
            >
              🚀 一键部署
            </button>
          </div>
        ))}
      </div>

      {/* Empty State */}
      {filteredModels.length === 0 && (
        <div className="text-center py-16">
          <span className="text-4xl">🔍</span>
          <p className="text-slate-400 mt-4">没有找到匹配的模型</p>
          <p className="text-xs text-slate-500 mt-1">尝试调整搜索条件或分类筛选</p>
        </div>
      )}

      {/* Model Detail Modal */}
      {selectedModel && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setSelectedModel(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            {/* Modal Header */}
            <div className="sticky top-0 bg-slate-900 border-b border-slate-800 p-6 rounded-t-2xl">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-3xl">🤖</span>
                  <div>
                    <h2 className="text-xl font-bold text-white">{selectedModel.name}</h2>
                    <p className="text-sm text-slate-400">{selectedModel.provider} · {typeLabels[selectedModel.model_type] || selectedModel.model_type}</p>
                  </div>
                </div>
                <button onClick={() => setSelectedModel(null)} className="text-slate-400 hover:text-white text-xl">✕</button>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {/* Stats Overview */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-white">{formatDownloads(selectedModel.downloads)}</div>
                  <div className="text-xs text-slate-400">下载量</div>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-amber-400">{selectedModel.rating.toFixed(1)}</div>
                  <div className="text-xs text-slate-400">评分 ({selectedModel.rating_count})</div>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-cyan-300">{selectedModel.parameter_count || 'N/A'}</div>
                  <div className="text-xs text-slate-400">参数量</div>
                </div>
                <div className="bg-slate-800/50 rounded-lg p-3 text-center">
                  <div className="text-lg font-bold text-emerald-300">{selectedModel.memory_requirement_gb > 0 ? `${selectedModel.memory_requirement_gb}GB` : 'N/A'}</div>
                  <div className="text-xs text-slate-400">显存需求</div>
                </div>
              </div>

              {/* Description */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">📝 模型描述</h3>
                <p className="text-sm text-slate-300 leading-relaxed">{selectedModel.description}</p>
              </div>

              {/* Tags */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">🏷️ 标签</h3>
                <div className="flex flex-wrap gap-2">
                  {selectedModel.tags?.map(tag => (
                    <span key={tag} className="text-xs px-2.5 py-1 bg-slate-800 text-slate-300 rounded-full border border-slate-700">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>

              {/* Versions */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">📦 版本列表</h3>
                <div className="space-y-2">
                  {selectedModel.versions?.map(version => (
                    <div key={version.id} className="flex items-center justify-between bg-slate-800/30 rounded-lg p-3">
                      <div>
                        <span className="text-sm text-white font-medium">v{version.version}</span>
                        <span className="text-xs text-slate-400 ml-2">{version.framework}</span>
                      </div>
                      <div className="flex items-center gap-4 text-xs text-slate-500">
                        <span>{version.size_gb}GB</span>
                        <span>{version.released_at}</span>
                      </div>
                    </div>
                  ))}
                  {(!selectedModel.versions || selectedModel.versions.length === 0) && (
                    <p className="text-xs text-slate-500">暂无版本信息</p>
                  )}
                </div>
              </div>

              {/* Usage Stats */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">📊 使用统计</h3>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-slate-800/30 rounded-lg p-3">
                    <div className="text-xs text-slate-500">总请求数</div>
                    <div className="text-sm font-medium text-white mt-1">
                      {selectedModel.usage_stats?.total_requests?.toLocaleString() || 'N/A'}
                    </div>
                  </div>
                  <div className="bg-slate-800/30 rounded-lg p-3">
                    <div className="text-xs text-slate-500">平均延迟</div>
                    <div className="text-sm font-medium text-cyan-300 mt-1">
                      {selectedModel.usage_stats?.avg_latency_ms ? `${selectedModel.usage_stats.avg_latency_ms}ms` : 'N/A'}
                    </div>
                  </div>
                  <div className="bg-slate-800/30 rounded-lg p-3">
                    <div className="text-xs text-slate-500">可用性</div>
                    <div className="text-sm font-medium text-emerald-300 mt-1">
                      {selectedModel.usage_stats?.uptime_pct ? `${selectedModel.usage_stats.uptime_pct}%` : 'N/A'}
                    </div>
                  </div>
                </div>
              </div>

              {/* Reviews */}
              <div>
                <h3 className="text-sm font-semibold text-white mb-2">💬 用户评论</h3>
                <div className="space-y-3">
                  {selectedModel.reviews?.map(review => (
                    <div key={review.id} className="bg-slate-800/30 rounded-lg p-3">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm text-white">{review.user}</span>
                        <div className="flex items-center gap-2">
                          {renderStars(review.rating)}
                          <span className="text-xs text-slate-500">{review.created_at}</span>
                        </div>
                      </div>
                      <p className="text-xs text-slate-400">{review.comment}</p>
                    </div>
                  ))}
                  {(!selectedModel.reviews || selectedModel.reviews.length === 0) && (
                    <p className="text-xs text-slate-500">暂无评论</p>
                  )}
                </div>
              </div>

              {/* Deploy Action */}
              <div className="flex gap-3 pt-4 border-t border-slate-800">
                <button
                  onClick={() => { setDeployingModel(selectedModel); setShowDeployModal(true); }}
                  className="flex-1 px-4 py-2.5 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
                >
                  🚀 部署此模型
                </button>
                <button
                  onClick={() => setSelectedModel(null)}
                  className="px-4 py-2.5 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors"
                >
                  关闭
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Publish Model Modal */}
      {showPublishModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowPublishModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">发布模型到市场</h3>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">模型名称</label>
                  <input
                    value={publishForm.name}
                    onChange={e => setPublishForm({ ...publishForm, name: e.target.value })}
                    placeholder="e.g. Qwen3-72B-Instruct"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">提供方</label>
                  <input
                    value={publishForm.provider}
                    onChange={e => setPublishForm({ ...publishForm, provider: e.target.value })}
                    placeholder="e.g. Alibaba"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">模型描述</label>
                <textarea
                  value={publishForm.description}
                  onChange={e => setPublishForm({ ...publishForm, description: e.target.value })}
                  placeholder="详细描述模型的能力、适用场景..."
                  rows={3}
                  className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">分类</label>
                  <select
                    value={publishForm.category}
                    onChange={e => setPublishForm({ ...publishForm, category: e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="">选择分类</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>{cat.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-slate-400">模型类型</label>
                  <select
                    value={publishForm.model_type}
                    onChange={e => setPublishForm({ ...publishForm, model_type: e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="llm">大语言模型</option>
                    <option value="vlm">视觉语言模型</option>
                    <option value="embedding">嵌入模型</option>
                    <option value="image">图像模型</option>
                    <option value="audio">音频模型</option>
                    <option value="code">代码模型</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">参数量</label>
                  <input
                    value={publishForm.parameter_count}
                    onChange={e => setPublishForm({ ...publishForm, parameter_count: e.target.value })}
                    placeholder="e.g. 72B"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">显存需求(GB)</label>
                  <input
                    type="number"
                    value={publishForm.memory_requirement_gb}
                    onChange={e => setPublishForm({ ...publishForm, memory_requirement_gb: +e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">上下文长度</label>
                  <input
                    type="number"
                    value={publishForm.context_length}
                    onChange={e => setPublishForm({ ...publishForm, context_length: +e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">标签 (逗号分隔)</label>
                  <input
                    value={publishForm.tags}
                    onChange={e => setPublishForm({ ...publishForm, tags: e.target.value })}
                    placeholder="e.g. 推理,中文,开源"
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white placeholder-slate-500"
                  />
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handlePublishModel} className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors">
                  发布
                </button>
                <button onClick={() => setShowPublishModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors">
                  取消
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Deploy Modal */}
      {showDeployModal && deployingModel && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowDeployModal(false)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-lg w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-2">部署模型</h3>
            <p className="text-sm text-slate-400 mb-4">{deployingModel.name} · {deployingModel.provider}</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">副本数</label>
                  <input
                    type="number"
                    value={deployForm.replicas}
                    onChange={e => setDeployForm({ ...deployForm, replicas: +e.target.value })}
                    min={1}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">GPU 型号</label>
                  <select
                    value={deployForm.gpu_model}
                    onChange={e => setDeployForm({ ...deployForm, gpu_model: e.target.value })}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  >
                    <option value="H100">H100 80GB</option>
                    <option value="A100-SXM4-80GB">A100 80GB</option>
                    <option value="L40S">L40S 48GB</option>
                    <option value="Ascend-910C">昇腾910C</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">最小副本</label>
                  <input
                    type="number"
                    value={deployForm.min_replicas}
                    onChange={e => setDeployForm({ ...deployForm, min_replicas: +e.target.value })}
                    min={0}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">最大副本</label>
                  <input
                    type="number"
                    value={deployForm.max_replicas}
                    onChange={e => setDeployForm({ ...deployForm, max_replicas: +e.target.value })}
                    min={1}
                    className="w-full mt-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded text-sm text-white"
                  />
                </div>
              </div>
              {/* Resource Estimate */}
              <div className="bg-slate-800/50 rounded-lg p-3 border border-slate-700">
                <div className="text-xs text-slate-400 mb-2">资源预估</div>
                <div className="grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500">GPU数量:</span>
                    <span className="text-white ml-1">{deployForm.replicas}</span>
                  </div>
                  <div>
                    <span className="text-slate-500">显存:</span>
                    <span className="text-cyan-300 ml-1">{deployForm.replicas * (deployingModel.memory_requirement_gb || 80)}GB</span>
                  </div>
                  <div>
                    <span className="text-slate-500">月费:</span>
                    <span className="text-emerald-300 ml-1">~¥{(deployForm.replicas * 12000).toLocaleString()}</span>
                  </div>
                </div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleDeploy} className="flex-1 px-4 py-2 text-sm bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors">
                  🚀 确认部署
                </button>
                <button onClick={() => setShowDeployModal(false)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 hover:text-white rounded-lg transition-colors">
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
