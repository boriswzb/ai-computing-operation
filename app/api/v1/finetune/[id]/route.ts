/**
 * Single Fine-tuning Task API
 * GET /api/v1/finetune/[id] — 查询单个任务详情（包括 checkpoints 和 metrics）
 * POST /api/v1/finetune/[id] — 操作任务 (action: start/pause/cancel/deploy)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'fc'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// GET — 查询单个任务详情
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  const result = db.exec(`SELECT * FROM finetune_tasks WHERE id = ?`, [id]);
  if (!result[0] || !result[0].values || result[0].values.length === 0) {
    return NextResponse.json(
      { success: false, error: `Fine-tuning task '${id}' not found` },
      { status: 404 }
    );
  }

  const columns = result[0].columns;
  const row = result[0].values[0];
  const task: any = {};
  columns.forEach((col: string, i: number) => {
    task[col] = row[i];
  });

  // Parse JSON fields
  try { task.hyperparameters = JSON.parse(task.hyperparameters); } catch { /* keep raw */ }
  try { task.metrics = JSON.parse(task.metrics); } catch { /* keep raw */ }

  // 查询 checkpoints
  const cpResult = db.exec(
    `SELECT * FROM finetune_checkpoints WHERE finetune_task_id = ? ORDER BY step ASC`,
    [id]
  );
  const cpColumns = cpResult[0]?.columns || [];
  const checkpoints = (cpResult[0]?.values || []).map((cpRow: any) => {
    const cp: any = {};
    cpColumns.forEach((col: string, i: number) => {
      cp[col] = cpRow[i];
    });
    try { cp.metrics = JSON.parse(cp.metrics); } catch { /* keep raw */ }
    return cp;
  });

  // 计算运行时长
  let durationMinutes = task.actual_duration_minutes || 0;
  if (task.started_at && !task.completed_at) {
    durationMinutes = Math.floor((Math.floor(Date.now() / 1000) - task.started_at) / 60);
  }

  return NextResponse.json({
    success: true,
    data: {
      ...task,
      duration_minutes: durationMinutes,
      checkpoints,
      checkpoint_count: checkpoints.length,
    },
  });
}

// POST — 操作任务
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  try {
    const body = await req.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json(
        { success: false, error: 'action is required (start/pause/cancel/deploy)' },
        { status: 400 }
      );
    }

    // 查询任务
    const result = db.exec(`SELECT * FROM finetune_tasks WHERE id = ?`, [id]);
    if (!result[0] || !result[0].values || result[0].values.length === 0) {
      return NextResponse.json(
        { success: false, error: `Fine-tuning task '${id}' not found` },
        { status: 404 }
      );
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const task: any = {};
    columns.forEach((col: string, i: number) => {
      task[col] = row[i];
    });

    const now = Math.floor(Date.now() / 1000);

    switch (action) {
      case 'start': {
        if (task.status !== 'draft' && task.status !== 'queued') {
          return NextResponse.json(
            { success: false, error: `Cannot start task in '${task.status}' status. Only 'draft' or 'queued' tasks can be started.` },
            { status: 400 }
          );
        }
        db.run(
          `UPDATE finetune_tasks SET status = 'running', progress = 0, started_at = ?, updated_at = ? WHERE id = ?`,
          [now, now, id]
        );
        return NextResponse.json({
          success: true,
          data: { id, status: 'running', started_at: now, message: 'Training task started' },
        });
      }

      case 'pause': {
        if (task.status !== 'running') {
          return NextResponse.json(
            { success: false, error: `Cannot pause task in '${task.status}' status. Only 'running' tasks can be paused.` },
            { status: 400 }
          );
        }
        // 保存checkpoint后暂停
        const cpId = genId('fc');
        db.run(
          `INSERT INTO finetune_checkpoints (id, finetune_task_id, checkpoint_name, step, loss, metrics, file_path, size_mb, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            cpId,
            id,
            `pause-checkpoint-${now}`,
            Math.floor(task.progress * 100),
            task.metrics ? JSON.parse(task.metrics)?.final_loss || 0.5 : 0.5,
            JSON.stringify({ paused_at: now, progress: task.progress }),
            `/checkpoints/${id}/pause-${now}.pt`,
            500,
            now,
          ]
        );
        db.run(
          `UPDATE finetune_tasks SET status = 'paused', updated_at = ? WHERE id = ?`,
          [now, id]
        );
        return NextResponse.json({
          success: true,
          data: { id, status: 'paused', checkpoint_saved: cpId, message: 'Training paused, checkpoint saved' },
        });
      }

      case 'cancel': {
        if (task.status === 'completed' || task.status === 'failed' || task.status === 'cancelled') {
          return NextResponse.json(
            { success: false, error: `Task is already in '${task.status}' status.` },
            { status: 400 }
          );
        }
        db.run(
          `UPDATE finetune_tasks SET status = 'cancelled', completed_at = ?, actual_duration_minutes = ?, updated_at = ? WHERE id = ?`,
          [now, task.started_at ? Math.floor((now - task.started_at) / 60) : 0, now, id]
        );
        return NextResponse.json({
          success: true,
          data: { id, status: 'cancelled', message: 'Training task cancelled' },
        });
      }

      case 'deploy': {
        if (task.status !== 'completed') {
          return NextResponse.json(
            { success: false, error: `Cannot deploy task in '${task.status}' status. Only 'completed' tasks can be deployed.` },
            { status: 400 }
          );
        }

        // 创建推理端点
        const endpointId = genId('ep');
        const outputModelId = task.output_model_id || id;
        const endpointName = `${task.name}-finetuned`;

        // 创建 output model 记录（如果不存在）
        if (!task.output_model_id) {
          db.run(
            `INSERT INTO models (id, name, version, provider, model_type, parameter_count, context_length, description, status, tags, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
            [
              outputModelId,
              endpointName,
              'v1-finetuned',
              'finetune',
              'finetuned',
              'unknown',
              task.hyperparameters ? JSON.parse(task.hyperparameters)?.max_seq_length || 2048 : 2048,
              `Fine-tuned model from ${task.base_model_name} (${task.task_type})`,
              JSON.stringify([task.task_type, 'finetuned']),
              now,
              now,
            ]
          );
        }

        // 创建推理端点
        db.run(
          `INSERT INTO inference_endpoints (id, name, model_id, gpu_id, endpoint_url, status, replicas, auto_scaling, min_replicas, max_replicas, created_at, updated_at)
           VALUES (?, ?, ?, NULL, ?, 'active', 1, 0, 1, 4, ?, ?)`,
          [
            endpointId,
            endpointName,
            outputModelId,
            `/v1/endpoints/${endpointId}`,
            now,
            now,
          ]
        );

        // 更新 finetune_tasks
        db.run(
          `UPDATE finetune_tasks SET output_model_id = ?, output_model_name = ?, updated_at = ? WHERE id = ?`,
          [outputModelId, endpointName, now, id]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            endpoint_id: endpointId,
            endpoint_name: endpointName,
            endpoint_url: `/v1/endpoints/${endpointId}`,
            model_id: outputModelId,
            status: 'deployed',
            message: 'Fine-tuned model deployed as inference endpoint',
          },
        });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unknown action '${action}'. Supported: start, pause, cancel, deploy` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
