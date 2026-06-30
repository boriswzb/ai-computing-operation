/**
 * 盯盘数据 API — SQLite 多设备同步
 * GET  /api/watchlist — 读取当前用户的盯盘
 * POST /api/watchlist — 保存当前用户的盯盘
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { UserDataStore } from '@/lib/quant/store/user-data-store';
import crypto from 'crypto';

const generateId = () => crypto.randomUUID();

export async function GET(request: NextRequest) {
  try {
    // 优先从 query 参数获取 userId（跨设备同步，无需 HTTPS cookie）
    const queryUserId = request.nextUrl.searchParams.get('userId') || undefined;
    const { userId, invited } = await getServerUserId(queryUserId);
    if (!userId || userId === 'guest_anonymous') {
      return NextResponse.json({ success: true, data: [], userId: 'guest_anonymous' });
    }

    // 确保用户存在
    await UserDataStore.ensureUser(userId, invited ? 'invite' : 'guest');

    // 从 SQLite 读取盯盘
    const watchlists = await UserDataStore.watchlists.getAll(userId);

    // 取第一个分组的数据
    const first = watchlists[0];
    const codes = first?.codes ? (typeof first.codes === 'string' ? JSON.parse(first.codes) : first.codes) : [];

    return NextResponse.json({ success: true, data: codes, userId });
  } catch (e) {
    console.error('[API/watchlist] GET error:', e);
    return NextResponse.json({ success: false, error: '读取失败' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    // 优先从 body 获取 userId（跨设备同步）
    const explicitUserId = body.userId || undefined;
    const { userId } = await getServerUserId(explicitUserId);
    if (!userId || userId === 'guest_anonymous') {
      return NextResponse.json({ success: false, error: '未登录，请提供 userId' }, { status: 401 });
    }

    await UserDataStore.ensureUser(userId, 'invite');
    const list = body.list || [];

    if (!Array.isArray(list)) {
      return NextResponse.json({ success: false, error: '格式错误' }, { status: 400 });
    }

    const now = Math.floor(Date.now() / 1000);

    // 查找已有分组或创建新的
    const existing = await UserDataStore.watchlists.getAll(userId);
    if (existing.length > 0) {
      // 更新第一个分组
      await UserDataStore.watchlists.upsert({
        id: `wl_${userId}`,
        user_id: userId,
        name: '我的盯盘',
        codes: JSON.stringify(list),
        sort_order: 0,
        updated_at: now,
        created_at: existing[0].created_at || now,
      });
    } else {
      // 创建新分组
      await UserDataStore.watchlists.upsert({
        id: `wl_${userId}`,
        user_id: userId,
        name: '我的盯盘',
        codes: JSON.stringify(list),
        sort_order: 0,
        created_at: now,
        updated_at: now,
      });
    }

    return NextResponse.json({ success: true, count: list.length });
  } catch (e) {
    console.error('[API/watchlist] POST error:', e);
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 });
  }
}