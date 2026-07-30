/**
 * GPU算力运营系统 — 单角色管理API
 * PUT /api/gpu/roles/[id] — 更新角色
 * DELETE /api/gpu/roles/[id] — 删除角色
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;
  const body = await req.json();

  const allowedFields = ['name', 'description', 'permissions'];
  const updates: string[] = [];
  const values: any[] = [];

  for (const [key, value] of Object.entries(body)) {
    if (allowedFields.includes(key)) {
      updates.push(`${key} = ?`);
      values.push(key === 'permissions' ? JSON.stringify(value) : value);
    }
  }

  if (updates.length === 0) {
    return NextResponse.json({ success: false, error: '无有效更新字段' }, { status: 400 });
  }

  updates.push('updated_at = unixepoch()');
  values.push(id);

  db.run(`UPDATE roles SET ${updates.join(', ')} WHERE id = ?`, values);
  await saveDb();
  return NextResponse.json({ success: true, message: '角色已更新' });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const db = await getGpuDb();
  const { id } = await params;

  // 检查是否是系统角色
  const roleCheck = db.exec(`SELECT is_system FROM roles WHERE id = ?`, [id]);
  if (roleCheck[0]?.values[0]?.[0] === 1) {
    return NextResponse.json({ success: false, error: '系统角色不能删除' }, { status: 400 });
  }

  // 检查是否有用户分配
  const userCheck = db.exec(`SELECT COUNT(*) FROM user_role_assignments WHERE role_id = ?`, [id]);
  if (userCheck[0]?.values[0]?.[0] > 0) {
    return NextResponse.json({ success: false, error: '角色已分配给用户，无法删除' }, { status: 400 });
  }

  db.run(`DELETE FROM roles WHERE id = ?`, [id]);
  await saveDb();
  return NextResponse.json({ success: true, message: '角色已删除' });
}
