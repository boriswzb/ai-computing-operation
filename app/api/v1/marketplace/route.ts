/**
 * Model Marketplace API
 * GET /api/v1/marketplace — 模型市场列表 (支持搜索, 分类过滤, 排序)
 * POST /api/v1/marketplace — 发布模型到市场 (admin only)
 *
 * 对标 HuggingFace Hub, Replicate Model Store
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);

  const search = searchParams.get('search') || '';
  const category = searchParams.get('category') || '';
  const modelType = searchParams.get('type') || '';
  const sort = searchParams.get('sort') || 'popular'; // popular | newest | rating
  const page = parseInt(searchParams.get('page') || '1');
  const limit = Math.min(parseInt(searchParams.get('limit') || '20'), 100);
  const offset = (page - 1) * limit;

  // Build dynamic query
  let whereConditions = ["m.status = 'active'"];
  const params: any[] = [];

  if (search) {
    whereConditions.push("(m.name LIKE ? OR m.description LIKE ?)");
    params.push(`%${search}%`, `%${search}%`);
  }

  if (modelType) {
    whereConditions.push("m.model_type = ?");
    params.push(modelType);
  }

  if (category) {
    whereConditions.push(`EXISTS (
      SELECT 1 FROM model_category_mappings mcm2
      JOIN model_categories mc2 ON mcm2.category_id = mc2.id
      WHERE mcm2.model_id = m.id AND mc2.slug = ?
    )`);
    params.push(category);
  }

  const whereClause = whereConditions.join(' AND ');

  // Sort order
  let orderBy = '';
  switch (sort) {
    case 'newest':
      orderBy = 'm.created_at DESC';
      break;
    case 'rating':
      orderBy = 'COALESCE(avg_rating, 0) DESC, COALESCE(review_count, 0) DESC';
      break;
    case 'popular':
    default:
      orderBy = 'COALESCE(total_downloads, 0) DESC, m.created_at DESC';
      break;
  }

  // Count total
  const countQuery = `
    SELECT COUNT(DISTINCT m.id) as total
    FROM models m
    WHERE ${whereClause}
  `;
  const countResult = db.exec(countQuery, params);
  const total = countResult[0]?.values?.[0]?.[0] || 0;

  // Main query
  const query = `
    SELECT
      m.id,
      m.name,
      m.version,
      m.provider,
      m.model_type,
      m.parameter_count,
      m.context_length,
      m.quantization,
      m.memory_requirement_gb,
      m.description,
      m.tags,
      m.created_at,
      m.updated_at,
      COALESCE(dl_stats.total_downloads, 0) as total_downloads,
      COALESCE(rv_stats.avg_rating, 0) as avg_rating,
      COALESCE(rv_stats.review_count, 0) as review_count,
      mv_latest.version as latest_version,
      mv_latest.architecture,
      mv_latest.license,
      COALESCE(cat.categories, '[]') as categories
    FROM models m
    LEFT JOIN (
      SELECT model_id, COUNT(*) as total_downloads
      FROM model_downloads
      GROUP BY model_id
    ) dl_stats ON m.id = dl_stats.model_id
    LEFT JOIN (
      SELECT model_id, AVG(rating) as avg_rating, COUNT(*) as review_count
      FROM model_reviews
      GROUP BY model_id
    ) rv_stats ON m.id = rv_stats.model_id
    LEFT JOIN (
      SELECT DISTINCT model_id, version, architecture, license
      FROM model_versions
      WHERE is_default = 1
    ) mv_latest ON m.id = mv_latest.model_id
    LEFT JOIN (
      SELECT mcm.model_id, json_group_array(json_object('id', mc.id, 'name', mc.name, 'slug', mc.slug)) as categories
      FROM model_category_mappings mcm
      JOIN model_categories mc ON mcm.category_id = mc.id
      GROUP BY mcm.model_id
    ) cat ON m.id = cat.model_id
    WHERE ${whereClause}
    ORDER BY ${orderBy}
    LIMIT ? OFFSET ?
  `;

  const results = db.exec(query, [...params, limit, offset]);
  const models = (results[0]?.values || []).map((row: any) => ({
    id: row[0],
    name: row[1],
    version: row[2],
    provider: row[3],
    model_type: row[4],
    parameter_count: row[5],
    context_length: row[6],
    quantization: row[7],
    memory_requirement_gb: row[8],
    description: row[9],
    tags: JSON.parse(row[10] || '[]'),
    created_at: row[11],
    updated_at: row[12],
    stats: {
      total_downloads: row[13],
      avg_rating: Math.round(row[14] * 100) / 100,
      review_count: row[15],
    },
    latest_version: row[16],
    architecture: row[17],
    license: row[18],
    categories: JSON.parse(row[19] || '[]'),
  }));

  return NextResponse.json({
    object: 'list',
    data: models,
    total,
    page,
    limit,
    has_more: offset + models.length < total,
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();

  // TODO: Add proper auth check for admin role
  // const user = await getCurrentUser(req);
  // if (user?.role !== 'admin') {
  //   return NextResponse.json({ error: 'Forbidden: admin only' }, { status: 403 });
  // }

  const body = await req.json();
  const { name, description, model_type, provider, parameter_count, context_length, quantization, memory_requirement_gb, tags, version } = body;

  if (!name || !model_type) {
    return NextResponse.json({ error: 'Missing required fields: name, model_type' }, { status: 400 });
  }

  const id = `model_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO models (id, name, version, provider, model_type, parameter_count, context_length, quantization, memory_requirement_gb, description, status, tags, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?)`,
    [id, name, version || 'v1', provider || 'community', model_type, parameter_count || null, context_length || null, quantization || null, memory_requirement_gb || null, description || null, JSON.stringify(tags || []), now, now]
  );

  return NextResponse.json({
    id,
    name,
    version: version || 'v1',
    provider: provider || 'community',
    model_type,
    status: 'active',
    created_at: now,
  }, { status: 201 });
}
