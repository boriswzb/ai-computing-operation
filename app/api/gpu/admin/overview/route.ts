/**
 * GPU算力运营系统 — 管理员总览API
 * GET /api/gpu/admin/overview — 获取运营总览数据
 * POST /api/gpu/admin/overview — 初始化/重置数据
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // GPU统计: [total, online, offline, maintenance, fault, reserved, totalMemory]
  const gpuStats = db.exec(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online,
      SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) as offline,
      SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenance,
      SUM(CASE WHEN status = 'fault' THEN 1 ELSE 0 END) as fault,
      SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reserved,
      SUM(memory_gb) as total_memory
    FROM gpu_devices
  `);

  // 按型号统计: [model, count, memory_gb, online]
  const byModel = db.exec(`
    SELECT model, COUNT(*) as count, MAX(memory_gb) as memory,
           SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online
    FROM gpu_devices 
    GROUP BY model
  `);

  // 节点统计: [total, online, total_gpus]
  const nodeStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online,
           SUM(gpu_count) as total_gpus
    FROM nodes
  `);

  // 组织统计: [total, active]
  const orgStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
    FROM organizations
  `);

  // 用户统计: [total, active]
  const userStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
    FROM users
  `);

  // 今日作业统计: [total, queued, running, completed, failed]
  const jobStatsToday = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) as queued,
           SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) as running,
           SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
           SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
    FROM jobs WHERE created_at > unixepoch() - 86400
  `);

  // 本月作业统计: [count, total_cost]
  const jobStatsMonth = db.exec(`
    SELECT COUNT(*) as count, SUM(cost) as total_cost
    FROM jobs WHERE created_at > unixepoch() - 30 * 86400
  `);

  // 模型统计: [total, active]
  const modelStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
    FROM models
  `);

  // 推理端点统计: [total, active]
  const endpointStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active
    FROM inference_endpoints
  `);

  // Token统计: [total_tokens, prompt_tokens, completion_tokens, cost, requests]
  const tokenStats = db.exec(`
    SELECT SUM(total_tokens) as total_tokens,
           SUM(prompt_tokens) as prompt_tokens,
           SUM(completion_tokens) as completion_tokens,
           SUM(cost) as total_cost,
           COUNT(*) as requests
    FROM token_usage WHERE timestamp > unixepoch() - 86400
  `);

  // 告警统计: [total, critical, warning]
  const alertStats = db.exec(`
    SELECT COUNT(*) as total,
           SUM(CASE WHEN severity = 'critical' THEN 1 ELSE 0 END) as critical,
           SUM(CASE WHEN severity = 'warning' THEN 1 ELSE 0 END) as warning
    FROM alerts WHERE resolved = 0
  `);

  // SLA违规
  const slaViolations = db.exec(`
    SELECT COUNT(*) as count FROM sla_violations WHERE resolved = 0
  `);

  // 平均利用率
  const avgUtil = db.exec(`
    SELECT AVG(utilization) FROM metrics WHERE timestamp > unixepoch() - 3600
  `);

  // 本月收入
  const revenue = db.exec(`
    SELECT SUM(total_cost) as revenue FROM bills WHERE status = 'paid' AND period_start > unixepoch() - 30 * 86400
  `);

  return NextResponse.json({
    success: true,
    data: {
      infrastructure: {
        gpu: gpuStats[0]?.values[0] || [0, 0, 0, 0, 0, 0, 0],
        byModel: byModel[0]?.values || [],
        nodes: nodeStats[0]?.values[0] || [0, 0, 0],
      },
      tenants: {
        organizations: orgStats[0]?.values[0] || [0, 0],
        users: userStats[0]?.values[0] || [0, 0],
      },
      jobs: {
        today: jobStatsToday[0]?.values[0] || [0, 0, 0, 0, 0],
        month: jobStatsMonth[0]?.values[0] || [0, 0],
      },
      modelServices: {
        models: modelStats[0]?.values[0] || [0, 0],
        endpoints: endpointStats[0]?.values[0] || [0, 0],
        tokens: tokenStats[0]?.values[0] || [0, 0, 0, 0, 0],
      },
      operations: {
        revenue: revenue[0]?.values[0]?.[0] || 0,
        alerts: alertStats[0]?.values[0] || [0, 0, 0],
        slaViolations: slaViolations[0]?.values[0]?.[0] || 0,
        avgUtilization: (avgUtil[0]?.values[0]?.[0] || 0).toFixed(1),
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  if (body.action === 'seed') {
    // 已由 SQL 脚本填充，直接返回成功
    return NextResponse.json({ success: true, message: '数据已就绪' });
  }

  return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
}
