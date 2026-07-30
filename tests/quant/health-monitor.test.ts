/**
 * P2-7: 系统健康监控 — 单元测试
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHealthReport,
  assessDataSourceStatus,
  estimateMemoryUsage,
  isSystemHealthy,
  DEFAULT_HEALTH_CONFIG,
  type DataSourceHealth,
  type EngineHealth,
  type MemoryHealth,
} from '@/lib/quant/monitoring/health-monitor';

function makeDataSource(name: string, status: DataSourceHealth['status'] = 'healthy', latencyMs = 100, successRate = 1.0): DataSourceHealth {
  return { name, status, avgLatencyMs: latencyMs, successRate, lastSuccessTs: Date.now() };
}

function makeEngine(overrides: Partial<EngineHealth> = {}): EngineHealth {
  return {
    isRunning: true,
    isAutoPilot: false,
    positionCount: 4,
    todayTradeCount: 2,
    lastUpdateTs: Date.now(),
    uptimeSeconds: 3600,
    ...overrides,
  };
}

function makeMemory(overrides: Partial<MemoryHealth> = {}): MemoryHealth {
  return {
    klineCacheEntries: 50,
    estimatedMemoryBytes: 5 * 1024 * 1024, // 5MB
    orderBookDepth: 0,
    ...overrides,
  };
}

test('buildHealthReport: 全部健康返回 healthy', () => {
  const report = buildHealthReport(
    [makeDataSource('push2')],
    makeEngine(),
    makeMemory()
  );
  assert.equal(report.overallStatus, 'healthy');
  assert.equal(report.alerts.length, 0);
});

test('buildHealthReport: 数据源 down 返回 critical', () => {
  const report = buildHealthReport(
    [makeDataSource('push2', 'down', 9999, 0)],
    makeEngine(),
    makeMemory()
  );
  assert.equal(report.overallStatus, 'critical');
  assert.ok(report.alerts.length > 0);
});

test('buildHealthReport: 延迟过高返回 critical', () => {
  const report = buildHealthReport(
    [makeDataSource('push2', 'healthy', 9999, 1.0)],
    makeEngine(),
    makeMemory()
  );
  assert.equal(report.overallStatus, 'critical');
  assert.ok(report.alerts.some(a => a.includes('延迟')));
});

test('buildHealthReport: 数据源 degraded 但不影响整体', () => {
  const report = buildHealthReport(
    [makeDataSource('push2', 'degraded', 600, 0.75)],
    makeEngine(),
    makeMemory()
  );
  assert.equal(report.overallStatus, 'degraded');
});

test('buildHealthReport: 引擎停滞产生告警', () => {
  const report = buildHealthReport(
    [makeDataSource('push2')],
    makeEngine({ lastUpdateTs: Date.now() - 600000 }), // 10分钟前
    makeMemory()
  );
  assert.ok(report.alerts.some(a => a.includes('停滞')));
});

test('buildHealthReport: 内存过高产生告警', () => {
  const report = buildHealthReport(
    [makeDataSource('push2')],
    makeEngine(),
    makeMemory({ estimatedMemoryBytes: 200 * 1024 * 1024 })
  );
  assert.ok(report.alerts.some(a => a.includes('内存')));
});

test('assessDataSourceStatus: 正常状态', () => {
  assert.equal(assessDataSourceStatus(100, 1.0), 'healthy');
  assert.equal(assessDataSourceStatus(50, 0.99), 'healthy');
});

test('assessDataSourceStatus: degraded', () => {
  assert.equal(assessDataSourceStatus(600, 0.9), 'degraded'); // 延迟略高
  assert.equal(assessDataSourceStatus(100, 0.7), 'degraded'); // 成功率低
});

test('assessDataSourceStatus: down', () => {
  assert.equal(assessDataSourceStatus(3000, 0.9), 'down'); // 延迟极高
  assert.equal(assessDataSourceStatus(100, 0.3), 'down'); // 成功率极低
});

test('estimateMemoryUsage: 计算正确', () => {
  // 100 entries × 250 bars × 56 bytes = 1,400,000
  const bytes = estimateMemoryUsage(100);
  assert.equal(bytes, 100 * 250 * 56);
});

test('estimateMemoryUsage: 含订单簿', () => {
  const bytes = estimateMemoryUsage(10, 200, 5);
  // 10 × 200 × 56 + 5 × 200 = 112000 + 1000 = 113000
  assert.equal(bytes, 10 * 200 * 56 + 5 * 200);
});

test('isSystemHealthy: healthy 返回 true', () => {
  const report = buildHealthReport([makeDataSource('push2')], makeEngine(), makeMemory());
  assert.equal(isSystemHealthy(report), true);
});

test('isSystemHealthy: critical 返回 false', () => {
  const report = buildHealthReport([makeDataSource('push2', 'down')], makeEngine(), makeMemory());
  assert.equal(isSystemHealthy(report), false);
});

test('DEFAULT_HEALTH_CONFIG 默认值', () => {
  assert.equal(DEFAULT_HEALTH_CONFIG.latencyThresholdMs, 500);
  assert.equal(DEFAULT_HEALTH_CONFIG.minSuccessRate, 0.8);
  assert.equal(DEFAULT_HEALTH_CONFIG.engineStaleSeconds, 300);
});

test('报告包含时间戳', () => {
  const before = Date.now();
  const report = buildHealthReport([makeDataSource('push2')], makeEngine(), makeMemory());
  assert.ok(report.timestamp >= before);
  assert.ok(report.timestamp <= Date.now());
});
