/**
 * Benchmark Tasks API
 * POST /api/v1/benchmarks — 创建 benchmark 任务
 * GET /api/v1/benchmarks — 查询 benchmark 列表（支持 status, org_id 过滤）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'bt'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const { name, description, model_ids, dataset_name, metrics, created_by, org_id } = body;

    if (!name || !model_ids || !Array.isArray(model_ids) || model_ids.length === 0) {
      return NextResponse.json(
        { success: false, error: 'name and model_ids (non-empty array) are required' },
        { status: 400 }
      );
    }

    const id = genId('bt');
    const now = Math.floor(Date.now() / 1000);
    const defaultMetrics = ['accuracy', 'latency', 'cost', 'throughput'];
    const benchmarkMetrics = metrics && Array.isArray(metrics) ? metrics : defaultMetrics;

    // 计算 total_tests: 模型数 × 指标数
    const totalTests = model_ids.length * benchmarkMetrics.length;

    db.run(
      `INSERT INTO benchmark_tasks (id, name, description, model_ids, dataset_name, metrics, status, created_by, org_id, total_tests, completed_tests, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, 0, ?)`,
      [
        id,
        name,
        description || '',
        JSON.stringify(model_ids),
        dataset_name || 'default-suite',
        JSON.stringify(benchmarkMetrics),
        created_by || 'system',
        org_id || null,
        totalTests,
        now,
      ]
    );

    return NextResponse.json({
      success: true,
      data: {
        id,
        name,
        description: description || '',
        model_ids,
        dataset_name: dataset_name || 'default-suite',
        metrics: benchmarkMetrics,
        status: 'pending',
        total_tests: totalTests,
        completed_tests: 0,
        created_at: now,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get('status');
  const orgFilter = searchParams.get('org_id');

  let query = `SELECT * FROM benchmark_tasks WHERE 1=1`;
  const params: any[] = [];

  if (statusFilter) {
    query += ` AND status = ?`;
    params.push(statusFilter);
  }
  if (orgFilter) {
    query += ` AND org_id = ?`;
    params.push(orgFilter);
  }

  query += ` ORDER BY created_at DESC`;

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const tasks = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    // Parse JSON fields
    try { obj.model_ids = JSON.parse(obj.model_ids); } catch { /* keep raw */ }
    try { obj.metrics = JSON.parse(obj.metrics); } catch { /* keep raw */ }
    return obj;
  });

  // 统计
  const statsResult = db.exec(`SELECT status, COUNT(*) as count FROM benchmark_tasks GROUP BY status`);
  const stats: Record<string, number> = {};
  const statsRows: any[] = statsResult[0]?.values || [];
  for (const row of statsRows) {
    stats[row[0] as string] = row[1] as number;
  }

  return NextResponse.json({
    success: true,
    data: {
      tasks,
      total: tasks.length,
      stats: {
        pending: stats.pending || 0,
        running: stats.running || 0,
        completed: stats.completed || 0,
        failed: stats.failed || 0,
      },
    },
  });
}
