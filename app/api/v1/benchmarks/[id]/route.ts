/**
 * Single Benchmark Detail API
 * GET /api/v1/benchmarks/[id] — 查询单个 benchmark 详细结果
 * 返回: 任务信息, 结果数组, 排名, 最佳模型推荐
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const db = await getGpuDb();
  const { id } = params;

  // 查询任务信息
  const taskResult = db.exec(`SELECT * FROM benchmark_tasks WHERE id = ?`, [id]);
  if (!taskResult[0]?.values?.length) {
    return NextResponse.json({ success: false, error: 'Benchmark not found' }, { status: 404 });
  }

  const columns = taskResult[0].columns;
  const taskRow = taskResult[0].values[0];
  const task: any = {};
  columns.forEach((col: string, i: number) => {
    task[col] = taskRow[i];
  });

  // Parse JSON fields
  try { task.model_ids = JSON.parse(task.model_ids); } catch { task.model_ids = []; }
  try { task.metrics = JSON.parse(task.metrics); } catch { task.metrics = []; }

  // 查询所有结果
  const resultsResult = db.exec(
    `SELECT * FROM benchmark_results WHERE benchmark_id = ? ORDER BY model_id, metric_name`,
    [id]
  );
  const resultCols = resultsResult[0]?.columns || [];
  const results = (resultsResult[0]?.values || []).map((row: any) => {
    const obj: any = {};
    resultCols.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    try { obj.raw_data = JSON.parse(obj.raw_data); } catch { /* keep raw */ }
    return obj;
  });

  // 计算各模型各指标的汇总
  const modelMap: any = {};
  for (const r of results) {
    if (!modelMap[r.model_id]) {
      modelMap[r.model_id] = {
        model_id: r.model_id,
        model_name: r.model_name,
        metrics: {},
      };
    }
    modelMap[r.model_id].metrics[r.metric_name] = r.metric_value;
  }

  const modelSummary = Object.values(modelMap);

  // 计算排名 (按综合得分排序)
  const ranked = modelSummary
    .map((m: any) => {
      const metricValues = Object.values(m.metrics) as number[];
      const avgScore = metricValues.length > 0
        ? metricValues.reduce((a: number, b: number) => a + b, 0) / metricValues.length
        : 0;
      return { ...m, avg_score: Math.round(avgScore * 100) / 100 };
    })
    .sort((a: any, b: any) => b.avg_score - a.avg_score);

  // 添加排名
  ranked.forEach((m: any, i: number) => {
    m.rank = i + 1;
  });

  // 最佳模型推荐
  const bestModel = ranked.length > 0 ? ranked[0] : null;

  return NextResponse.json({
    success: true,
    data: {
      task,
      results,
      model_summary: modelSummary,
      rankings: ranked,
      best_model: bestModel
        ? {
            model_id: bestModel.model_id,
            model_name: bestModel.model_name,
            avg_score: bestModel.avg_score,
            metrics: bestModel.metrics,
          }
        : null,
    },
  });
}
