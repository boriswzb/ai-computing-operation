/**
 * Model Deployments API
 * GET /api/v1/deployments?model_id=xxx&status=active — 部署列表
 * POST /api/v1/deployments — 创建部署
 *
 * 对标 Replicate Deployments, Baseten, Seldon
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

function genId(prefix: string = 'md'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

// GET — 部署列表 (支持 model_id, status 过滤)
export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const modelId = searchParams.get('model_id');
  const status = searchParams.get('status');

  let query = `
    SELECT
      md.id, md.model_id, md.version_id, md.endpoint_id,
      md.deployment_type, md.traffic_percent, md.status,
      md.deployed_by, md.deployed_at, md.rollback_at, md.created_at,
      m.name as model_name, m.provider,
      mv.version as version_tag,
      ie.name as endpoint_name, ie.endpoint_url
    FROM model_deployments md
    LEFT JOIN models m ON md.model_id = m.id
    LEFT JOIN model_versions mv ON md.version_id = mv.id
    LEFT JOIN inference_endpoints ie ON md.endpoint_id = ie.id
    WHERE 1=1
  `;
  const params: any[] = [];

  if (modelId) {
    query += ` AND md.model_id = ?`;
    params.push(modelId);
  }
  if (status) {
    query += ` AND md.status = ?`;
    params.push(status);
  }

  query += ` ORDER BY md.created_at DESC`;

  const result = db.exec(query, params);
  const columns = result[0]?.columns || [];
  const deployments = (result[0]?.values || []).map((row: any) => {
    const obj: any = {};
    columns.forEach((col: string, i: number) => { obj[col] = row[i]; });
    return {
      id: obj.id,
      model_id: obj.model_id,
      model_name: obj.model_name,
      provider: obj.provider,
      version_id: obj.version_id,
      version_tag: obj.version_tag,
      endpoint_id: obj.endpoint_id,
      endpoint_name: obj.endpoint_name,
      endpoint_url: obj.endpoint_url,
      deployment_type: obj.deployment_type,
      traffic_percent: obj.traffic_percent,
      status: obj.status,
      deployed_by: obj.deployed_by,
      deployed_at: obj.deployed_at,
      rollback_at: obj.rollback_at,
      created_at: obj.created_at,
    };
  });

  // 聚合统计
  const statsResult = db.exec(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as active_count,
      SUM(CASE WHEN status = 'inactive' THEN 1 ELSE 0 END) as inactive_count,
      SUM(CASE WHEN status = 'rollback' THEN 1 ELSE 0 END) as rollback_count,
      SUM(CASE WHEN deployment_type = 'production' THEN 1 ELSE 0 END) as production_count,
      SUM(CASE WHEN deployment_type = 'staging' THEN 1 ELSE 0 END) as staging_count,
      SUM(CASE WHEN deployment_type = 'canary' THEN 1 ELSE 0 END) as canary_count
    FROM model_deployments
  `);
  const statsCols = statsResult[0]?.columns || [];
  const statsRow = statsResult[0]?.values?.[0] || [];
  const stats: any = {};
  statsCols.forEach((col: string, i: number) => { stats[col] = statsRow[i]; });

  return NextResponse.json({
    object: 'list',
    data: deployments,
    stats: {
      total: stats.total || 0,
      by_status: {
        active: stats.active_count || 0,
        inactive: stats.inactive_count || 0,
        rollback: stats.rollback_count || 0,
      },
      by_type: {
        production: stats.production_count || 0,
        staging: stats.staging_count || 0,
        canary: stats.canary_count || 0,
      },
    },
  });
}

// POST — 创建部署
export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  try {
    const body = await req.json();
    const {
      model_id,
      version_id,
      endpoint_id,
      deployment_type = 'production',
      traffic_percent = 100,
      deployed_by,
    } = body;

    if (!model_id) {
      return NextResponse.json(
        { success: false, error: 'model_id is required' },
        { status: 400 }
      );
    }

    // 验证 deployment_type
    if (!['production', 'staging', 'canary'].includes(deployment_type)) {
      return NextResponse.json(
        { success: false, error: 'deployment_type must be production, staging, or canary' },
        { status: 400 }
      );
    }

    // 验证 traffic_percent
    if (traffic_percent < 0 || traffic_percent > 100) {
      return NextResponse.json(
        { success: false, error: 'traffic_percent must be between 0 and 100' },
        { status: 400 }
      );
    }

    // 验证 model 存在
    const modelExists = db.exec(`SELECT id, name FROM models WHERE id = ?`, [model_id]);
    if (!modelExists[0]?.values?.length) {
      return NextResponse.json({ success: false, error: 'Model not found' }, { status: 404 });
    }

    // 验证 version 存在 (如果提供)
    if (version_id) {
      const versionExists = db.exec(`SELECT id FROM model_versions WHERE id = ? AND model_id = ?`, [version_id, model_id]);
      if (!versionExists[0]?.values?.length) {
        return NextResponse.json({ success: false, error: 'Version not found for this model' }, { status: 404 });
      }
    }

    // 验证 endpoint 存在 (如果提供)
    if (endpoint_id) {
      const endpointExists = db.exec(`SELECT id FROM inference_endpoints WHERE id = ?`, [endpoint_id]);
      if (!endpointExists[0]?.values?.length) {
        return NextResponse.json({ success: false, error: 'Endpoint not found' }, { status: 404 });
      }
    }

    // 如果是 production 部署，将同模型的 production 部署降级为 inactive
    if (deployment_type === 'production') {
      db.run(
        `UPDATE model_deployments SET status = 'inactive' WHERE model_id = ? AND deployment_type = 'production' AND status = 'active'`,
        [model_id]
      );
    }

    const id = genId('md');
    const now = Math.floor(Date.now() / 1000);

    db.run(
      `INSERT INTO model_deployments (id, model_id, version_id, endpoint_id, deployment_type, traffic_percent, status, deployed_by, deployed_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
      [id, model_id, version_id || null, endpoint_id || null, deployment_type, traffic_percent, deployed_by || null, now, now]
    );

    // 记录部署历史
    const historyId = genId('dh');
    db.run(
      `INSERT INTO deployment_history (id, model_id, version_id, action, previous_state, new_state, performed_by, created_at)
       VALUES (?, ?, ?, 'deploy', ?, ?, ?, ?)`,
      [historyId, model_id, version_id || null, JSON.stringify({}), JSON.stringify({ deployment_type, traffic_percent, status: 'active' }), deployed_by || null, now]
    );

    return NextResponse.json({
      success: true,
      data: {
        id,
        model_id,
        version_id: version_id || null,
        endpoint_id: endpoint_id || null,
        deployment_type,
        traffic_percent,
        status: 'active',
        deployed_by: deployed_by || null,
        deployed_at: now,
        created_at: now,
        message: `Deployment created successfully as ${deployment_type}`,
      },
    }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message || 'Invalid request body' }, { status: 400 });
  }
}
