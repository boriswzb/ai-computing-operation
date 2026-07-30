/**
 * Quant V3 — 系统健康监控 (P2-7)
 *
 * 为以下提供可测试的健康指标：
 * 1. 数据源健康：API 延迟、成功率、最后成功时间
 * 2. 引擎状态：isRunning、最后交易时间、持仓数量
 * 3. 内存指标：K线缓存数量、总内存占用估计
 *
 * 用途：前端的"系统监控"面板 + 看门狗 cron 告警
 */

// ==================== 类型 ====================

export interface DataSourceHealth {
  /** 数据源名称（如 'push2' / 'dc' / 'tx'） */
  name: string;
  /** 状态 */
  status: 'healthy' | 'degraded' | 'down';
  /** 平均响应延迟（ms） */
  avgLatencyMs: number;
  /** 最近 N 次成功率 (0-1) */
  successRate: number;
  /** 最后成功时间戳 */
  lastSuccessTs: number;
  /** 最后错误信息 */
  lastError?: string;
}

export interface EngineHealth {
  /** 引擎是否在运行 */
  isRunning: boolean;
  /** 自动驾驶是否开启 */
  isAutoPilot: boolean;
  /** 持仓数量 */
  positionCount: number;
  /** 当日交易笔数 */
  todayTradeCount: number;
  /** 最后更新时间戳 */
  lastUpdateTs: number;
  /** 引擎运行时长（秒） */
  uptimeSeconds: number;
}

export interface MemoryHealth {
  /** K线缓存条目数 */
  klineCacheEntries: number;
  /** 估计内存占用（字节） */
  estimatedMemoryBytes: number;
  /** 订单簿深度 */
  orderBookDepth: number;
}

export interface SystemHealthReport {
  /** 整体状态 */
  overallStatus: 'healthy' | 'degraded' | 'critical';
  /** 各数据源状态 */
  dataSources: DataSourceHealth[];
  /** 引擎状态 */
  engine: EngineHealth;
  /** 内存状态 */
  memory: MemoryHealth;
  /** 生成时间戳 */
  timestamp: number;
  /** 告警列表 */
  alerts: string[];
}

// ==================== 配置 ====================

export interface HealthCheckConfig {
  /** 健康延迟阈值（ms），超过则 degraded */
  latencyThresholdMs: number;
  /** 危险延迟阈值（ms），超过则 critical */
  latencyCriticalMs: number;
  /** 最低成功率，低于则 degraded */
  minSuccessRate: number;
  /** 危险成功率，低于则 critical */
  criticalSuccessRate: number;
  /** 内存警告阈值（字节） */
  memoryWarningBytes: number;
  /** 引擎最长无更新秒数 */
  engineStaleSeconds: number;
}

export const DEFAULT_HEALTH_CONFIG: HealthCheckConfig = {
  latencyThresholdMs: 500,
  latencyCriticalMs: 2000,
  minSuccessRate: 0.8,
  criticalSuccessRate: 0.5,
  memoryWarningBytes: 100 * 1024 * 1024, // 100MB
  engineStaleSeconds: 300, // 5分钟无更新视为停滞
};

// ==================== 健康检查 ====================

/**
 * 构建系统健康报告
 */
export function buildHealthReport(
  dataSources: DataSourceHealth[],
  engine: EngineHealth,
  memory: MemoryHealth,
  config: HealthCheckConfig = DEFAULT_HEALTH_CONFIG
): SystemHealthReport {
  const alerts: string[] = [];
  let worstStatus: 'healthy' | 'degraded' | 'critical' = 'healthy';

  // 评估数据源
  for (const ds of dataSources) {
    if (ds.status === 'down') {
      worstStatus = 'critical';
      alerts.push(`数据源 ${ds.name} 不可用`);
    } else if (ds.status === 'degraded' && worstStatus === 'healthy') {
      worstStatus = 'degraded';
    }

    if (ds.avgLatencyMs > config.latencyCriticalMs) {
      worstStatus = 'critical';
      alerts.push(`数据源 ${ds.name} 延迟过高: ${ds.avgLatencyMs}ms`);
    } else if (ds.avgLatencyMs > config.latencyThresholdMs && worstStatus === 'healthy') {
      worstStatus = 'degraded';
    }

    if (ds.successRate < config.criticalSuccessRate) {
      worstStatus = 'critical';
      alerts.push(`数据源 ${ds.name} 成功率过低: ${(ds.successRate * 100).toFixed(0)}%`);
    } else if (ds.successRate < config.minSuccessRate && worstStatus === 'healthy') {
      worstStatus = 'degraded';
    }
  }

  // 评估引擎
  if (!engine.isRunning) {
    // 引擎不在运行不一定是异常（可能非交易时段）
    alerts.push('引擎未运行');
  } else {
    const staleSeconds = (Date.now() - engine.lastUpdateTs) / 1000;
    if (staleSeconds > config.engineStaleSeconds) {
      worstStatus = 'critical';
      alerts.push(`引擎停滞: ${staleSeconds.toFixed(0)}秒无更新`);
    }
  }

  // 评估内存
  if (memory.estimatedMemoryBytes > config.memoryWarningBytes) {
    if (worstStatus === 'healthy') worstStatus = 'degraded';
    alerts.push(`内存占用高: ${(memory.estimatedMemoryBytes / 1024 / 1024).toFixed(0)}MB`);
  }

  return {
    overallStatus: worstStatus,
    dataSources,
    engine,
    memory,
    timestamp: Date.now(),
    alerts,
  };
}

/**
 * 根据延迟和成功率判断数据源状态
 */
export function assessDataSourceStatus(
  latencyMs: number,
  successRate: number,
  config: HealthCheckConfig = DEFAULT_HEALTH_CONFIG
): DataSourceHealth['status'] {
  if (successRate < config.criticalSuccessRate || latencyMs > config.latencyCriticalMs) {
    return 'down';
  }
  if (successRate < config.minSuccessRate || latencyMs > config.latencyThresholdMs) {
    return 'degraded';
  }
  return 'healthy';
}

/**
 * 估算内存占用（基于缓存条目）
 */
export function estimateMemoryUsage(
  klineCacheEntries: number,
  avgBarsPerEntry: number = 250,
  avgOrderBookDepth: number = 0
): number {
  // 每根KBar ≈ 56 bytes（8个number字段 × 8 bytes + 开销）
  const bytesPerBar = 56;
  const klineBytes = klineCacheEntries * avgBarsPerEntry * bytesPerBar;
  // 每个订单簿条目 ≈ 200 bytes
  const orderBytes = avgOrderBookDepth * 200;
  return klineBytes + orderBytes;
}

/**
 * 快速健康检查（返回 boolean）
 */
export function isSystemHealthy(report: SystemHealthReport): boolean {
  return report.overallStatus !== 'critical';
}
