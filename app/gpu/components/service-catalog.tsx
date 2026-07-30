'use client';

import { useState, useEffect, useCallback } from 'react';

const typeLabels: Record<string, string> = {
  gpu_hour: 'GPU算力',
  dedicated_gpu: '专属实例',
  model_api: '模型API',
  training_credit: '训练积分',
  inference_endpoint: '推理托管',
};

export default function ServiceCatalog() {
  const [services, setServices] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [showOrder, setShowOrder] = useState<any>(null);
  const [message, setMessage] = useState('');

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/services');
      const json = await res.json();
      if (json.success) {
        const cols = json.columns || [];
        setServices((json.data || []).map((d: any[]) => {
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

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleOrder = async () => {
    if (!showOrder) return;
    try {
      const res = await fetch('/api/gpu/services', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          org_id: 'org_deepmind_lab',
          service_id: showOrder.id,
          quantity: 1,
          unit_price: showOrder.unit_price,
          total_price: showOrder.unit_price,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setMessage(`订单已创建: ${showOrder.name}`);
        setShowOrder(null);
        setTimeout(() => setMessage(''), 3000);
      } else {
        setMessage('订购失败: ' + json.error);
      }
    } catch (e) {
      setMessage('订购失败');
    }
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const filtered = filter === 'all' ? services : services.filter(s => s.service_type === filter);

  return (
    <div className="space-y-4">
      {message && (
        <div className="bg-cyan-900/30 border border-cyan-700 rounded-lg p-3 text-sm text-cyan-300">{message}</div>
      )}

      <div className="flex items-center gap-2">
        <span className="text-sm text-slate-400">产品类型：</span>
        {[
          { id: 'all', label: '全部' },
          { id: 'gpu_hour', label: 'GPU算力' },
          { id: 'model_api', label: '模型API' },
          { id: 'dedicated_gpu', label: '专属实例' },
          { id: 'training_credit', label: '训练积分' },
        ].map(f => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-3 py-1 text-xs rounded-lg border transition-colors ${
              filter === f.id
                ? 'bg-cyan-900/50 border-cyan-700 text-cyan-300'
                : 'border-slate-700 text-slate-400 hover:text-slate-200'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map(svc => (
          <div key={svc.id} className="bg-slate-900 border border-slate-800 rounded-xl p-5 hover:border-slate-700 transition-colors flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs px-2 py-0.5 bg-slate-800 rounded text-slate-300">
                {typeLabels[svc.service_type] || svc.service_type}
              </span>
              <span className="text-xs text-slate-500">{svc.billing_cycle}</span>
            </div>
            <h4 className="text-base font-bold text-white mb-2">{svc.name}</h4>
            <p className="text-xs text-slate-400 mb-4 flex-1">{svc.description}</p>
            {svc.features && (
              <div className="space-y-1 mb-4">
                {JSON.parse(svc.features).map((feat: string, i: number) => (
                  <div key={i} className="flex items-center gap-2 text-xs text-slate-400">
                    <span className="text-emerald-400">+</span>
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center justify-between pt-4 border-t border-slate-800">
              <div>
                <span className="text-xl font-bold text-cyan-300">¥{svc.unit_price}</span>
                <span className="text-xs text-slate-500 ml-1">/{svc.unit}</span>
              </div>
              <button
                onClick={() => setShowOrder(svc)}
                className="px-4 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg transition-colors"
              >
                订购
              </button>
            </div>
          </div>
        ))}
      </div>
      {filtered.length === 0 && (
        <div className="text-center py-10 text-slate-500">暂无服务</div>
      )}

      {/* 订购弹窗 */}
      {showOrder && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50" onClick={() => setShowOrder(null)}>
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 max-w-md w-full mx-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-bold text-white mb-4">确认订购</h3>
            <div className="space-y-3">
              <div className="bg-slate-800 rounded-lg p-3">
                <div className="text-sm text-white">{showOrder.name}</div>
                <div className="text-xs text-slate-400">{showOrder.description}</div>
                <div className="text-lg font-bold text-cyan-300 mt-2">¥{showOrder.unit_price}/{showOrder.unit}</div>
              </div>
              <div className="flex gap-3 mt-4">
                <button onClick={handleOrder} className="flex-1 px-4 py-2 text-sm bg-cyan-600 text-white rounded-lg">确认订购</button>
                <button onClick={() => setShowOrder(null)} className="flex-1 px-4 py-2 text-sm bg-slate-800 text-slate-400 rounded-lg">取消</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
