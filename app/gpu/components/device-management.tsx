'use client';

import { useState, useEffect, useCallback } from 'react';

export default function DeviceManagement() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<'devices' | 'nodes'>('devices');
  const [selected, setSelected] = useState<string[]>([]);
  const [showModal, setShowModal] = useState<string | null>(null);
  const [modalData, setModalData] = useState<any>({});

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [modelFilter, setModelFilter] = useState('all');
  const [mfrFilter, setMfrFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const fetchData = useCallback(async () => {
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '20',
        status: statusFilter,
        model: modelFilter,
        manufacturer: mfrFilter,
        search: searchQuery,
      });
      const res = await fetch(`/api/gpu/manage/devices?${params}`);
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, modelFilter, mfrFilter, searchQuery]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const handleBatchAction = async (action: string) => {
    if (selected.length === 0) return;
    try {
      await fetch('/api/gpu/manage/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, deviceIds: selected }),
      });
      setSelected([]);
      fetchData();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeviceUpdate = async (id: string, updates: any) => {
    try {
      await fetch(`/api/gpu/manage/devices/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      setShowModal(null);
      fetchData();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDeviceDelete = async (id: string) => {
    if (!confirm('确定要删除此设备吗？')) return;
    try {
      await fetch(`/api/gpu/manage/devices/${id}`, { method: 'DELETE' });
      fetchData();
    } catch (e) {
      console.error(e);
    }
  };

  const toggleSelect = (id: string) => {
    setSelected(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    if (!data?.devices) return;
    setSelected(prev =>
      prev.length === data.devices.length
        ? []
        : data.devices.map((d: any) => d[0])
    );
  };

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;

  const statusColors: Record<string, string> = {
    online: 'bg-emerald-900/50 text-emerald-300 border-emerald-800',
    offline: 'bg-slate-800 text-slate-400 border-slate-700',
    maintenance: 'bg-amber-900/50 text-amber-300 border-amber-800',
    fault: 'bg-red-900/50 text-red-300 border-red-800',
    reserved: 'bg-purple-900/50 text-purple-300 border-purple-800',
  };

  return (
    <div className="space-y-4">
      {/* View Toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setView('devices')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              view === 'devices' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🖥️ GPU设备
          </button>
          <button
            onClick={() => setView('nodes')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              view === 'nodes' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🗄️ 节点管理
          </button>
        </div>
        <button
          onClick={() => { setShowModal('addNode'); setModalData({}); }}
          className="px-3 py-1.5 text-xs bg-cyan-600 hover:bg-cyan-500 text-white rounded-lg"
        >
          + 添加节点
        </button>
      </div>

      {view === 'devices' && (
        <>
          {/* Filters */}
          <div className="flex items-center gap-3 flex-wrap">
            <input
              type="text"
              placeholder="搜索设备名称/ID/节点..."
              value={searchQuery}
              onChange={(e) => { setSearchQuery(e.target.value); setPage(1); }}
              className="px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder-slate-500 w-48"
            />
            <select
              value={statusFilter}
              onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
              className="px-2 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-slate-300"
            >
              <option value="all">全部状态</option>
              <option value="online">在线</option>
              <option value="offline">离线</option>
              <option value="maintenance">维护</option>
              <option value="fault">故障</option>
              <option value="reserved">预留</option>
            </select>
            <select
              value={modelFilter}
              onChange={(e) => { setModelFilter(e.target.value); setPage(1); }}
              className="px-2 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-slate-300"
            >
              <option value="all">全部型号</option>
              {data?.filters?.models?.map((m: string) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
            <select
              value={mfrFilter}
              onChange={(e) => { setMfrFilter(e.target.value); setPage(1); }}
              className="px-2 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded-lg text-slate-300"
            >
              <option value="all">全部厂商</option>
              {data?.filters?.manufacturers?.map((m: string) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          {/* Batch Actions */}
          {selected.length > 0 && (
            <div className="flex items-center gap-3 bg-cyan-900/20 border border-cyan-800 rounded-lg p-3">
              <span className="text-xs text-cyan-300">已选 {selected.length} 个设备</span>
              <button onClick={() => handleBatchAction('set_online')} className="px-2 py-1 text-xs bg-emerald-600 text-white rounded">上线</button>
              <button onClick={() => handleBatchAction('set_offline')} className="px-2 py-1 text-xs bg-slate-600 text-white rounded">下线</button>
              <button onClick={() => handleBatchAction('set_maintenance')} className="px-2 py-1 text-xs bg-amber-600 text-white rounded">维护</button>
              <button onClick={() => handleBatchAction('set_reserved')} className="px-2 py-1 text-xs bg-purple-600 text-white rounded">预留</button>
              <button onClick={() => setSelected([])} className="px-2 py-1 text-xs text-slate-400 hover:text-white">取消选择</button>
            </div>
          )}

          {/* Device Table */}
          <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-800/50">
                  <tr>
                    <th className="px-3 py-3 text-left">
                      <input
                        type="checkbox"
                        checked={selected.length === data?.devices?.length && data?.devices?.length > 0}
                        onChange={toggleSelectAll}
                        className="rounded"
                      />
                    </th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">设备</th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">型号</th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">节点</th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">位置</th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">状态</th>
                    <th className="px-3 py-3 text-left text-xs text-slate-400">操作</th>
                  </tr>
                </thead>
                <tbody>
                  {data?.devices?.map((device: any[]) => (
                    <tr key={device[0]} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selected.includes(device[0])}
                          onChange={() => toggleSelect(device[0])}
                          className="rounded"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-white text-xs">{device[1]}</div>
                        <div className="text-xs text-slate-500">{device[0]}</div>
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs text-slate-300">{device[3]} {device[2]}</div>
                        <div className="text-xs text-slate-500">{device[4]}GB · {device[6]}W</div>
                      </td>
                      <td className="px-3 py-2 text-xs text-slate-400">{device[13] || device[8]}</td>
                      <td className="px-3 py-2 text-xs text-slate-500">{device[10]}</td>
                      <td className="px-3 py-2">
                        <span className={`px-2 py-0.5 text-xs rounded border ${statusColors[device[9]] || statusColors.offline}`}>
                          {device[9] === 'online' ? '在线' : device[9] === 'offline' ? '离线' : device[9] === 'maintenance' ? '维护' : device[9] === 'fault' ? '故障' : device[9] === 'reserved' ? '预留' : device[9]}
                        </span>
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => { setShowModal('editDevice'); setModalData({ id: device[0], name: device[1], status: device[9], rack_location: device[10], node_id: device[8] }); }}
                            className="px-2 py-0.5 text-xs text-slate-400 hover:text-white border border-slate-700 rounded"
                          >
                            编辑
                          </button>
                          <button
                            onClick={() => handleDeviceDelete(device[0])}
                            className="px-2 py-0.5 text-xs text-red-400 hover:text-red-300 border border-red-900 rounded"
                          >
                            删除
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Pagination */}
            {data?.totalPages > 1 && (
              <div className="flex items-center justify-between px-4 py-3 border-t border-slate-800">
                <span className="text-xs text-slate-400">
                  共 {data?.total} 台设备，第 {page}/{data?.totalPages} 页
                </span>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPage(p => Math.max(1, p - 1))}
                    disabled={page === 1}
                    className="px-3 py-1 text-xs border border-slate-700 rounded text-slate-400 hover:text-white disabled:opacity-50"
                  >
                    ←
                  </button>
                  <button
                    onClick={() => setPage(p => Math.min(data.totalPages, p + 1))}
                    disabled={page === data.totalPages}
                    className="px-3 py-1 text-xs border border-slate-700 rounded text-slate-400 hover:text-white disabled:opacity-50"
                  >
                    →
                  </button>
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {view === 'nodes' && <NodeManagement />}

      {/* Modal */}
      {showModal === 'editDevice' && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-96">
            <h3 className="text-sm font-medium text-white mb-4">编辑设备</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-slate-400">名称</label>
                <input
                  type="text"
                  value={modalData.name || ''}
                  onChange={(e) => setModalData({ ...modalData, name: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
                />
              </div>
              <div>
                <label className="text-xs text-slate-400">状态</label>
                <select
                  value={modalData.status || 'offline'}
                  onChange={(e) => setModalData({ ...modalData, status: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
                >
                  <option value="online">在线</option>
                  <option value="offline">离线</option>
                  <option value="maintenance">维护</option>
                  <option value="reserved">预留</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">机架位置</label>
                <input
                  type="text"
                  value={modalData.rack_location || ''}
                  onChange={(e) => setModalData({ ...modalData, rack_location: e.target.value })}
                  className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-4">
              <button onClick={() => setShowModal(null)} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">取消</button>
              <button onClick={() => handleDeviceUpdate(modalData.id, modalData)} className="px-3 py-1.5 text-xs bg-cyan-600 text-white rounded">保存</button>
            </div>
          </div>
        </div>
      )}

      {showModal === 'addNode' && <NodeModal onClose={() => setShowModal(null)} onSave={fetchData} />}
    </div>
  );
}

function NodeManagement() {
  const [nodes, setNodes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNodes = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/manage/nodes');
      const json = await res.json();
      if (json.success) setNodes(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchNodes(); }, [fetchNodes]);

  const handleDelete = async (id: string) => {
    if (!confirm('确定要删除此节点吗？')) return;
    try {
      await fetch(`/api/gpu/manage/nodes/${id}`, { method: 'DELETE' });
      fetchNodes();
    } catch (e) {
      console.error(e);
    }
  };

  if (loading) return <div className="text-center py-10 text-slate-400">加载中...</div>;

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-800/50">
            <tr>
              <th className="px-4 py-3 text-left text-xs text-slate-400">节点</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">CPU</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">内存</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">GPU</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">位置</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">状态</th>
              <th className="px-4 py-3 text-left text-xs text-slate-400">操作</th>
            </tr>
          </thead>
          <tbody>
            {nodes.map((node: any[], i) => (
              <tr key={i} className="border-t border-slate-800/50 hover:bg-slate-800/30">
                <td className="px-4 py-3">
                  <div className="text-white">{node[1]}</div>
                  <div className="text-xs text-slate-500">{node[0]}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-400">{node[2]}<br/>{node[3]}核</td>
                <td className="px-4 py-3 text-xs text-slate-400">{node[4]}GB</td>
                <td className="px-4 py-3">
                  <div className="text-xs text-cyan-300">{node[12] || 0} / {node[9] || 0} 在线</div>
                  <div className="text-xs text-slate-500">{node[13] || '-'}</div>
                </td>
                <td className="px-4 py-3 text-xs text-slate-500">{node[7]}</td>
                <td className="px-4 py-3">
                  <span className={`px-2 py-0.5 text-xs rounded border ${
                    node[8] === 'online' ? 'bg-emerald-900/50 text-emerald-300 border-emerald-800' :
                    node[8] === 'maintenance' ? 'bg-amber-900/50 text-amber-300 border-amber-800' :
                    node[8] === 'fault' ? 'bg-red-900/50 text-red-300 border-red-800' :
                    'bg-slate-800 text-slate-400 border-slate-700'
                  }`}>
                    {node[8] === 'online' ? '在线' : node[8] === 'maintenance' ? '维护' : node[8] === 'fault' ? '故障' : '离线'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <button
                    onClick={() => handleDelete(node[0])}
                    className="px-2 py-0.5 text-xs text-red-400 hover:text-red-300 border border-red-900 rounded"
                  >
                    删除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NodeModal({ onClose, onSave }: { onClose: () => void; onSave: () => void }) {
  const [data, setData] = useState<any>({});

  const handleSave = async () => {
    try {
      await fetch('/api/gpu/manage/nodes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      onSave();
      onClose();
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-96">
        <h3 className="text-sm font-medium text-white mb-4">添加节点</h3>
        <div className="space-y-3">
          <div>
            <label className="text-xs text-slate-400">节点ID *</label>
            <input
              type="text"
              value={data.id || ''}
              onChange={(e) => setData({ ...data, id: e.target.value })}
              className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              placeholder="node-xxx"
            />
          </div>
          <div>
            <label className="text-xs text-slate-400">名称 *</label>
            <input
              type="text"
              value={data.name || ''}
              onChange={(e) => setData({ ...data, name: e.target.value })}
              className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400">CPU型号</label>
              <input
                type="text"
                value={data.cpu_model || ''}
                onChange={(e) => setData({ ...data, cpu_model: e.target.value })}
                className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400">CPU核数</label>
              <input
                type="number"
                value={data.cpu_count || ''}
                onChange={(e) => setData({ ...data, cpu_count: parseInt(e.target.value) || null })}
                className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400">内存(GB)</label>
              <input
                type="number"
                value={data.ram_gb || ''}
                onChange={(e) => setData({ ...data, ram_gb: parseInt(e.target.value) || null })}
                className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400">GPU数量</label>
              <input
                type="number"
                value={data.gpu_count || ''}
                onChange={(e) => setData({ ...data, gpu_count: parseInt(e.target.value) || 0 })}
                className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400">机架位置</label>
            <input
              type="text"
              value={data.rack_location || ''}
              onChange={(e) => setData({ ...data, rack_location: e.target.value })}
              className="w-full px-3 py-1.5 text-xs bg-slate-800 border border-slate-700 rounded text-white mt-1"
              placeholder="Rack-X01-U05"
            />
          </div>
        </div>
        <div className="flex items-center justify-end gap-2 mt-4">
          <button onClick={onClose} className="px-3 py-1.5 text-xs text-slate-400 hover:text-white">取消</button>
          <button onClick={handleSave} className="px-3 py-1.5 text-xs bg-cyan-600 text-white rounded">创建</button>
        </div>
      </div>
    </div>
  );
}
