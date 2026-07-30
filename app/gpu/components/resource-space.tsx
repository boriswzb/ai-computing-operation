'use client';

import { useState, useEffect, useCallback } from 'react';

export default function ResourceSpace() {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'physical' | 'logical'>('physical');
  const [expandedRegion, setExpandedRegion] = useState<string | null>(null);
  const [expandedAz, setExpandedAz] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch('/api/gpu/topology');
      const json = await res.json();
      if (json.success) setData(json.data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="text-center py-20 text-slate-400">加载中...</div>;
  if (!data) return null;

  // 构建 Region → AZ → VDC 层级
  const regionMap = new Map<string, any>();

  (data.vdcs || []).forEach((vdc: any[]) => {
    const region = vdc[3] || '未分配';
    const az = vdc[4] || '未分配';

    if (!regionMap.has(region)) {
      regionMap.set(region, { region, azs: new Map(), totalGpus: 0, totalNodes: 0 });
    }
    const regionData = regionMap.get(region);

    if (!regionData.azs.has(az)) {
      regionData.azs.set(az, { az, vdcs: [], totalGpus: 0, totalNodes: 0 });
    }
    const azData = regionData.azs.get(az);

    azData.vdcs.push({
      id: vdc[0],
      name: vdc[1],
      description: vdc[2],
      org_name: vdc[11] || '平台共享',
      status: vdc[6],
      node_count: vdc[12] || 0,
      allocated_gpus: vdc[13] || 0,
    });
    azData.totalGpus += (vdc[13] || 0);
    azData.totalNodes += (vdc[12] || 0);
    regionData.totalGpus += (vdc[13] || 0);
    regionData.totalNodes += (vdc[12] || 0);
  });

  // 构建逻辑视图：租户 → VDC
  const tenantMap = new Map<string, any[]>();
  (data.vdcs || []).forEach((vdc: any[]) => {
    const orgName = vdc[11] || '平台共享';
    if (!tenantMap.has(orgName)) tenantMap.set(orgName, []);
    tenantMap.get(orgName)!.push(vdc);
  });

  return (
    <div className="space-y-4">
      {/* View Toggle */}
      <div className="flex items-center justify-between">
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setViewMode('physical')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              viewMode === 'physical' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🌍 物理划分 (Region→AZ)
          </button>
          <button
            onClick={() => setViewMode('logical')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              viewMode === 'logical' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🏢 逻辑划分 (租户→VDC)
          </button>
        </div>
        <div className="text-xs text-slate-500">
          {viewMode === 'physical' ? '按地理位置划分资源' : '按租户组织划分资源'}
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-center">
          <div className="text-xs text-slate-400">Region</div>
          <div className="text-xl font-bold text-white">{regionMap.size}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-center">
          <div className="text-xs text-slate-400">AZ</div>
          <div className="text-xl font-bold text-cyan-300">
            {Array.from(regionMap.values()).reduce((s, r) => s + r.azs.size, 0)}
          </div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-center">
          <div className="text-xs text-slate-400">VDC</div>
          <div className="text-xl font-bold text-purple-300">{(data.vdcs || []).length}</div>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-lg p-3 text-center">
          <div className="text-xs text-slate-400">租户</div>
          <div className="text-xl font-bold text-amber-300">{tenantMap.size}</div>
        </div>
      </div>

      {/* Physical View */}
      {viewMode === 'physical' && (
        <div className="space-y-3">
          {Array.from(regionMap.entries()).map(([region, regionData]) => (
            <div key={region} className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
              <div
                className="p-4 cursor-pointer hover:bg-slate-800/50"
                onClick={() => setExpandedRegion(expandedRegion === region ? null : region)}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="text-xl">🌍</span>
                    <div>
                      <div className="text-base font-bold text-white">{region}</div>
                      <div className="text-xs text-slate-400">{regionData.azs.size} AZ · {regionData.totalNodes} 节点</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className="text-sm text-emerald-300">{regionData.totalGpus} GPU</div>
                    <span className="text-slate-500">{expandedRegion === region ? '▼' : '▶'}</span>
                  </div>
                </div>
              </div>

              {expandedRegion === region && (
                <div className="border-t border-slate-800 p-4 space-y-3 bg-slate-950/50">
                  {Array.from(regionData.azs.entries()).map(([az, azData]) => (
                    <div key={az} className="bg-slate-900 border border-slate-700 rounded-lg overflow-hidden">
                      <div
                        className="p-3 cursor-pointer hover:bg-slate-800/50"
                        onClick={() => setExpandedAz(expandedAz === `${region}-${az}` ? null : `${region}-${az}`)}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-lg">🏢</span>
                            <div className="text-sm font-medium text-white">{region} - {az}</div>
                            <span className="text-xs text-slate-400">{azData.vdcs.length} VDC · {azData.totalNodes} 节点</span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-xs text-emerald-300">{azData.totalGpus} GPU</span>
                            <span className="text-slate-500">{expandedAz === `${region}-${az}` ? '▼' : '▶'}</span>
                          </div>
                        </div>
                      </div>

                      {expandedAz === `${region}-${az}` && (
                        <div className="border-t border-slate-700 p-3 space-y-2">
                          {azData.vdcs.map(vdc => (
                            <div key={vdc.id} className="bg-slate-800/50 rounded-lg p-3 flex items-center justify-between">
                              <div>
                                <div className="text-sm text-white">{vdc.name}</div>
                                <div className="text-xs text-slate-400">{vdc.org_name} · {vdc.description}</div>
                              </div>
                              <div className="flex items-center gap-3">
                                <div className="text-xs text-cyan-300">{vdc.allocated_gpus} GPU · {vdc.node_count} 节点</div>
                                <span className={`px-2 py-0.5 text-xs rounded border ${
                                  vdc.status === 'active' ? 'bg-emerald-900/50 text-emerald-300 border-emerald-800' : 'bg-slate-800 text-slate-400 border-slate-700'
                                }`}>
                                  {vdc.status === 'active' ? '活跃' : '停用'}
                                </span>
                              </div>
                            </div>
                          ))}
                          {azData.vdcs.length === 0 && <div className="text-center py-4 text-slate-500 text-xs">暂无VDC</div>}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Logical View: Tenant → VDC */}
      {viewMode === 'logical' && (
        <div className="space-y-3">
          {Array.from(tenantMap.entries()).map(([orgName, vdcs]) => (
            <div key={orgName} className="bg-slate-900 border border-slate-800 rounded-xl p-4">
              <div className="flex items-center gap-3 mb-3">
                <span className="text-xl">🏢</span>
                <div className="text-base font-bold text-white">{orgName}</div>
                <span className="text-xs bg-slate-800 px-2 py-0.5 rounded-full text-slate-400">{vdcs.length} VDC</span>
              </div>
              <div className="grid gap-2">
                {vdcs.map(vdc => (
                  <div key={vdc[0]} className="bg-slate-800/30 rounded-lg p-3 flex items-center justify-between">
                    <div>
                      <div className="text-sm text-white">{vdc[1]}</div>
                      <div className="text-xs text-slate-400">{vdc[2]}</div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-xs text-slate-400">🌍 {vdc[3]} · 🏢 {vdc[4]}</div>
                      <div className="text-xs text-cyan-300">{(vdc[13] || 0)} GPU · {(vdc[12] || 0)} 节点</div>
                      <span className={`px-2 py-0.5 text-xs rounded border ${
                        vdc[6] === 'active' ? 'bg-emerald-900/50 text-emerald-300 border-emerald-800' : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}>
                        {vdc[6] === 'active' ? '活跃' : '停用'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
