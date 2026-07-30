/**
 * 盯盘数据 API — SQLite 多设备同步
 * GET  /api/watchlist — 读取当前用户的盯盘
 * POST /api/watchlist — 保存当前用户的盯盘
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { UserDataStore } from '@/lib/quant/store/user-data-store';
import { engineManager } from '@/lib/quant/simulator/engine-manager';
import { MACDStrategy } from '@/lib/quant/strategies/strategy-engine';
import crypto from 'crypto';

const generateId = () => crypto.randomUUID();

/**
 * 盯盘更新后，自动同步到引擎策略池
 * - 如果引擎已在跑：给尚未注册盯盘代码追加默认 MACD 策略
 * - 如果引擎未跑：不需要写 DB，因为下次 start 会自动从 watchlist 读取
 */
async function syncWatchlistToEngine(userId: string, codes: string[]): Promise<void> {
  try {
    if (!codes || codes.length === 0) return;
    const engine = await engineManager.getForUser(userId);
    if (!(engine as any).isRunning) return;
    const currentCodes = engine.getTradingCodes();
    let added = 0;
    for (const code of codes) {
      if (!currentCodes.includes(code)) {
        engine.addStrategy(code, new MACDStrategy());
        added++;
      }
    }
    if (added > 0) {
      console.log(`[watchlist-sync] ${userId}: +${added} 只股票已加入策略池`);
    }
  } catch (e) {
    console.error('[watchlist-sync] sync failed:', e);
  }
}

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
      // 更新第一个分组（使用已有的 id，避免创建重复记录）
      await UserDataStore.watchlists.upsert({
        id: existing[0].id,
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

    // 自动同步到交易池（tradingCodes）
    const codes: string[] = list.map((item: any) => typeof item === 'string' ? item : item?.code).filter(Boolean);
    if (codes.length > 0) {
      // 异步同步，不阻塞响应
      syncWatchlistToEngine(userId, codes);
    }

    return NextResponse.json({ success: true, count: list.length, synced: codes.length });
  } catch (e) {
    console.error('[API/watchlist] POST error:', e);
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 });
  }
}