/**
 * Model Versions API
 * GET /api/v1/models/versions?model_id=xxx — 模型版本列表
 * POST /api/v1/models/versions — 创建新版本
 *
 * 对标 HuggingFace model tags, Replicate model versions
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const modelId = searchParams.get('model_id');

  if (!modelId) {
    return NextResponse.json({ error: 'model_id is required' }, { status: 400 });
  }

  // Verify model exists
  const modelExists = db.exec(`SELECT id, name FROM models WHERE id = ?`, [modelId]);
  if (!modelExists[0]?.values?.length) {
    return NextResponse.json({ error: 'Model not found' }, { status: 404 });
  }

  const modelName = modelExists[0].values[0][1];

  // Get all versions with download counts
  const versionsResult = db.exec(
    `SELECT
       mv.id, mv.version, mv.base_model, mv.architecture, mv.license,
       mv.file_size_gb, mv.download_count, mv.tags, mv.changelog,
       mv.weights_url, mv.is_default, mv.created_at,
       COUNT(md.id) as actual_downloads
     FROM model_versions mv
     LEFT JOIN model_downloads md ON mv.id = md.version_id
     WHERE mv.model_id = ?
     GROUP BY mv.id
     ORDER BY mv.created_at DESC`,
    [modelId]
  );

  const versions = (versionsResult[0]?.values || []).map((v: any) => ({
    id: v[0],
    version: v[1],
    base_model: v[2],
    architecture: v[3],
    license: v[4],
    file_size_gb: v[5],
    download_count: v[6] || v[12] || 0, // use tracked count or actual from downloads
    tags: JSON.parse(v[7] || '[]'),
    changelog: v[8],
    weights_url: v[9],
    is_default: v[10] === 1,
    created_at: v[11],
  }));

  return NextResponse.json({
    object: 'list',
    data: versions,
    model_id: modelId,
    model_name: modelName,
    total: versions.length,
    default_version: versions.find((v: any) => v.is_default)?.version || null,
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const {
    model_id,
    version,
    base_model,
    architecture,
    license,
    file_size_gb,
    tags,
    changelog,
    weights_url,
    is_default,
  } = body;

  if (!model_id || !version) {
    return NextResponse.json({ error: 'Missing required fields: model_id, version' }, { status: 400 });
  }

  // Verify model exists
  const modelExists = db.exec(`SELECT id FROM models WHERE id = ?`, [model_id]);
  if (!modelExists[0]?.values?.length) {
    return NextResponse.json({ error: 'Model not found' }, { status: 404 });
  }

  // Check version uniqueness for this model
  const existingVersion = db.exec(
    `SELECT id FROM model_versions WHERE model_id = ? AND version = ?`,
    [model_id, version]
  );
  if (existingVersion[0]?.values?.length) {
    return NextResponse.json({ error: 'Version already exists for this model' }, { status: 409 });
  }

  const id = `mv_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const now = Math.floor(Date.now() / 1000);
  const isDefault = is_default ? 1 : 0;

  // If setting as default, unset other defaults for this model
  if (isDefault) {
    db.run(`UPDATE model_versions SET is_default = 0 WHERE model_id = ?`, [model_id]);
  }

  db.run(
    `INSERT INTO model_versions (id, model_id, version, base_model, architecture, license, file_size_gb, tags, changelog, weights_url, is_default, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, model_id, version, base_model || null, architecture || null, license || null, file_size_gb || null, JSON.stringify(tags || []), changelog || null, weights_url || null, isDefault, now]
  );

  return NextResponse.json({
    id,
    model_id,
    version,
    base_model: base_model || null,
    architecture: architecture || null,
    license: license || null,
    file_size_gb: file_size_gb || null,
    tags: tags || [],
    changelog: changelog || null,
    weights_url: weights_url || null,
    is_default: isDefault === 1,
    download_count: 0,
    created_at: now,
  }, { status: 201 });
}
