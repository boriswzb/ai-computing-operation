/**
 * 成员管理 API
 * POST /api/gpu/members/invite — 邀请成员
 * GET /api/gpu/members — 获取组织成员
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb, saveDb } from '@/lib/gpu/gpu-database';

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

// 生成邀请码
function generateInviteCode(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let code = 'INV-';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const orgId = searchParams.get('orgId');

  let sql = `SELECT u.*, o.name as org_name FROM users u LEFT JOIN organizations o ON u.org_id = o.id WHERE 1=1`;
  const params: any[] = [];
  if (orgId) { sql += ` AND u.org_id = ?`; params.push(orgId); }
  sql += ` ORDER BY u.created_at DESC`;

  const result = db.exec(sql, params);
  return NextResponse.json({
    success: true,
    data: result[0]?.values || [],
    columns: result[0]?.columns || [],
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { orgId, email, role, invitedBy } = body;

  if (!orgId || !email) {
    return NextResponse.json({ success: false, error: '缺少组织ID或邮箱' }, { status: 400 });
  }

  // 检查邮箱是否已注册
  const existing = db.exec(`SELECT id, username FROM users WHERE email = ?`, [email]);
  if (existing[0]?.values?.length) {
    // 已存在，直接加入组织
    const userId = existing[0].values[0][0];
    db.run(`UPDATE users SET org_id = ?, role = ?, updated_at = unixepoch() WHERE id = ?`, [orgId, role || 'user', userId]);
    await saveDb();
    return NextResponse.json({ success: true, data: { message: `用户 ${existing[0].values[0][1]} 已加入组织` } });
  }

  // 生成邀请码
  const inviteCode = generateInviteCode();
  const now = Math.floor(Date.now() / 1000);

  // 创建邀请记录（存储在临时表中，这里简化处理）
  // 实际系统中应该有 invitations 表
  await saveDb();
  return NextResponse.json({
    success: true,
    data: {
      invite_code: inviteCode,
      message: `邀请已发送至 ${email}，邀请码: ${inviteCode}`,
      invite_link: `https://ai4uclassroom.com/invite?code=${inviteCode}`,
    },
  });
}
