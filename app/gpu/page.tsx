'use client';

import { useState } from 'react';
import GpuNavbar from './components/gpu-navbar';
import AdminDashboard from './components/admin-dashboard';
import ResourceManagement from './components/resource-management';
import TenantDashboard from './components/tenant-dashboard';
import ModelServices from './components/model-services';
import ServiceCatalog from './components/service-catalog';
import OperationsMetrics from './components/operations-metrics';
import BareMetalPanel from './components/bare-metal';
import TokenGatewayPanel from './components/token-gateway';
import AgentPlatformPanel from './components/agent-platform';
import GpuHeatmap from './components/gpu-heatmap';
import GpuHealthPanel from './components/gpu-health';
import CapacityPlanning from './components/capacity-planning';
import CostOptimization from './components/cost-optimization';
import SlaCompliance from './components/sla-compliance';
import DeveloperPortal from './components/developer-portal';
import ServiceStatus from './components/service-status';
import MemberCenter from './components/member-center';
import AdvancedFeatures from './components/advanced-features';
import ObservabilityDashboard from './components/observability-dashboard';
import ModelBenchmark from './components/model-benchmark';
import FinetuneService from './components/finetune-service';
import MultiRegionPanel from './components/multi-region';
import KvCacheManager from './components/kv-cache-manager';
import StructuredOutputPanel from './components/structured-output';
import ModelMarketplace from './components/model-marketplace';
import ModelDeployments from './components/model-deployments';

export type GpuTabType = 'admin' | 'heatmap' | 'health' | 'resources' | 'capacity' | 'baremetal' | 'tokens' | 'agent' | 'tenant' | 'models' | 'services' | 'operations' | 'cost' | 'sla' | 'developer' | 'status' | 'member' | 'advanced' | 'observability' | 'benchmark' | 'finetune' | 'regions' | 'kvcache' | 'structured' | 'marketplace' | 'deployments';
export type UserRole = 'admin' | 'tenant';

export default function GpuPage() {
  const [activeTab, setActiveTab] = useState<GpuTabType>('admin');
  const [role, setRole] = useState<UserRole>('admin');

  return (
    <div className="min-h-screen bg-slate-950">
      <GpuNavbar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        role={role}
        onRoleChange={setRole}
      />
      <main className="max-w-7xl mx-auto px-4 py-6">
        {activeTab === 'admin' && <AdminDashboard />}
        {activeTab === 'heatmap' && <GpuHeatmap />}
        {activeTab === 'health' && <GpuHealthPanel />}
        {activeTab === 'resources' && <ResourceManagement />}
        {activeTab === 'capacity' && <CapacityPlanning />}
        {activeTab === 'baremetal' && <BareMetalPanel />}
        {activeTab === 'tokens' && <TokenGatewayPanel />}
        {activeTab === 'agent' && <AgentPlatformPanel />}
        {activeTab === 'tenant' && <TenantDashboard />}
        {activeTab === 'models' && <ModelServices />}
        {activeTab === 'services' && <ServiceCatalog />}
        {activeTab === 'operations' && <OperationsMetrics />}
        {activeTab === 'cost' && <CostOptimization />}
        {activeTab === 'sla' && <SlaCompliance />}
        {activeTab === 'developer' && <DeveloperPortal />}
        {activeTab === 'status' && <ServiceStatus />}
        {activeTab === 'member' && <MemberCenter />}
        {activeTab === 'advanced' && <AdvancedFeatures />}
        {activeTab === 'observability' && <ObservabilityDashboard />}
        {activeTab === 'benchmark' && <ModelBenchmark />}
        {activeTab === 'finetune' && <FinetuneService />}
        {activeTab === 'regions' && <MultiRegionPanel />}
        {activeTab === 'kvcache' && <KvCacheManager />}
        {activeTab === 'structured' && <StructuredOutputPanel />}
        {activeTab === 'marketplace' && <ModelMarketplace />}
        {activeTab === 'deployments' && <ModelDeployments />}
      </main>
    </div>
  );
}
