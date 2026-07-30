/**
 * GPU算力运营系统 — 用户角色分配API
 * GET /api/gpu/roles/assignments — 获取用户角色分配列表
 * POST /api/gpu/roles/assignments — 分配角色给用户
 * DELETE /api/gpu/roles/assignments — 移除用户角色
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function GET() {
  const db = await getGpuDb();

  const assignments = db.exec(`
    SELECT ura.*, u.username, u.email, r.name as role_name, r.role_type,
           v.name as vdc_name, o.name as org_name
    FROM user_role_assignments ura
    JOIN users u ON ura.user_id = u.id
    JOIN roles r ON ura.role_id = r.id
    LEFT JOIN vdcs v ON ura.vdc_id = v.id
    LEFT JOIN organizations o ON ura.org_id = o.id
    ORDER BY u.username, r.name
  `);

  return NextResponse.json({
    success: true,
    data: assignments[0]?.values || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();

  const { user_id, role_id, vdc_id, org_id } = body;

  if (!user_id || !role_id) {
    return NextResponse.json({ success: false, error: '缺少用户ID或角色ID' }, { status: 400 });
  }

  const id = `ura_${user_id}_${role_id}_${vdc_id || 'global'}_${Date.now()}`;
  const now = Math.floor(Date.now() / 1000);

  db.run(
    `INSERT INTO user_role_assignments (id, user_id, role_id, vdc_id, org_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [id, user_id, role_id, vdc_id || null, org_id || null, now]
  );

  await saveDb();
  return NextResponse.json({ success: true, message: '角色已分配' });
}

export async function DELETE(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ success: false, error: '缺少分配ID' }, { status: 400 });
  }

  db.run(`DELETE FROM user_role_assignments WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: '角色分配已移除' });
}
