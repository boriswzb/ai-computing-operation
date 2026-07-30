/**
 * A/B Tests API
 * GET /api/v1/ab-tests?status=running — A/B测试列表
 * POST /api/v1/ab-tests — 创建A/B测试
 *
 * 对标 Baseten A/B Testing, Seldon Multi-Model Routing
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'ab'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// GET — A/B测试列表
export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const status = searchParams.get('status');
  const endpointId = searchParams.get('endpoint_id');

  let query = `
    SELECT
      ab.*,
      ma.name as model_a_name, ma.provider as model_a_provider,
      mb.name as model_b_name, mb.provider as model_b_provider,
      ie.name as endpoint_name
    FROM ab_tests ab
    LEFT JOIN models ma ON ab.model_a_id = ma.id
    LEFT JOIN models mb ON ab.model_b_id = mb.id
    LEFT JOIN inference_endpoints ie ON ab.endpoint_id = ie.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (status) {
    query += ` AND ab.status = ?`;
    params.push(status);
  }
  if (endpointId) {
    query += ` AND ab.endpoint_id = ?`;
    params.push(endpointId);
  }

  query += ` ORDER BY ab.created_at DESC`;

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const tests = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => { obj[col] = row[i]; });

    // 获取测试结果统计
    const resultsStats = db.exec(
      `SELECT
         model_version,
         SUM(request_count) as total_requests,
         AVG(avg_latency) as avg_latency,
         AVG(avg_cost) as avg_cost,
         AVG(error_rate) as avg_error_rate,
         AVG(quality_score) as avg_quality
       FROM ab_test_results
       WHERE ab_test_id = ?
       GROUP BY model_version`,
      [obj.id]
    );

    const statsCols = resultsStats[0]?.columns || [];
    const results = (resultsStats[0]?.values || []).map((rRow: any) => {
      const r: any = {};
      statsCols.forEach((col: string, i: number) => { r[col] = rRow[i]; });
      return r;
    });

    // 计算持续时间
    let duration = null;
    if (obj.started_at) {
      const end = obj.ended_at || Math.floor(Date.now() / 1000);
      duration = end - obj.started_at;
    }

    return {
      id: obj.id,
      name: obj.name,
      description: obj.description,
      model_a: {
        id: obj.model_a_id,
        name: obj.model_a_name,
        provider: obj.model_a_provider,
      },
      model_b: {
        id: obj.model_b_id,
        name: obj.model_b_name,
        provider: obj.model_b_provider,
      },
      endpoint_id: obj.endpoint_id,
      endpoint_name: obj.endpoint_name,
      traffic_split: {
        a: obj.traffic_split_a,
        b: obj.traffic_split_b,
      },
      status: obj.status,
      metric: obj.metric,
      winner: obj.winner,
      confidence: obj.confidence,
      started_at: obj.started_at,
      ended_at: obj.ended_at,
      duration_seconds: duration,
      created_at: obj.created_at,
      results_summary: results,
    };
  });

  // 统计
  const statsResult = db.exec(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) as running_count,
      SUM(CASE WHEN status = 'paused' THEN 1 ELSE 0 END) as paused_count,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count
    FROM ab_tests
  `);
  const statsCols = statsResult[0]?.columns || [];
  const statsRow = statsResult[0]?.values?.[0] || [];
  const stats: any = {};
  statsCols.forEach((col: string, i: number) => { stats[col] = statsRow[i]; });

  return NextResponse.json({
    object: 'list',
    data: tests,
    stats: {
      total: stats.total || 0,
      running: stats.running_count || 0,
      paused: stats.paused_count || 0,
      completed: stats.completed_count || 0,
    },
  });
}

// POST — 创建A/B测试
export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      name,
      description,
      model_a_id,
      model_b_id,
      endpoint_id,
      traffic_split_a = 50,
      traffic_split_b = 50,
      metric = 'latency',
    } = body;

    if (!name || !model_a_id || !model_b_id) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: name, model_a_id, model_b_id' },
        { status: 400 }
      );
    }

    if (model_a_id === model_b_id) {
      return NextResponse.json(
        { success: false, error: 'model_a_id and model_b_id must be different' },
        { status: 400 }
      );
    }

    // 验证 traffic split
    if (traffic_split_a + traffic_split_b !== 100) {
      return NextResponse.json(
        { success: false, error: 'traffic_split_a + traffic_split_b must equal 100' },
        { status: 400 }
      );
    }

    // 验证 metric
    if (!['latency', 'cost', 'quality'].includes(metric)) {
      return NextResponse.json(
        { success: false, error: 'metric must be latency, cost, or quality' },
        { status: 400 }
      );
    }

    // 验证 models 存在
    const modelAExists = db.exec(`SELECT id, name FROM models WHERE id = ?`, [model_a_id]);
    if (!modelAExists[0]?.values?.length) {
      return NextResponse.json({ success: false, error: 'Model A not found' }, { status: 404 });
    }

    const modelBExists = db.exec(`SELECT id, name FROM models WHERE id = ?`, [model_b_id]);
    if (!modelBExists[0]?.values?.length) {
      return NextResponse.json({ success: false, error: 'Model B not found' }, { status: 404 });
    }

    // 验证 endpoint 存在 (如果提供)
    if (endpoint_id) {
      const endpointExists = db.exec(`SELECT id FROM inference_endpoints WHERE id = ?`, [endpoint_id]);
      if (!endpointExists[0]?.values?.length) {
        return NextResponse.json({ success: false, error: 'Endpoint not found' }, { status: 404 });
      }
    }

    const id = genId('ab');
    const now = Math.floor(Date.now() / 1000);

    db.run(
      `INSERT INTO ab_tests (id, name, description, model_a_id, model_b_id, endpoint_id, traffic_split_a, traffic_split_b, status, metric, started_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'running', ?, ?, ?)`,
      [id, name, description || null, model_a_id, model_b_id, endpoint_id || null, traffic_split_a, traffic_split_b, metric, now, now]
    );

    return NextResponse.json({
      success: true,
      data: {
        id,
        name,
        description: description || null,
        model_a: {
          id: model_a_id,
          name: modelAExists[0].values[0][1],
        },
        model_b: {
          id: model_b_id,
          name: modelBExists[0].values[0][1],
        },
        endpoint_id: endpoint_id || null,
        traffic_split: {
          a: traffic_split_a,
          b: traffic_split_b,
        },
        status: 'running',
        metric,
        started_at: now,
        created_at: now,
        message: 'A/B test created and started',
      },
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
