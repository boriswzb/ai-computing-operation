/**
 * Model Marketplace - Single Model API
 * GET /api/v1/marketplace/:id — 模型详情 (含所有版本, 评论, 使用统计)
 * POST /api/v1/marketplace/:id — 操作 (deploy/like/review/download)
 * PUT /api/v1/marketplace/:id — 更新模型信息
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // Get model base info
  const modelResult = db.exec(
    `SELECT id, name, version, provider, model_type, parameter_count, context_length,
            quantization, memory_requirement_gb, description, tags, status, created_at, updated_at
     FROM models WHERE id = ?`,
    [id]
  );

  if (!modelResult[0]?.values?.length) {
    return NextResponse.json({ error: 'Model not found' }, { status: 404 });
  }

  const m = modelResult[0].values[0];

  // Get all versions
  const versionsResult = db.exec(
    `SELECT id, version, base_model, architecture, license, file_size_gb,
            download_count, tags, changelog, weights_url, is_default, created_at
     FROM model_versions
     WHERE model_id = ?
     ORDER BY created_at DESC`,
    [id]
  );
  const versions = (versionsResult[0]?.values || []).map((v: any) => ({
    id: v[0],
    version: v[1],
    base_model: v[2],
    architecture: v[3],
    license: v[4],
    file_size_gb: v[5],
    download_count: v[6],
    tags: JSON.parse(v[7] || '[]'),
    changelog: v[8],
    weights_url: v[9],
    is_default: v[10] === 1,
    created_at: v[11],
  }));

  // Get reviews
  const reviewsResult = db.exec(
    `SELECT r.id, r.user_id, u.username, r.rating, r.title, r.content, r.helpful_count, r.created_at
     FROM model_reviews r
     LEFT JOIN users u ON r.user_id = u.id
     WHERE r.model_id = ?
     ORDER BY r.helpful_count DESC, r.created_at DESC
     LIMIT 50`,
    [id]
  );
  const reviews = (reviewsResult[0]?.values || []).map((r: any) => ({
    id: r[0],
    user_id: r[1],
    username: r[2] || 'anonymous',
    rating: r[3],
    title: r[4],
    content: r[5],
    helpful_count: r[6],
    created_at: r[7],
  }));

  // Get usage stats
  const statsResult = db.exec(
    `SELECT
       COUNT(*) as total_downloads,
       COUNT(DISTINCT user_id) as unique_users,
       SUM(CASE WHEN download_type = 'api' THEN 1 ELSE 0 END) as api_downloads,
       SUM(CASE WHEN download_type = 'weights' THEN 1 ELSE 0 END) as weights_downloads,
       SUM(CASE WHEN download_type = 'container' THEN 1 ELSE 0 END) as container_downloads
     FROM model_downloads
     WHERE model_id = ?`,
    [id]
  );
  const stats = statsResult[0]?.values?.[0] || [0, 0, 0, 0, 0];

  // Get rating distribution
  const ratingDistResult = db.exec(
    `SELECT rating, COUNT(*) as count
     FROM model_reviews
     WHERE model_id = ?
     GROUP BY rating
     ORDER BY rating DESC`,
    [id]
  );
  const ratingDistribution: Record<number, number> = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  (ratingDistResult[0]?.values || []).forEach((r: any) => {
    ratingDistribution[r[0]] = r[1];
  });

  // Get categories
  const categoriesResult = db.exec(
    `SELECT mc.id, mc.name, mc.slug, mc.icon
     FROM model_category_mappings mcm
     JOIN model_categories mc ON mcm.category_id = mc.id
     WHERE mcm.model_id = ?`,
    [id]
  );
  const categories = (categoriesResult[0]?.values || []).map((c: any) => ({
    id: c[0],
    name: c[1],
    slug: c[2],
    icon: c[3],
  }));

  // Get deployment count
  const deployResult = db.exec(
    `SELECT COUNT(*) FROM inference_endpoints WHERE model_id = ? AND status = 'active'`,
    [id]
  );
  const activeDeployments = deployResult[0]?.values?.[0]?.[0] || 0;

  return NextResponse.json({
    id: m[0],
    name: m[1],
    version: m[2],
    provider: m[3],
    model_type: m[4],
    parameter_count: m[5],
    context_length: m[6],
    quantization: m[7],
    memory_requirement_gb: m[8],
    description: m[9],
    tags: JSON.parse(m[10] || '[]'),
    status: m[11],
    created_at: m[12],
    updated_at: m[13],
    versions,
    reviews,
    categories,
    stats: {
      total_downloads: stats[0],
      unique_users: stats[1],
      api_downloads: stats[2],
      weights_downloads: stats[3],
      container_downloads: stats[4],
      active_deployments: activeDeployments,
      avg_rating: reviews.length > 0
        ? Math.round(reviews.reduce((sum: number, r: any) => sum + r.rating, 0) / reviews.length * 100) / 100
        : 0,
      review_count: reviews.length,
      rating_distribution: ratingDistribution,
    },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();
  const { action, user_id, rating, title, content, download_type } = body;

  // Verify model exists
  const modelExists = db.exec(`SELECT id FROM models WHERE id = ?`, [id]);
  if (!modelExists[0]?.values?.length) {
    return NextResponse.json({ error: 'Model not found' }, { status: 404 });
  }

  const now = Math.floor(Date.now() / 1000);

  switch (action) {
    case 'deploy': {
      // Create inference endpoint
      const endpointId = `ep_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const endpointName = body.endpoint_name || `deploy-${id}-${now}`;
      db.run(
        `INSERT INTO inference_endpoints (id, name, model_id, status, replicas, created_at, updated_at)
         VALUES (?, ?, ?, 'active', 1, ?, ?)`,
        [endpointId, endpointName, id, now, now]
      );

      // Track deployment download
      const dlId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      db.run(
        `INSERT INTO model_downloads (id, model_id, user_id, download_type, created_at)
         VALUES (?, ?, ?, 'api', ?)`,
        [dlId, id, user_id || null, now]
      );

      return NextResponse.json({
        message: 'Model deployed successfully',
        endpoint_id: endpointId,
        endpoint_name: endpointName,
        status: 'active',
      });
    }

    case 'review': {
      if (!rating || rating < 1 || rating > 5) {
        return NextResponse.json({ error: 'Rating must be between 1 and 5' }, { status: 400 });
      }
      if (!user_id) {
        return NextResponse.json({ error: 'user_id is required for review' }, { status: 400 });
      }

      // Check if user already reviewed
      const existingReview = db.exec(
        `SELECT id FROM model_reviews WHERE model_id = ? AND user_id = ?`,
        [id, user_id]
      );

      if (existingReview[0]?.values?.length) {
        // Update existing review
        const reviewId = existingReview[0].values[0][0];
        db.run(
          `UPDATE model_reviews SET rating = ?, title = ?, content = ?, created_at = ? WHERE id = ?`,
          [rating, title || null, content || null, now, reviewId]
        );
        return NextResponse.json({ message: 'Review updated', review_id: reviewId });
      }

      // Create new review
      const reviewId = `review_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      db.run(
        `INSERT INTO model_reviews (id, model_id, user_id, rating, title, content, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [reviewId, id, user_id, rating, title || null, content || null, now]
      );

      return NextResponse.json({ message: 'Review submitted', review_id: reviewId }, { status: 201 });
    }

    case 'download': {
      const dlId = `dl_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      const dtype = download_type || 'api';
      db.run(
        `INSERT INTO model_downloads (id, model_id, user_id, download_type, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [dlId, id, user_id || null, dtype, now]
      );

      // Also increment version download count if version specified
      if (body.version_id) {
        db.run(
          `UPDATE model_downloads SET download_count = download_count + 1 WHERE id = ?`,
          [body.version_id]
        );
      }

      return NextResponse.json({ message: 'Download tracked', download_id: dlId });
    }

    case 'helpful': {
      // Mark a review as helpful
      const { review_id } = body;
      if (!review_id) {
        return NextResponse.json({ error: 'review_id is required' }, { status: 400 });
      }
      db.run(
        `UPDATE model_reviews SET helpful_count = helpful_count + 1 WHERE id = ? AND model_id = ?`,
        [review_id, id]
      );
      return NextResponse.json({ message: 'Marked as helpful' });
    }

    default:
      return NextResponse.json({ error: 'Invalid action. Supported: deploy, review, download, helpful' }, { status: 400 });
  }
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // Verify model exists
  const modelExists = db.exec(`SELECT id FROM models WHERE id = ?`, [id]);
  if (!modelExists[0]?.values?.length) {
    return NextResponse.json({ error: 'Model not found' }, { status: 404 });
  }

  const body = await req.json();
  const { name, description, tags, status, quantization, memory_requirement_gb } = body;

  const now = Math.floor(Date.now() / 1000);

  // Build dynamic update
  const updates: string[] = [];
  const values: any[] = [];

  if (name !== undefined) { updates.push('name = ?'); values.push(name); }
  if (description !== undefined) { updates.push('description = ?'); values.push(description); }
  if (tags !== undefined) { updates.push('tags = ?'); values.push(JSON.stringify(tags)); }
  if (status !== undefined) { updates.push('status = ?'); values.push(status); }
  if (quantization !== undefined) { updates.push('quantization = ?'); values.push(quantization); }
  if (memory_requirement_gb !== undefined) { updates.push('memory_requirement_gb = ?'); values.push(memory_requirement_gb); }

  if (updates.length === 0) {
    return NextResponse.json({ error: 'No fields to update' }, { status: 400 });
  }

  updates.push('updated_at = ?');
  values.push(now);
  values.push(id);

  db.run(
    `UPDATE models SET ${updates.join(', ')} WHERE id = ?`,
    values
  );

  return NextResponse.json({ message: 'Model updated', id });
}
