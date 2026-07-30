'use client';

import { useState } from 'react';
import ClusterTopology from './cluster-topology';
import DeviceManagement from './device-management';
import GpuInfrastructure from './gpu-infrastructure';
import ResourceSpace from './resource-space';
import VisualDashboard from './visual-dashboard';

type SubTab = 'visual' | 'space' | 'topology' | 'devices' | 'infrastructure';

export default function ResourceManagement() {
  const [subTab, setSubTab] = useState<SubTab>('visual');

  return (
    <div className="space-y-4">
      {/* 子Tab切换 */}
      <div className="flex items-center justify-between">
        <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
          <button
            onClick={() => setSubTab('visual')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'visual' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            📊 可视化看板
          </button>
          <button
            onClick={() => setSubTab('space')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'space' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🌍 资源空间
          </button>
          <button
            onClick={() => setSubTab('topology')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'topology' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🏗️ 集群拓扑
          </button>
          <button
            onClick={() => setSubTab('devices')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'devices' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            ⚙️ 设备管理
          </button>
          <button
            onClick={() => setSubTab('infrastructure')}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              subTab === 'infrastructure' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
            }`}
          >
            🖥️ 算力视图
          </button>
        </div>
        <div className="text-xs text-slate-500">
          {subTab === 'visual' && '图形化资源监控面板'}
          {subTab === 'space' && '物理Region/AZ + 逻辑租户/VDC'}
          {subTab === 'topology' && '集群级资源分布与热图'}
          {subTab === 'devices' && 'GPU设备与节点CRUD管理'}
          {subTab === 'infrastructure' && 'GPU/节点列表与状态查看'}
        </div>
      </div>

      {/* 子Tab内容 */}
      {subTab === 'visual' && <VisualDashboard />}
      {subTab === 'space' && <ResourceSpace />}
      {subTab === 'topology' && <ClusterTopology />}
      {subTab === 'devices' && <DeviceManagement />}
      {subTab === 'infrastructure' && <GpuInfrastructure />}
    </div>
  );
}
