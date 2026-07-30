/**
 * 用户管理 API — 用户数据完全隔离
 *
 * GET    /api/users        — 列出所有用户（管理员）
 * POST   /api/users        — 创建新用户
 * DELETE /api/users?userId=xxx — 删除用户及其全部数据
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId, findInviteUser, DEFAULT_INVITE_USER_API_KEY, DEFAULT_INVITE_USER_BASE_URL } from '@/lib/server/invite-codes';
import { getQuantDb, saveDb } from '@/lib/quant/db/quant-database';
import { engineManager } from '@/lib/quant/simulator/engine-manager';
import { promises as fs } from 'fs';
import path from 'path';

const INVITE_USERS_FILE = path.join(process.cwd(), 'invite-users.yml');

// ==================== 管理员验证 ====================

async function isAdmin(): Promise<boolean> {
  const { userId, invited } = await getServerUserId();
  // 只有受邀用户可以当管理员（当前登录的用户）
  // 简化：当受邀用户查询时，允许访问全部列表
  return invited && !!userId && userId !== 'guest_anonymous';
}

// ==================== 读取/写入 invite-users.yml ====================

async function readInviteUsers(): Promise<any[]> {
  try {
    const content = await fs.readFile(INVITE_USERS_FILE, 'utf-8');
    // 简单 YAML 解析（只读取 invite-users 列表）
    const match = content.match(/invite-users:\n([\s\S]*?)(?=\n\w|\n#|$)/);
    if (!match) return [];
    
    const lines = match[1].split('\n').filter(l => l.trim());
    const users: any[] = [];
    let current: any = null;
    
    for (const line of lines) {
      if (line.match(/^\s*-\s*$/)) continue;
      if (line.match(/^\s*-\s+\w/)) {
        if (current) users.push(current);
        current = {};
        const kv = line.replace(/^\s*-\s+/, '').split(':');
        if (kv.length >= 2) {
          current[kv[0].trim()] = kv[1].trim().replace(/^['"]|['"]$/g, '');
        }
      } else if (current && line.match(/^\s+\w/)) {
        const kv = line.trim().split(':');
        if (kv.length >= 2) {
          current[kv[0].trim()] = kv.slice(1).join(':').trim().replace(/^['"]|['"]$/g, '');
        }
      }
    }
    if (current) users.push(current);
    return users;
  } catch {
    return [];
  }
}

async function writeInviteUsers(users: any[]): Promise<void> {
  let content = "# Invited Users - per-user accounts with API credentials\n";
  content += "invite-users:\n";
  for (const u of users) {
    content += `  - username: ${u.username}\n`;
    content += `    code: ${u.code}\n`;
    if (u.apiKey) content += `    apiKey: ${u.apiKey === DEFAULT_INVITE_USER_API_KEY ? "'***'" : `'${u.apiKey}'`}\n`;
    if (u.baseUrl) content += `    baseUrl: ${u.baseUrl}\n`;
    if (u.note) content += `    note: ${u.note}\n`;
    if (u.initialCash) content += `    initialCash: ${u.initialCash}\n`;
    if (u.createdAt) content += `    createdAt: '${u.createdAt}'\n`;
  }
  await fs.writeFile(INVITE_USERS_FILE, content);
}

// ==================== GET: 列出所有用户 ====================

export async function GET(request: NextRequest) {
  try {
    const { userId } = await getServerUserId();
    if (!await isAdmin()) {
      return NextResponse.json({ success: false, error: '需要管理员权限' }, { status: 403 });
    }

    const db = await getQuantDb();
    
    // 获取所有账户及其数据
    const accountsRes = db.exec(`
      SELECT a.user_id, a.name, a.initial_cash, a.current_cash, a.total_assets, 
             a.total_pnl, a.status, a.auto_pilot, a.updated_at,
             (SELECT COUNT(*) FROM positions p WHERE p.account_id = a.id) as position_count
      FROM accounts a 
      ORDER BY a.user_id
    `);
    
    const users = [];
    if (accountsRes[0]?.values) {
      for (const row of accountsRes[0].values) {
        users.push({
          userId: row[0],
          name: row[1],
          initialCash: row[2],
          currentCash: row[3],
          totalAssets: row[4],
          totalPnL: row[5],
          status: row[6],
          autoPilot: row[7] === 1,
          updatedAt: row[8],
          positionCount: row[9],
        });
      }
    }

    // 添加引擎状态
    const engineStats = engineManager.getActiveEngines();
    for (const u of users) {
      u.engine = engineStats.find(e => e.userId === u.userId) || null;
    }

    return NextResponse.json({ success: true, data: users });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==================== POST: 创建用户 ====================

export async function POST(request: NextRequest) {
  try {
    if (!await isAdmin()) {
      return NextResponse.json({ success: false, error: '需要管理员权限' }, { status: 403 });
    }

    const body = await request.json();
    const { username, code, initialCash = 1000000, apiKey, baseUrl, note } = body;

    if (!username || !code) {
      return NextResponse.json({ success: false, error: 'username 和 code 必填' }, { status: 400 });
    }

    // 检查是否已存在
    const existing = findInviteUser(username);
    if (existing) {
      return NextResponse.json({ success: false, error: '用户已存在' }, { status: 409 });
    }

    // 写入 invite-users.yml
    const users = await readInviteUsers();
    const newUser = {
      username,
      code,
      apiKey: apiKey || DEFAULT_INVITE_USER_API_KEY,
      baseUrl: baseUrl || DEFAULT_INVITE_USER_BASE_URL,
      note: note || `受邀用户 初始资金${(initialCash / 10000).toFixed(0)}万`,
      initialCash: String(initialCash),
      createdAt: new Date().toISOString(),
    };
    users.push(newUser);
    await writeInviteUsers(users);

    // 在数据库中创建用户和账户
    const db = await getQuantDb();
    db.run(
      'INSERT OR IGNORE INTO users (user_id, source) VALUES (?, ?)',
      [username, 'invite']
    );

    const accountId = `srv_${username}`;
    const ts = Math.floor(Date.now() / 1000);
    db.run(
      `INSERT OR IGNORE INTO accounts (id, user_id, name, initial_cash, current_cash, total_assets, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'paused', ?, ?)`,
      [accountId, username, `${username}的模拟账户`, initialCash, initialCash, initialCash, ts, ts]
    );
    await saveDb();

    return NextResponse.json({
      success: true,
      message: `用户 ${username} 已创建，初始资金 ${initialCash}`,
      data: { username, accountId, initialCash }
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==================== DELETE: 删除用户及其全部数据 ====================

export async function DELETE(request: NextRequest) {
  try {
    if (!await isAdmin()) {
      return NextResponse.json({ success: false, error: '需要管理员权限' }, { status: 403 });
    }

    const targetUserId = request.nextUrl.searchParams.get('userId');
    if (!targetUserId) {
      return NextResponse.json({ success: false, error: '缺少 userId 参数' }, { status: 400 });
    }

    if (targetUserId === 'guest_anonymous') {
      return NextResponse.json({ success: false, error: '不能删除默认游客账户' }, { status: 400 });
    }

    // 停止并移除引擎
    engineManager.remove(targetUserId);

    // 从数据库删除所有数据
    const db = await getQuantDb();
    const accountsRes = db.exec('SELECT id FROM accounts WHERE user_id = ?', [targetUserId]);
    
    if (accountsRes[0]?.values) {
      for (const [accId] of accountsRes[0].values) {
        db.run('DELETE FROM positions WHERE account_id = ?', [accId]);
        db.run('DELETE FROM orders WHERE account_id = ?', [accId]);
        db.run('DELETE FROM trade_records WHERE account_id = ?', [accId]);
        db.run('DELETE FROM equity_points WHERE account_id = ?', [accId]);
        db.run('DELETE FROM performance_stats WHERE account_id = ?', [accId]);
        db.run('DELETE FROM accounts WHERE id = ?', [accId]);
      }
    }

    // 删除用户相关的其他数据
    db.run('DELETE FROM watchlists WHERE user_id = ?', [targetUserId]);
    db.run('DELETE FROM strategies WHERE user_id = ?', [targetUserId]);
    db.run('DELETE FROM user_preferences WHERE user_id = ?', [targetUserId]);
    db.run('DELETE FROM users WHERE user_id = ?', [targetUserId]);
    await saveDb();

    // 从 invite-users.yml 删除
    const users = await readInviteUsers();
    const filtered = users.filter((u: any) => u.username !== targetUserId);
    if (filtered.length !== users.length) {
      await writeInviteUsers(filtered);
    }

    return NextResponse.json({
      success: true,
      message: `用户 ${targetUserId} 及其所有数据已删除`
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
