/**
 * Fine-tuning Cost Estimate API
 * POST /api/v1/finetune/estimate — 成本估算（不创建任务）
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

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

export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      base_model_id,
      dataset_size = 1000,
      hyperparameters,
      gpu_count = 1,
    } = body;

    if (!base_model_id) {
      return NextResponse.json(
        { success: false, error: 'base_model_id is required' },
        { status: 400 }
      );
    }

    // 查询模型信息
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

    // 推荐GPU
    const recommendedGpu = recommendGpuModel(memoryRequirementGb, gpu_count);
    const ratePerHour = getRatePerHour(recommendedGpu);

    // 合并默认hyperparameters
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
    };

    // 估算
    const estimation = estimateTraining(dataset_size, mergedHyperparams, gpu_count, ratePerHour);

    // 生成不同GPU配置的对比
    const gpuOptions = [
      { gpu_model: 'T4', rate: 0.8 },
      { gpu_model: 'L4', rate: 1.2 },
      { gpu_model: 'A10-24G', rate: 1.8 },
      { gpu_model: 'V100-32G', rate: 2.5 },
      { gpu_model: 'A100-40G', rate: 3.5 },
      { gpu_model: 'A100-80G', rate: 4.5 },
      { gpu_model: 'H100', rate: 6.0 },
    ];

    const alternatives = gpuOptions
      .filter(opt => {
        // 过滤掉显存不够的
        const memoryNeeded = memoryRequirementGb * 1.5;
        const gpuMemory: Record<string, number> = {
          'T4': 16, 'L4': 24, 'A10-24G': 24, 'V100-32G': 32,
          'A100-40G': 40, 'A100-80G': 80, 'H100': 80,
        };
        return (gpuMemory[opt.gpu_model] || 0) >= memoryNeeded;
      })
      .map(opt => {
        const est = estimateTraining(dataset_size, mergedHyperparams, gpu_count, opt.rate);
        return {
          gpu_model: opt.gpu_model,
          rate_per_hour: opt.rate,
          estimated_cost: est.estimated_cost,
          estimated_duration_minutes: est.estimated_duration_minutes,
        };
      });

    return NextResponse.json({
      success: true,
      data: {
        base_model_id,
        base_model_name: baseModelName,
        memory_requirement_gb: memoryRequirementGb,
        dataset_size,
        hyperparameters: mergedHyperparams,
        gpu_count,
        recommended_gpu_model: recommendedGpu,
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
          formula: `cost = gpu_count × wall_clock_hours × rate_per_hour = ${gpu_count} × ${estimation.wall_clock_hours}h × $${ratePerHour}/h = $${estimation.estimated_cost}`,
        },
        alternatives,
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
