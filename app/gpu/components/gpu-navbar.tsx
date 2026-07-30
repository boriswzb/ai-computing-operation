'use client';

import { useState } from 'react';
import type { GpuTabType, UserRole } from '../page';

// 分组定义：从底层到上层
const GROUPS: {
  id: string;
  label: string;
  icon: string;
  tabs: { id: GpuTabType; label: string; icon: string }[];
}[] = [
  {
    id: 'infra',
    label: '资源层',
    icon: '🏗️',
    tabs: [
      { id: 'resources', label: '资源管理', icon: '🗂️' },
      { id: 'regions', label: '多区域调度', icon: '🌍' },
      { id: 'heatmap', label: 'GPU热力图', icon: '🗺️' },
      { id: 'health', label: 'GPU健康', icon: '❤️' },
      { id: 'capacity', label: '容量规划', icon: '📦' },
    ],
  },
  {
    id: 'platform',
    label: '平台层',
    icon: '⚙️',
    tabs: [
      { id: 'baremetal', label: '裸算力', icon: '🖥️' },
      { id: 'tokens', label: 'Token 网关', icon: '🔌' },
      { id: 'models', label: '模型服务', icon: '🧠' },
      { id: 'marketplace', label: '模型市场', icon: '🏪' },
      { id: 'deployments', label: '版本部署', icon: '🚀' },
      { id: 'finetune', label: 'Fine-tuning', icon: '🎯' },
      { id: 'kvcache', label: 'KV Cache', icon: '⚡' },
      { id: 'structured', label: '结构化输出', icon: '📐' },
      { id: 'services', label: '服务目录', icon: '📋' },
    ],
  },
  {
    id: 'ops',
    label: '运营层',
    icon: '📊',
    tabs: [
      { id: 'admin', label: '运营总览', icon: '📈' },
      { id: 'observability', label: '可观测性', icon: '📉' },
      { id: 'benchmark', label: '模型评估', icon: '🏅' },
      { id: 'operations', label: '度量运营', icon: '📊' },
      { id: 'cost', label: '成本优化', icon: '💰' },
      { id: 'sla', label: 'SLA 合规', icon: '🏆' },
      { id: 'status', label: '服务状态', icon: '🟢' },
    ],
  },
  {
    id: 'external',
    label: '外部层',
    icon: '🌐',
    tabs: [
      { id: 'tenant', label: '租户中心', icon: '👥' },
      { id: 'developer', label: '开发者门户', icon: '🚀' },
      { id: 'agent', label: 'Agent 平台', icon: '🤖' },
      { id: 'member', label: '会员中心', icon: '💎' },
      { id: 'advanced', label: '高级功能', icon: '🚀' },
    ],
  },
];

interface GpuNavbarProps {
  activeTab: GpuTabType;
  onTabChange: (tab: GpuTabType) => void;
  role: UserRole;
  onRoleChange: (role: UserRole) => void;
}

export default function GpuNavbar({ activeTab, onTabChange, role, onRoleChange }: GpuNavbarProps) {
  const activeGroup = GROUPS.find(g => g.tabs.some(t => t.id === activeTab)) || GROUPS[0];
  const [expandedGroup, setExpandedGroup] = useState<string | null>(null);

  return (
    <>
      <header className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-2xl">⚡</span>
            <div>
              <h1 className="text-lg font-bold text-white">GPU算力运营系统</h1>
              <p className="text-xs text-slate-400">裸算力 · Token网关 · Agent编排 · 多租户 · MaaS</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="flex items-center bg-slate-800 rounded-lg p-0.5">
              <button
                onClick={() => onRoleChange('admin')}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${
                  role === 'admin' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                🛡️ 管理员
              </button>
              <button
                onClick={() => onRoleChange('tenant')}
                className={`px-3 py-1 text-xs rounded-md transition-colors ${
                  role === 'tenant' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                👤 租户
              </button>
            </div>
          </div>
        </div>
      </header>

      <nav className="bg-slate-900 border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex gap-1">
            {GROUPS.map((group) => {
              const isGroupActive = activeGroup.id === group.id;
              const isExpanded = expandedGroup === group.id;
              return (
                <div key={group.id} className="relative">
                  <button
                    onClick={() => setExpandedGroup(isExpanded ? null : group.id)}
                    className={`py-3 px-4 border-b-2 text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                      isGroupActive
                        ? 'border-cyan-400 text-cyan-400'
                        : 'border-transparent text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    <span>{group.icon}</span>
                    <span>{group.label}</span>
                    <span className={`text-xs transition-transform ${isExpanded ? 'rotate-180' : ''}`}>▾</span>
                  </button>

                  {isExpanded && (
                    <div className="absolute top-full left-0 mt-1 bg-slate-800 border border-slate-700 rounded-lg shadow-xl z-50 min-w-40 py-1">
                      {group.tabs.map((tab) => {
                        const isTabActive = activeTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            onClick={() => { onTabChange(tab.id); setExpandedGroup(null); }}
                            className={`w-full px-4 py-2 text-left text-sm flex items-center gap-2 transition-colors ${
                              isTabActive
                                ? 'bg-cyan-900/50 text-cyan-300'
                                : 'text-slate-300 hover:bg-slate-700 hover:text-white'
                            }`}
                          >
                            <span>{tab.icon}</span>
                            <span>{tab.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </nav>

      {expandedGroup && (
        <div className="fixed inset-0 z-40" onClick={() => setExpandedGroup(null)} />
      )}
    </>
  );
}
