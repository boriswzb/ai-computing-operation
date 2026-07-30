/**
 * Single A/B Test API
 * GET /api/v1/ab-tests/[id] — 测试详情含结果对比
 * POST /api/v1/ab-tests/[id] — 操作 (pause/resume/stop/declare_winner)
 *
 * 对标 Baseten A/B test management, Seldon inference graphs
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'abr'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// GET — 测试详情含结果对比
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  const result = db.exec(
    `SELECT
       ab.*,
       ma.name as model_a_name, ma.provider as model_a_provider, ma.model_type as model_a_type,
       mb.name as model_b_name, mb.provider as model_b_provider, mb.model_type as model_b_type,
       ie.name as endpoint_name, ie.endpoint_url
     FROM ab_tests ab
     LEFT JOIN models ma ON ab.model_a_id = ma.id
     LEFT JOIN models mb ON ab.model_b_id = mb.id
     LEFT JOIN inference_endpoints ie ON ab.endpoint_id = ie.id
     WHERE ab.id = ?`,
    [id]
  );

  if (!result[0] || !result[0].values || result[0].values.length === 0) {
    return NextResponse.json({ success: false, error: `A/B test '${id}' not found` }, { status: 404 });
  }

  const columns = result[0].columns;
  const row = result[0].values[0];
  const test: any = {};
  columns.forEach((col: string, i: number) => { test[col] = row[i]; });

  // 获取详细结果
  const resultsResult = db.exec(
    `SELECT * FROM ab_test_results WHERE ab_test_id = ? ORDER BY created_at DESC`,
    [id]
  );
  const resultsCols = resultsResult[0]?.columns || [];
  const results = (resultsResult[0]?.values || []).map((rRow: any) => {
    const r: any = {};
    resultsCols.forEach((col: string, i: number) => { r[col] = rRow[i]; });
    return r;
  });

  // 聚合统计
  const aggResult = db.exec(
    `SELECT
       model_version,
       SUM(request_count) as total_requests,
       AVG(avg_latency) as avg_latency,
       AVG(avg_cost) as avg_cost,
       AVG(error_rate) as avg_error_rate,
       AVG(quality_score) as avg_quality,
       COUNT(*) as data_points
     FROM ab_test_results
     WHERE ab_test_id = ?
     GROUP BY model_version`,
    [id]
  );
  const aggCols = aggResult[0]?.columns || [];
  const aggregated: Array<{ model_version: string; total_requests: number; avg_latency: number; avg_cost: number; avg_error_rate: number; avg_quality: number; data_points: number }> = (aggResult[0]?.values || []).map((aRow: any) => {
    const a: any = {};
    aggCols.forEach((col: string, i: number) => { a[col] = aRow[i]; });
    return a;
  });

  // 计算持续时间
  let duration = null;
  if (test.started_at) {
    const end = test.ended_at || Math.floor(Date.now() / 1000);
    duration = end - test.started_at;
  }

  // 构建对比数据
  const comparison: any = {
    model_a: {
      id: test.model_a_id,
      name: test.model_a_name,
      provider: test.model_a_provider,
      traffic_split: test.traffic_split_a,
    },
    model_b: {
      id: test.model_b_id,
      name: test.model_b_name,
      provider: test.model_b_provider,
      traffic_split: test.traffic_split_b,
    },
  };

  // 填充聚合数据
  for (const agg of aggregated) {
    const target = agg.model_version === 'A' ? comparison.model_a : comparison.model_b;
    if (target) {
      target.total_requests = agg.total_requests;
      target.avg_latency = agg.avg_latency;
      target.avg_cost = agg.avg_cost;
      target.avg_error_rate = agg.avg_error_rate;
      target.avg_quality = agg.avg_quality;
      target.data_points = agg.data_points;
    }
  }

  // 计算胜率 (基于 metric)
  let winAnalysis = null;
  if (aggregated.length === 2) {
    const aData = aggregated.find((a: any) => a.model_version === 'A');
    const bData = aggregated.find((a: any) => a.model_version === 'B');
    if (aData && bData) {
      const metric = test.metric;
      let aWins = 0;
      let bWins = 0;

      if (metric === 'latency') {
        // 低延迟胜出
        if (aData.avg_latency < bData.avg_latency) aWins++; else bWins++;
        if (aData.avg_error_rate < bData.avg_error_rate) aWins++; else bWins++;
      } else if (metric === 'cost') {
        // 低成本胜出
        if (aData.avg_cost < bData.avg_cost) aWins++; else bWins++;
        if (aData.avg_error_rate < bData.avg_error_rate) aWins++; else bWins++;
      } else if (metric === 'quality') {
        // 高质量胜出
        if (aData.avg_quality > bData.avg_quality) aWins++; else bWins++;
        if (aData.avg_error_rate < bData.avg_error_rate) aWins++; else bWins++;
      }

      winAnalysis = {
        metric,
        a_wins: aWins,
        b_wins: bWins,
        leader: aWins > bWins ? 'A' : bWins > aWins ? 'B' : 'tie',
        confidence: Math.abs(aWins - bWins) / (aWins + bWins) || 0,
      };
    }
  }

  return NextResponse.json({
    success: true,
    data: {
      id: test.id,
      name: test.name,
      description: test.description,
      status: test.status,
      metric: test.metric,
      winner: test.winner,
      confidence: test.confidence,
      started_at: test.started_at,
      ended_at: test.ended_at,
      duration_seconds: duration,
      created_at: test.created_at,
      endpoint: test.endpoint_id ? {
        id: test.endpoint_id,
        name: test.endpoint_name,
        url: test.endpoint_url,
      } : null,
      comparison,
      win_analysis: winAnalysis,
      results,
      aggregated_stats: aggregated,
    },
  });
}

// POST — 操作 (pause/resume/stop/declare_winner)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  try {
    const body = await req.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json(
        { success: false, error: 'action is required (pause/resume/stop/declare_winner)' },
        { status: 400 }
      );
    }

    // 查询测试
    const result = db.exec(`SELECT * FROM ab_tests WHERE id = ?`, [id]);
    if (!result[0] || !result[0].values || result[0].values.length === 0) {
      return NextResponse.json({ success: false, error: `A/B test '${id}' not found` }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const test: any = {};
    columns.forEach((col: string, i: number) => { test[col] = row[i]; });

    const now = Math.floor(Date.now() / 1000);

    switch (action) {
      case 'pause': {
        if (test.status !== 'running') {
          return NextResponse.json(
            { success: false, error: `Cannot pause test in '${test.status}' status. Only 'running' tests can be paused.` },
            { status: 400 }
          );
        }

        db.run(`UPDATE ab_tests SET status = 'paused' WHERE id = ?`, [id]);

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'paused',
            message: 'A/B test paused',
          },
        });
      }

      case 'resume': {
        if (test.status !== 'paused') {
          return NextResponse.json(
            { success: false, error: `Cannot resume test in '${test.status}' status. Only 'paused' tests can be resumed.` },
            { status: 400 }
          );
        }

        db.run(`UPDATE ab_tests SET status = 'running' WHERE id = ?`, [id]);

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'running',
            message: 'A/B test resumed',
          },
        });
      }

      case 'stop': {
        if (test.status === 'completed') {
          return NextResponse.json(
            { success: false, error: 'Test is already completed' },
            { status: 400 }
          );
        }

        db.run(`UPDATE ab_tests SET status = 'completed', ended_at = ? WHERE id = ?`, [now, id]);

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'completed',
            ended_at: now,
            message: 'A/B test stopped and marked as completed',
          },
        });
      }

      case 'declare_winner': {
        if (test.status === 'completed') {
          return NextResponse.json(
            { success: false, error: 'Cannot declare winner on a completed test' },
            { status: 400 }
          );
        }

        const { winner, confidence } = body;

        if (!winner || !['A', 'B', 'tie'].includes(winner)) {
          return NextResponse.json(
            { success: false, error: 'winner must be A, B, or tie' },
            { status: 400 }
          );
        }

        const conf = confidence !== undefined ? confidence : test.confidence || 0;

        db.run(
          `UPDATE ab_tests SET winner = ?, confidence = ?, status = 'completed', ended_at = ? WHERE id = ?`,
          [winner, conf, now, id]
        );

        // 如果 winner 是 A 或 B，自动将对应模型部署为 production
        if (winner === 'A' || winner === 'B') {
          const winningModelId = winner === 'A' ? test.model_a_id : test.model_b_id;

          // 检查是否已有该模型的 production 部署
          const existingProd = db.exec(
            `SELECT id FROM model_deployments WHERE model_id = ? AND deployment_type = 'production' AND status = 'active'`,
            [winningModelId]
          );

          if (!existingProd[0]?.values?.length) {
            // 自动创建 production 部署
            const deployId = genId('md');
            db.run(
              `INSERT INTO model_deployments (id, model_id, endpoint_id, deployment_type, traffic_percent, status, deployed_by, deployed_at, created_at)
               VALUES (?, ?, ?, 'production', 100, 'active', 'ab_test', ?, ?)`,
              [deployId, winningModelId, test.endpoint_id || null, now, now]
            );
          }
        }

        return NextResponse.json({
          success: true,
          data: {
            id,
            winner,
            confidence: conf,
            status: 'completed',
            ended_at: now,
            message: `Winner declared: Model ${winner}${winner !== 'tie' ? ' (auto-deployed as production)' : ''}`,
          },
        });
      }

      case 'update_traffic': {
        if (test.status !== 'running') {
          return NextResponse.json(
            { success: false, error: `Cannot update traffic in '${test.status}' status. Only 'running' tests can be modified.` },
            { status: 400 }
          );
        }

        const { traffic_split_a, traffic_split_b } = body;

        if (traffic_split_a === undefined || traffic_split_b === undefined) {
          return NextResponse.json(
            { success: false, error: 'traffic_split_a and traffic_split_b are required' },
            { status: 400 }
          );
        }

        if (traffic_split_a + traffic_split_b !== 100) {
          return NextResponse.json(
            { success: false, error: 'traffic_split_a + traffic_split_b must equal 100' },
            { status: 400 }
          );
        }

        db.run(
          `UPDATE ab_tests SET traffic_split_a = ?, traffic_split_b = ? WHERE id = ?`,
          [traffic_split_a, traffic_split_b, id]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            traffic_split: { a: traffic_split_a, b: traffic_split_b },
            message: 'Traffic split updated',
          },
        });
      }

      case 'add_result': {
        if (test.status !== 'running') {
          return NextResponse.json(
            { success: false, error: `Cannot add results in '${test.status}' status. Test must be 'running'.` },
            { status: 400 }
          );
        }

        const { model_version, request_count, avg_latency, avg_cost, error_rate, quality_score } = body;

        if (!model_version || !['A', 'B'].includes(model_version)) {
          return NextResponse.json(
            { success: false, error: 'model_version must be A or B' },
            { status: 400 }
          );
        }

        const resultId = genId('abr');
        db.run(
          `INSERT INTO ab_test_results (id, ab_test_id, model_version, request_count, avg_latency, avg_cost, error_rate, quality_score, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [resultId, id, model_version, request_count || 0, avg_latency || 0, avg_cost || 0, error_rate || 0, quality_score || 0, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id: resultId,
            ab_test_id: id,
            model_version,
            request_count: request_count || 0,
            avg_latency: avg_latency || 0,
            avg_cost: avg_cost || 0,
            error_rate: error_rate || 0,
            quality_score: quality_score || 0,
            created_at: now,
            message: 'Result data point added',
          },
        }, { status: 201 });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unknown action '${action}'. Supported: pause, resume, stop, declare_winner, update_traffic, add_result` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
