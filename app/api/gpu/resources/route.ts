/**
 * GPU资源管理系统 — 资源总览API
 * GET /api/gpu/resources — 获取GPU/节点/资源池概览
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();

  // GPU统计
  const gpuStats = db.exec(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online,
      SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END) as offline,
      SUM(CASE WHEN status = 'maintenance' THEN 1 ELSE 0 END) as maintenance,
      SUM(CASE WHEN status = 'fault' THEN 1 ELSE 0 END) as fault,
      SUM(CASE WHEN status = 'reserved' THEN 1 ELSE 0 END) as reserved
    FROM gpu_devices
  `);

  // 按型号统计
  const byModel = db.exec(`
    SELECT model, COUNT(*) as count, 
           SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online
    FROM gpu_devices 
    GROUP BY model
  `);

  // 节点统计
  const nodeStats = db.exec(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END) as online,
      SUM(gpu_count) as total_gpus
    FROM nodes
  `);

  // 作业统计
  const jobStats = db.exec(`
    SELECT 
      COUNT(*) as total,
      SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END) as queued,
      SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) as running,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed
    FROM jobs
    WHERE created_at > unixepoch() - 86400
  `);

  // 资源池
  const pools = db.exec(`SELECT * FROM resource_pools`);

  // 最近告警
  const recentAlerts = db.exec(`
    SELECT a.*, g.name as gpu_name 
    FROM alerts a 
    LEFT JOIN gpu_devices g ON a.gpu_id = g.id 
    WHERE a.resolved = 0 
    ORDER BY a.created_at DESC 
    LIMIT 10
  `);

  return NextResponse.json({
    success: true,
    data: {
      gpuStats: gpuStats[0]?.values[0] || [],
      byModel: byModel[0]?.values || [],
      nodeStats: nodeStats[0]?.values[0] || [],
      jobStats: jobStats[0]?.values[0] || [],
      pools: pools[0]?.values || [],
      recentAlerts: recentAlerts[0]?.values || [],
    },
  });
}

// 初始化示例数据
export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  
  if (body.action === 'seed') {
    // 插入示例GPU设备
    const gpus = [
      { id: 'gpu-001', name: 'NVIDIA H100 80GB #1', model: 'H100', manufacturer: 'NVIDIA', memory_gb: 80, power_watt: 700, node_id: 'node-001', status: 'online', rack_location: 'A01-U30' },
      { id: 'gpu-002', name: 'NVIDIA H100 80GB #2', model: 'H100', manufacturer: 'NVIDIA', memory_gb: 80, power_watt: 700, node_id: 'node-001', status: 'online', rack_location: 'A01-U32' },
      { id: 'gpu-003', name: 'NVIDIA A100 80GB #1', model: 'A100', manufacturer: 'NVIDIA', memory_gb: 80, power_watt: 400, node_id: 'node-002', status: 'online', rack_location: 'A02-U10' },
      { id: 'gpu-004', name: 'NVIDIA A100 80GB #2', model: 'A100', manufacturer: 'NVIDIA', memory_gb: 80, power_watt: 400, node_id: 'node-002', status: 'maintenance', rack_location: 'A02-U12' },
      { id: 'gpu-005', name: 'AMD MI300X 192GB #1', model: 'MI300X', manufacturer: 'AMD', memory_gb: 192, power_watt: 750, node_id: 'node-003', status: 'online', rack_location: 'B01-U20' },
      { id: 'gpu-006', name: 'NVIDIA RTX 4090 24GB #1', model: 'RTX4090', manufacturer: 'NVIDIA', memory_gb: 24, power_watt: 450, node_id: 'node-004', status: 'online', rack_location: 'C01-U05' },
    ];

    for (const gpu of gpus) {
      db.run(
        `INSERT OR IGNORE INTO gpu_devices (id, name, model, manufacturer, memory_gb, power_watt, node_id, status, rack_location) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [gpu.id, gpu.name, gpu.model, gpu.manufacturer, gpu.memory_gb, gpu.power_watt, gpu.node_id, gpu.status, gpu.rack_location]
      );
    }

    // 插入示例节点
    const nodes = [
      { id: 'node-001', name: 'HGX-H100-01', cpu_model: 'Intel Xeon Platinum 8480+', cpu_count: 112, ram_gb: 2048, ib_ip: '10.0.1.1', management_ip: '192.168.1.101', rack_location: 'A01', status: 'online', gpu_count: 2 },
      { id: 'node-002', name: 'HGX-A100-01', cpu_model: 'AMD EPYC 7763', cpu_count: 128, ram_gb: 1024, ib_ip: '10.0.1.2', management_ip: '192.168.1.102', rack_location: 'A02', status: 'online', gpu_count: 2 },
      { id: 'node-003', name: 'AMD-MI300X-01', cpu_model: 'AMD EPYC 9654', cpu_count: 192, ram_gb: 3072, ib_ip: '10.0.1.3', management_ip: '192.168.1.103', rack_location: 'B01', status: 'online', gpu_count: 1 },
      { id: 'node-004', name: 'Dev-Workstation', cpu_model: 'Intel Core i9-14900K', cpu_count: 32, ram_gb: 128, ib_ip: null, management_ip: '192.168.1.104', rack_location: 'C01', status: 'online', gpu_count: 1 },
    ];

    for (const node of nodes) {
      db.run(
        `INSERT OR IGNORE INTO nodes (id, name, cpu_model, cpu_count, ram_gb, ib_ip, management_ip, rack_location, status, gpu_count) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [node.id, node.name, node.cpu_model, node.cpu_count, node.ram_gb, node.ib_ip, node.management_ip, node.rack_location, node.status, node.gpu_count]
      );
    }

    // 插入资源池
    const pools = [
      { id: 'pool-001', name: 'H100训练池', description: '高性能训练集群', gpu_ids: JSON.stringify(['gpu-001', 'gpu-002']), network_type: 'IB', status: 'active' },
      { id: 'pool-002', name: 'A100推理池', description: '推理服务集群', gpu_ids: JSON.stringify(['gpu-003']), network_type: 'RoCE', status: 'active' },
      { id: 'pool-003', name: '开发测试池', description: '开发调试用', gpu_ids: JSON.stringify(['gpu-006']), network_type: 'Ethernet', status: 'active' },
    ];

    for (const pool of pools) {
      db.run(
        `INSERT OR IGNORE INTO resource_pools (id, name, description, gpu_ids, network_type, status) 
         VALUES (?, ?, ?, ?, ?, ?)`,
        [pool.id, pool.name, pool.description, pool.gpu_ids, pool.network_type, pool.status]
      );
    }

    // 插入计费规则
    const rates = [
      { id: 'rate-001', gpu_model: 'H100', rate_per_hour: 25.0, effective_from: Math.floor(Date.now() / 1000) },
      { id: 'rate-002', gpu_model: 'A100', rate_per_hour: 12.0, effective_from: Math.floor(Date.now() / 1000) },
      { id: 'rate-003', gpu_model: 'MI300X', rate_per_hour: 20.0, effective_from: Math.floor(Date.now() / 1000) },
      { id: 'rate-004', gpu_model: 'RTX4090', rate_per_hour: 5.0, effective_from: Math.floor(Date.now() / 1000) },
    ];

    for (const rate of rates) {
      db.run(
        `INSERT OR IGNORE INTO billing_rates (id, gpu_model, rate_per_hour, effective_from) 
         VALUES (?, ?, ?, ?)`,
        [rate.id, rate.gpu_model, rate.rate_per_hour, rate.effective_from]
      );
    }

    // 插入示例用户
    const users = [
      { id: 'user-admin', username: 'admin', role: 'admin', team: '平台运维' },
      { id: 'user-mlteam', username: 'ml-team', role: 'user', team: '机器学习组' },
      { id: 'user-research', username: 'researcher', role: 'user', team: '研究组' },
    ];

    for (const user of users) {
      db.run(
        `INSERT OR IGNORE INTO users (id, username, role, team) VALUES (?, ?, ?, ?)`,
        [user.id, user.username, user.role, user.team]
      );
    }

    // 插入配额
    const quotas = [
      { id: 'quota-admin', user_id: 'user-admin', max_gpus: 8, max_concurrent_jobs: 10, max_gpu_hours_per_day: 192, priority: 100 },
      { id: 'quota-mlteam', user_id: 'user-mlteam', max_gpus: 4, max_concurrent_jobs: 5, max_gpu_hours_per_day: 96, priority: 50 },
      { id: 'quota-research', user_id: 'user-research', max_gpus: 2, max_concurrent_jobs: 3, max_gpu_hours_per_day: 48, priority: 30 },
    ];

    for (const quota of quotas) {
      db.run(
        `INSERT OR IGNORE INTO quotas (id, user_id, max_gpus, max_concurrent_jobs, max_gpu_hours_per_day, priority) 
         VALUES (?, ?, ?, ?, ?, ?)`,
        [quota.id, quota.user_id, quota.max_gpus, quota.max_concurrent_jobs, quota.max_gpu_hours_per_day, quota.priority]
      );
    }

    // 插入示例作业
    const now = Math.floor(Date.now() / 1000);
    const jobs = [
      { id: 'job-001', user_id: 'user-mlteam', name: 'LLaMA-3 Fine-tuning', type: 'training', status: 'running', gpu_count: 2, gpu_ids: JSON.stringify(['gpu-001', 'gpu-002']), priority: 50, progress: 45, started_at: now - 3600 * 4 },
      { id: 'job-002', user_id: 'user-research', name: 'Stable Diffusion Inference', type: 'inference', status: 'running', gpu_count: 1, gpu_ids: JSON.stringify(['gpu-003']), priority: 30, progress: 80, started_at: now - 3600 * 2 },
      { id: 'job-003', user_id: 'user-mlteam', name: 'Data Preprocessing', type: 'data_processing', status: 'queued', gpu_count: 1, priority: 20 },
      { id: 'job-004', user_id: 'user-research', name: 'BERT Pre-training', type: 'training', status: 'completed', gpu_count: 4, gpu_ids: JSON.stringify(['gpu-001', 'gpu-002', 'gpu-003', 'gpu-005']), priority: 40, progress: 100, started_at: now - 86400, finished_at: now - 43200, cost: 1200 },
    ];

    for (const job of jobs) {
      db.run(
        `INSERT OR IGNORE INTO jobs (id, user_id, name, type, status, gpu_count, gpu_ids, priority, progress, started_at, finished_at, cost) 
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [job.id, job.user_id, job.name, job.type, job.status, job.gpu_count, job.gpu_ids || '[]', job.priority, job.progress || 0, job.started_at || null, job.finished_at || null, job.cost || 0]
      );
    }

    // 插入示例告警
    const alerts = [
      { id: 'alert-001', gpu_id: 'gpu-004', type: 'fault', severity: 'critical', message: 'GPU-004 ECC错误计数超过阈值', value: 15, threshold: 10 },
      { id: 'alert-002', gpu_id: 'gpu-001', type: 'temperature', severity: 'warning', message: 'GPU-001 温度偏高 (82°C)', value: 82, threshold: 80 },
    ];

    for (const alert of alerts) {
      db.run(
        `INSERT OR IGNORE INTO alerts (id, gpu_id, type, severity, message, value, threshold) 
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [alert.id, alert.gpu_id, alert.type, alert.severity, alert.message, alert.value, alert.threshold]
      );
    }

    await saveDb();

    return NextResponse.json({ success: true, message: '示例数据已初始化' });
  }

  return NextResponse.json({ success: false, error: 'Unknown action' }, { status: 400 });
}
