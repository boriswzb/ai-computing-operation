/**
 * Model Marketplace - Categories API
 * GET /api/v1/marketplace/categories — 分类列表 (含模型计数)
 * POST /api/v1/marketplace/categories — 创建分类
 *
 * 对标 HuggingFace task categories, Replicate collections
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET(req: NextRequest) {
  const db = await getGpuDb();

  // Get categories with model counts
  const categories = db.exec(`
    SELECT
      mc.id,
      mc.name,
      mc.slug,
      mc.description,
      mc.icon,
      mc.parent_id,
      mc.sort_order,
      mc.created_at,
      COUNT(DISTINCT mcm.model_id) as model_count
    FROM model_categories mc
    LEFT JOIN model_category_mappings mcm ON mc.id = mcm.category_id
    GROUP BY mc.id
    ORDER BY mc.sort_order ASC, mc.name ASC
  `);

  const categoryList = (categories[0]?.values || []).map((c: any) => ({
    id: c[0],
    name: c[1],
    slug: c[2],
    description: c[3],
    icon: c[4],
    parent_id: c[5],
    sort_order: c[6],
    created_at: c[7],
    model_count: c[8],
  }));

  // Build tree structure for hierarchical categories
  const buildTree = (items: any[], parentId: string | null = null): any[] => {
    return items
      .filter((item) => item.parent_id === parentId)
      .map((item) => ({
        ...item,
        children: buildTree(items, item.id),
      }));
  };

  const tree = buildTree(categoryList);

  return NextResponse.json({
    object: 'list',
    data: tree,
    flat: categoryList,
    total: categoryList.length,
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
  const { name, slug, description, icon, parent_id, sort_order } = body;

  if (!name || !slug) {
    return NextResponse.json({ error: 'Missing required fields: name, slug' }, { status: 400 });
  }

  // Check slug uniqueness
  const existing = db.exec(`SELECT id FROM model_categories WHERE slug = ?`, [slug]);
  if (existing[0]?.values?.length) {
    return NextResponse.json({ error: 'Category slug already exists' }, { status: 409 });
  }

  const id = `cat_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO model_categories (id, name, slug, description, icon, parent_id, sort_order, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, name, slug, description || null, icon || '📁', parent_id || null, sort_order || 0, now]
  );

  return NextResponse.json({
    id,
    name,
    slug,
    description: description || null,
    icon: icon || '📁',
    parent_id: parent_id || null,
    sort_order: sort_order || 0,
    model_count: 0,
    created_at: now,
  }, { status: 201 });
}
