/**
 * GPU算力运营系统 — 角色权限管理API
 * GET /api/gpu/roles — 获取角色列表
 * POST /api/gpu/roles — 创建角色
 * PUT /api/gpu/roles/[id] — 更新角色
 * DELETE /api/gpu/roles/[id] — 删除角色
 * GET /api/gpu/roles/assignments — 获取用户角色分配
 * POST /api/gpu/roles/assignments — 分配角色给用户
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

// 获取角色列表
export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');

  let sql = `SELECT * FROM roles WHERE 1=1`;
  const params: any[] = [];

  if (type) {
    sql += ` AND role_type = ?`;
    params.push(type);
  }

  sql += ` ORDER BY is_system DESC, role_type, name`;

  const roles = db.exec(sql, params);

  // 获取每个角色的用户数量
  const roleCounts = db.exec(`
    SELECT role_id, COUNT(*) as user_count
    FROM user_role_assignments
    GROUP BY role_id
  `);

  const countMap = new Map();
  (roleCounts[0]?.values || []).forEach((r: any[]) => {
    countMap.set(r[0], r[1]);
  });

  return NextResponse.json({
    success: true,
    data: (roles[0]?.values || []).map((role: any[]) => ({
      id: role[0],
      name: role[1],
      description: role[2],
      role_type: role[3],
      permissions: JSON.parse(role[4] || '[]'),
      is_system: role[5],
      user_count: countMap.get(role[0]) || 0,
    })),
  });
}

// 创建角色
export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const { id, name, description, role_type, permissions } = body;

  if (!id || !name) {
    return NextResponse.json({ success: false, error: '缺少必要字段' }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO roles (id, name, description, role_type, permissions, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [id, name, description || null, role_type || 'custom', JSON.stringify(permissions || []), now, now]
  );

  await saveDb();
  return NextResponse.json({ success: true, message: '角色已创建' });
}
