/**
 * Fine-tuning Tasks API (对标 Together AI Fine-Tuning Platform)
 * POST /api/v1/finetune — 创建 fine-tuning 任务
 * GET /api/v1/finetune — 查询任务列表（支持 status, org_id 过滤）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'ft'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 估算训练成本和时长
 * 算法: 每1000样本约需1 GPU-hour (基础)，受epochs、task_type、gpu_count影响
 */
function estimateTraining(datasetSize: number, hyperparameters: any, gpuCount: number, ratePerHour: number) {
  const epochs = hyperparameters?.epochs || 3;
  const taskType = hyperparameters?.task_type || 'sft';

  // 基础: 每1000样本 × 1 epoch = 1 GPU-hour
  const baseHoursPer1kSamples = 1.0;

  // 任务类型乘数
  const taskMultiplier = taskType === 'dpo' ? 1.5 : taskType === 'instruction' ? 1.2 : 1.0;

  // 计算总GPU-hours
  const samplesInK = Math.max(datasetSize, 100) / 1000;
  const totalGpuHours = samplesInK * baseHoursPer1kSamples * epochs * taskMultiplier;

  // GPU加速 (多GPU并非线性，效率递减)
  const scalingEfficiency = gpuCount === 1 ? 1.0 : gpuCount === 2 ? 0.9 : gpuCount === 4 ? 0.8 : gpuCount === 8 ? 0.7 : 0.6;
  const wallClockHours = totalGpuHours / (gpuCount * scalingEfficiency);

  const estimatedMinutes = Math.ceil(wallClockHours * 60);
  const estimatedCost = Math.round(gpuCount * wallClockHours * ratePerHour * 100) / 100;

  return {
    estimated_duration_minutes: estimatedMinutes,
    estimated_cost: estimatedCost,
    gpu_hours: Math.round(totalGpuHours * 100) / 100,
    wall_clock_hours: Math.round(wallClockHours * 100) / 100,
    scaling_efficiency: scalingEfficiency,
  };
}

/**
 * 推荐GPU型号
 */
function recommendGpuModel(baseModelMemoryGb: number, gpuCount: number): string {
  const totalMemoryNeeded = baseModelMemoryGb * 1.5; // 训练需要额外显存
  if (totalMemoryNeeded > 80) return 'A100-80G';
  if (totalMemoryNeeded > 40) return 'A100-40G';
  if (totalMemoryNeeded > 24) return 'A10-24G';
  if (totalMemoryNeeded > 16) return 'V100-32G';
  return 'A10-24G';
}

/**
 * 获取GPU小时费率
 */
function getRatePerHour(gpuModel: string): number {
  const rates: Record<string, number> = {
    'A100-80G': 4.5,
    'A100-40G': 3.5,
    'A10-24G': 1.8,
    'V100-32G': 2.5,
    'H100': 6.0,
    'L4': 1.2,
    'T4': 0.8,
  };
  return rates[gpuModel] || 2.0;
}

// POST — 创建 fine-tuning 任务
export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      name,
      description,
      base_model_id,
      task_type = 'sft',
      hyperparameters,
      dataset_name,
      dataset_size = 0,
      dataset_url,
      gpu_count = 1,
      org_id,
      user_id,
    } = body;

    // 验证必填字段
    if (!name) {
      return NextResponse.json(
        { success: false, error: 'name is required' },
        { status: 400 }
      );
    }
    if (!base_model_id) {
      return NextResponse.json(
        { success: false, error: 'base_model_id is required' },
        { status: 400 }
      );
    }

    // 验证base_model存在
    const modelResult = db.exec('SELECT id, name, memory_requirement_gb, parameter_count FROM models WHERE id = ?', [base_model_id]);
    if (!modelResult[0] || !modelResult[0].values || modelResult[0].values.length === 0) {
      return NextResponse.json(
        { success: false, error: `Base model '${base_model_id}' not found` },
        { status: 404 }
      );
    }

    const modelRow = modelResult[0].values[0];
    const baseModelName = modelRow[1] as string;
    const memoryRequirementGb = modelRow[2] as number || 16;

    // 推荐GPU型号
    const recommendedGpu = recommendGpuModel(memoryRequirementGb, gpu_count);
    const ratePerHour = getRatePerHour(recommendedGpu);

    // 合并hyperparameters
    const mergedHyperparams = {
      epochs: 3,
      learning_rate: 2e-5,
      batch_size: 4,
      warmup_steps: 100,
      max_seq_length: 2048,
      lora_r: 16,
      lora_alpha: 32,
      lora_dropout: 0.05,
      ...hyperparameters,
      task_type,
    };

    // 估算成本和时长
    const estimation = estimateTraining(dataset_size, mergedHyperparams, gpu_count, ratePerHour);

    const id = genId('ft');
    const now = Math.floor(Date.now() / 1000);

    db.run(
      `INSERT INTO finetune_tasks (
        id, name, description, base_model_id, base_model_name, task_type,
        dataset_name, dataset_size, dataset_url, hyperparameters,
        status, progress, org_id, user_id, gpu_count, gpu_model,
        estimated_cost, estimated_duration_minutes,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'draft', 0, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        name,
        description || '',
        base_model_id,
        baseModelName,
        task_type,
        dataset_name || '',
        dataset_size,
        dataset_url || '',
        JSON.stringify(mergedHyperparams),
        org_id || null,
        user_id || null,
        gpu_count,
        recommendedGpu,
        estimation.estimated_cost,
        estimation.estimated_duration_minutes,
        now,
        now,
      ]
    );

    return NextResponse.json({
      success: true,
      data: {
        id,
        name,
        description: description || '',
        base_model_id,
        base_model_name: baseModelName,
        task_type,
        dataset_name: dataset_name || '',
        dataset_size,
        hyperparameters: mergedHyperparams,
        status: 'draft',
        progress: 0,
        gpu_count,
        gpu_model: recommendedGpu,
        estimated_cost: estimation.estimated_cost,
        estimated_duration_minutes: estimation.estimated_duration_minutes,
        cost_breakdown: {
          gpu_count,
          gpu_model: recommendedGpu,
          rate_per_hour: ratePerHour,
          estimated_gpu_hours: estimation.gpu_hours,
          estimated_wall_clock_hours: estimation.wall_clock_hours,
          scaling_efficiency: estimation.scaling_efficiency,
          total_cost: estimation.estimated_cost,
        },
        created_at: now,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}

// GET — 查询 fine-tuning 任务列表
export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const statusFilter = searchParams.get('status');
  const orgFilter = searchParams.get('org_id');
  const limit = parseInt(searchParams.get('limit') || '50');
  const offset = parseInt(searchParams.get('offset') || '0');

  let query = `SELECT * FROM finetune_tasks WHERE 1=1`;
  const params: any[] = [];

  if (statusFilter) {
    query += ` AND status = ?`;
    params.push(statusFilter);
  }
  if (orgFilter) {
    query += ` AND org_id = ?`;
    params.push(orgFilter);
  }

  query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  params.push(limit, offset);

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const tasks = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => {
      obj[col] = row[i];
    });
    // Parse JSON fields
    try { obj.hyperparameters = JSON.parse(obj.hyperparameters); } catch { /* keep raw */ }
    try { obj.metrics = JSON.parse(obj.metrics); } catch { /* keep raw */ }
    return obj;
  });

  // 统计
  const statsResult = db.exec(`SELECT status, COUNT(*) as count FROM finetune_tasks GROUP BY status`);
  const stats: Record<string, number> = {};
  const statsRows: any[] = statsResult[0]?.values || [];
  for (const row of statsRows) {
    stats[row[0] as string] = row[1] as number;
  }

  // 总成本
  const costResult = db.exec(`SELECT SUM(estimated_cost) as total_estimated, SUM(actual_cost) as total_actual FROM finetune_tasks`);
  const totalEstimatedCost = (costResult[0]?.values?.[0]?.[0] as number) || 0;
  const totalActualCost = (costResult[0]?.values?.[0]?.[1] as number) || 0;

  return NextResponse.json({
    success: true,
    data: {
      tasks,
      total: tasks.length,
      stats: {
        draft: stats.draft || 0,
        queued: stats.queued || 0,
        running: stats.running || 0,
        paused: stats.paused || 0,
        completed: stats.completed || 0,
        failed: stats.failed || 0,
        cancelled: stats.cancelled || 0,
      },
      cost_summary: {
        total_estimated_cost: Math.round(totalEstimatedCost * 100) / 100,
        total_actual_cost: Math.round(totalActualCost * 100) / 100,
        running_count: stats.running || 0,
        completed_count: stats.completed || 0,
      },
    },
  });
}
