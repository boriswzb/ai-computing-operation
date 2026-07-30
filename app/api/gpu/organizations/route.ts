/**
 * GPU算力运营系统 — 组织/租户API
 * GET /api/gpu/organizations — 获取组织列表（含用户、配额）
 */
import { NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  // 组织列表
  const orgs = db.exec(`
    SELECT o.*,
           COUNT(DISTINCT u.id) as user_count,
           SUM(CASE WHEN u.status = 'active' THEN 1 ELSE 0 END) as active_users
    FROM organizations o
    LEFT JOIN users u ON u.org_id = o.id
    GROUP BY o.id
    ORDER BY o.created_at DESC
  `);

  // 用户列表（含组织名）
  const users = db.exec(`
    SELECT u.*, o.name as org_name
    FROM users u
    LEFT JOIN organizations o ON u.org_id = o.id
    ORDER BY o.name, u.username
  `);

  // 配额列表
  const quotas = db.exec(`
    SELECT q.*, u.username, o.name as org_name
    FROM quotas q
    LEFT JOIN users u ON q.user_id = u.id
    LEFT JOIN organizations o ON q.org_id = o.id
    ORDER BY q.priority DESC
  `);

  return NextResponse.json({
    success: true,
    data: {
      organizations: orgs[0]?.values || [],
      users: users[0]?.values || [],
      quotas: quotas[0]?.values || [],
    },
  });
}
