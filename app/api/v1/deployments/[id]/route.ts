/**
 * Single Model Deployment API
 * GET /api/v1/deployments/[id] — 部署详情
 * POST /api/v1/deployments/[id] — 操作 (rollback/scale/update_traffic)
 * PUT /api/v1/deployments/[id] — 更新部署配置
 *
 * 对标 Replicate rollback, Baseten traffic split, Seldon canary
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'md'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// GET — 部署详情
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  const result = db.exec(
    `SELECT
       md.*,
       m.name as model_name, m.provider, m.model_type,
       mv.version as version_tag, mv.changelog,
       ie.name as endpoint_name, ie.endpoint_url, ie.avg_latency_ms, ie.tokens_per_second
     FROM model_deployments md
     LEFT JOIN models m ON md.model_id = m.id
     LEFT JOIN model_versions mv ON md.version_id = mv.id
     LEFT JOIN inference_endpoints ie ON md.endpoint_id = ie.id
     WHERE md.id = ?`,
    [id]
  );

  if (!result[0] || !result[0].values || result[0].values.length === 0) {
    return NextResponse.json({ success: false, error: `Deployment '${id}' not found` }, { status: 404 });
  }

  const columns = result[0].columns;
  const row = result[0].values[0];
  const deployment: any = {};
  columns.forEach((col: string, i: number) => { deployment[col] = row[i]; });

  // 获取部署历史
  const historyResult = db.exec(
    `SELECT * FROM deployment_history WHERE model_id = ? ORDER BY created_at DESC LIMIT 20`,
    [deployment.model_id]
  );
  const historyCols = historyResult[0]?.columns || [];
  const history = (historyResult[0]?.values || []).map((hRow: any) => {
    const h: any = {};
    historyCols.forEach((col: string, i: number) => { h[col] = hRow[i]; });
    try { h.previous_state = JSON.parse(h.previous_state); } catch { /* keep raw */ }
    try { h.new_state = JSON.parse(h.new_state); } catch { /* keep raw */ }
    return h;
  });

  // 获取同模型的其他部署
  const siblingResult = db.exec(
    `SELECT id, deployment_type, traffic_percent, status, created_at
     FROM model_deployments
     WHERE model_id = ? AND id != ?
     ORDER BY created_at DESC`,
    [deployment.model_id, id]
  );
  const siblingCols = siblingResult[0]?.columns || [];
  const siblings = (siblingResult[0]?.values || []).map((sRow: any) => {
    const s: any = {};
    siblingCols.forEach((col: string, i: number) => { s[col] = sRow[i]; });
    return s;
  });

  return NextResponse.json({
    success: true,
    data: {
      ...deployment,
      history,
      siblings,
    },
  });
}

// POST — 操作部署 (rollback/scale/update_traffic)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  try {
    const body = await req.json();
    const { action } = body;

    if (!action) {
      return NextResponse.json(
        { success: false, error: 'action is required (rollback/scale/update_traffic)' },
        { status: 400 }
      );
    }

    // 查询部署
    const result = db.exec(`SELECT * FROM model_deployments WHERE id = ?`, [id]);
    if (!result[0] || !result[0].values || result[0].values.length === 0) {
      return NextResponse.json({ success: false, error: `Deployment '${id}' not found` }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const deployment: any = {};
    columns.forEach((col: string, i: number) => { deployment[col] = row[i]; });

    const now = Math.floor(Date.now() / 1000);
    const historyId = genId('dh');
    const previousState = JSON.stringify({
      status: deployment.status,
      traffic_percent: deployment.traffic_percent,
      deployment_type: deployment.deployment_type,
    });

    switch (action) {
      case 'rollback': {
        if (deployment.status === 'rollback') {
          return NextResponse.json(
            { success: false, error: 'Deployment is already rolled back' },
            { status: 400 }
          );
        }

        // 执行回滚
        db.run(
          `UPDATE model_deployments SET status = 'rollback', rollback_at = ? WHERE id = ?`,
          [now, id]
        );

        // 如果有同模型的其他 active 部署，提升为 production
        if (deployment.deployment_type === 'production') {
          db.run(
            `UPDATE model_deployments SET deployment_type = 'production'
             WHERE model_id = ? AND status = 'active' AND id != ?
             ORDER BY created_at DESC LIMIT 1`,
            [deployment.model_id, id]
          );
        }

        // 记录历史
        db.run(
          `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
           VALUES (?, ?, ?, 'rollback', ?, ?, ?, ?)`,
          [historyId, deployment.model_id, deployment.version_id, previousState,
           JSON.stringify({ status: 'rollback', rollback_at: now }),
           body.performed_by || deployment.deployed_by, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'rollback',
            rollback_at: now,
            message: 'Deployment rolled back successfully',
          },
        });
      }

      case 'scale': {
        const { traffic_percent } = body;

        if (traffic_percent === undefined || traffic_percent < 0 || traffic_percent > 100) {
          return NextResponse.json(
            { success: false, error: 'traffic_percent must be between 0 and 100' },
            { status: 400 }
          );
        }

        db.run(
          `UPDATE model_deployments SET traffic_percent = ? WHERE id = ?`,
          [traffic_percent, id]
        );

        // 记录历史
        db.run(
          `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
           VALUES (?, ?, ?, 'scale', ?, ?, ?, ?)`,
          [historyId, deployment.model_id, deployment.version_id, previousState,
           JSON.stringify({ traffic_percent }),
           body.performed_by || deployment.deployed_by, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            traffic_percent,
            message: `Traffic scaled to ${traffic_percent}%`,
          },
        });
      }

      case 'update_traffic': {
        const { traffic_percent } = body;

        if (traffic_percent === undefined || traffic_percent < 0 || traffic_percent > 100) {
          return NextResponse.json(
            { success: false, error: 'traffic_percent must be between 0 and 100' },
            { status: 400 }
          );
        }

        db.run(
          `UPDATE model_deployments SET traffic_percent = ? WHERE id = ?`,
          [traffic_percent, id]
        );

        // 记录历史
        db.run(
          `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
           VALUES (?, ?, ?, 'update', ?, ?, ?, ?)`,
          [historyId, deployment.model_id, deployment.version_id, previousState,
           JSON.stringify({ traffic_percent }),
           body.performed_by || deployment.deployed_by, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            traffic_percent,
            message: `Traffic updated to ${traffic_percent}%`,
          },
        });
      }

      case 'activate': {
        if (deployment.status === 'active') {
          return NextResponse.json(
            { success: false, error: 'Deployment is already active' },
            { status: 400 }
          );
        }

        db.run(
          `UPDATE model_deployments SET status = 'active', rollback_at = NULL WHERE id = ?`,
          [id]
        );

        db.run(
          `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
           VALUES (?, ?, ?, 'deploy', ?, ?, ?, ?)`,
          [historyId, deployment.model_id, deployment.version_id, previousState,
           JSON.stringify({ status: 'active' }),
           body.performed_by || deployment.deployed_by, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'active',
            message: 'Deployment activated',
          },
        });
      }

      case 'deactivate': {
        if (deployment.status === 'inactive') {
          return NextResponse.json(
            { success: false, error: 'Deployment is already inactive' },
            { status: 400 }
          );
        }

        db.run(
          `UPDATE model_deployments SET status = 'inactive' WHERE id = ?`,
          [id]
        );

        db.run(
          `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
           VALUES (?, ?, ?, 'update', ?, ?, ?, ?)`,
          [historyId, deployment.model_id, deployment.version_id, previousState,
           JSON.stringify({ status: 'inactive' }),
           body.performed_by || deployment.deployed_by, now]
        );

        return NextResponse.json({
          success: true,
          data: {
            id,
            status: 'inactive',
            message: 'Deployment deactivated',
          },
        });
      }

      default:
        return NextResponse.json(
          { success: false, error: `Unknown action '${action}'. Supported: rollback, scale, update_traffic, activate, deactivate` },
          { status: 400 }
        );
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}

// PUT — 更新部署配置
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  try {
    const body = await req.json();

    // 查询部署
    const result = db.exec(`SELECT * FROM model_deployments WHERE id = ?`, [id]);
    if (!result[0] || !result[0].values || result[0].values.length === 0) {
      return NextResponse.json({ success: false, error: `Deployment '${id}' not found` }, { status: 404 });
    }

    const columns = result[0].columns;
    const row = result[0].values[0];
    const deployment: any = {};
    columns.forEach((col: string, i: number) => { deployment[col] = row[i]; });

    const allowedFields = ['version_id', 'endpoint_id', 'deployment_type', 'traffic_percent', 'status'];
    const updates: string[] = [];
    const values: any[] = [];

    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(body[field]);
      }
    }

    if (updates.length === 0) {
      return NextResponse.json({ success: false, error: 'No valid fields to update' }, { status: 400 });
    }

    values.push(id);
    db.run(
      `UPDATE model_deployments SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    // 记录历史
    const now = Math.floor(Date.now() / 1000);
    const historyId = genId('dh');
    const changedFields: any = {};
    for (const field of allowedFields) {
      if (body[field] !== undefined) {
        changedFields[field] = body[field];
      }
    }

    db.run(
      `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
       VALUES (?, ?, ?, 'update', ?, ?, ?, ?)`,
      [historyId, deployment.model_id, deployment.version_id,
       JSON.stringify({ status: deployment.status, traffic_percent: deployment.traffic_percent }),
       JSON.stringify(changedFields),
       body.performed_by || deployment.deployed_by, now]
    );

    return NextResponse.json({
      success: true,
      data: {
        id,
        ...changedFields,
        message: 'Deployment configuration updated',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
