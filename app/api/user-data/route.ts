/**
 * 用户数据统一 API 路由
 *
 * 所有用户数据的持久化通过此路由统一读写到 SQLite。
 * 支持的 domain 见 UserDataStore。
 *
 * GET  — 读取数据
 * POST — 写入/更新数据
 * DELETE — 删除数据
 *
 * 使用方式：
 *   GET  /api/user-data?domain=strategies
 *   POST /api/user-data?domain=strategies  body: { items: [...] }
 *   DELETE /api/user-data?domain=strategies&id=xxx
 *
 * 用户身份通过 getServerUserId() 自动获取，无需前端传 userId
 */

import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { UserDataStore, type DataDomain } from '@/lib/quant/store/user-data-store';

// ==================== 域列表校验 ====================

const VALID_DOMAINS: Set<string> = new Set([
  'strategies',
  'watchlists',
  'simulator',
  'factor-weights',
  'factor-ic-history',
  'pipelines',
  'preferences',
  'strategy-bindings',
]);

// ==================== GET ====================

export async function GET(request: NextRequest) {
  try {
    const { userId } = await getServerUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }

    const domain = request.nextUrl.searchParams.get('domain') as DataDomain | null;
    if (!domain || !VALID_DOMAINS.has(domain)) {
      return NextResponse.json({ success: false, error: `无效 domain: ${domain}` }, { status: 400 });
    }

    const id = request.nextUrl.searchParams.get('id');

    switch (domain) {
      case 'strategies': {
        const items = id
          ? [await UserDataStore.strategies.getById(id)].filter(Boolean)
          : await UserDataStore.strategies.getAll(userId);
        return NextResponse.json({ success: true, data: items });
      }

      case 'strategy-bindings': {
        const items = await UserDataStore.strategyBindings.getAll(userId);
        return NextResponse.json({ success: true, data: items });
      }

      case 'watchlists': {
        const items = await UserDataStore.watchlists.getAll(userId);
        return NextResponse.json({ success: true, data: items });
      }

      case 'simulator': {
        const state = await UserDataStore.simulator.getFullState(userId);
        if (!state) {
          return NextResponse.json({ success: true, data: null });
        }
        return NextResponse.json({ success: true, data: state });
      }

      case 'factor-weights': {
        const period = request.nextUrl.searchParams.get('period') as '5d' | '20d' | null;
        if (period) {
          const latest = await UserDataStore.factorWeights.getLatest(userId, period);
          return NextResponse.json({ success: true, data: latest });
        }
        const list = await UserDataStore.factorWeights.list(userId);
        return NextResponse.json({ success: true, data: list });
      }

      case 'factor-ic-history': {
        const factorName = request.nextUrl.searchParams.get('factor');
        if (factorName) {
          const history = await UserDataStore.factorIcHistory.getRecent(userId, factorName);
          return NextResponse.json({ success: true, data: history });
        }
        const all = await UserDataStore.factorIcHistory.getAllForUser(userId);
        return NextResponse.json({ success: true, data: all });
      }

      case 'pipelines': {
        const items = id
          ? [await UserDataStore.pipelines.getById(id)].filter(Boolean)
          : await UserDataStore.pipelines.getAll(userId);
        return NextResponse.json({ success: true, data: items });
      }

      case 'preferences': {
        const prefs = await UserDataStore.preferences.getAll(userId);
        return NextResponse.json({ success: true, data: prefs });
      }

      default:
        return NextResponse.json({ success: false, error: '未支持 domain' }, { status: 400 });
    }
  } catch (e) {
    console.error('[API/user-data] GET error:', e);
    return NextResponse.json({ success: false, error: '服务端错误' }, { status: 500 });
  }
}

// ==================== POST ====================

export async function POST(request: NextRequest) {
  try {
    const { userId } = await getServerUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }

    const domain = request.nextUrl.searchParams.get('domain') as DataDomain | null;
    if (!domain || !VALID_DOMAINS.has(domain)) {
      return NextResponse.json({ success: false, error: `无效 domain: ${domain}` }, { status: 400 });
    }

    // 确保用户存在
    await UserDataStore.ensureUser(userId, 'invite');

    const body = await request.json();

    switch (domain) {
      case 'strategies': {
        // body: { items: [{id, user_id, name, ...}] } — 批量 upsert
        const { items } = body;
        if (Array.isArray(items)) {
          for (const item of items) {
            item.user_id = userId;
            await UserDataStore.strategies.upsert(item);
          }
        }
        return NextResponse.json({ success: true });
      }

      case 'strategy-bindings': {
        const { items } = body;
        if (Array.isArray(items)) {
          for (const item of items) {
            item.user_id = userId;
            await UserDataStore.strategyBindings.upsert(item);
          }
        }
        return NextResponse.json({ success: true });
      }

      case 'watchlists': {
        // body: { items: [{id, user_id, name, codes, ...}] }
        const { items } = body;
        if (Array.isArray(items)) {
          for (const item of items) {
            item.user_id = userId;
            await UserDataStore.watchlists.upsert(item);
          }
        }
        return NextResponse.json({ success: true });
      }

      case 'simulator': {
        // body: { action: 'upsertAccount' | 'upsertPosition' | 'deletePosition' | 'addTrade' | 'addEquityPoint' | 'upsertOrder' | 'deleteAccount', item: {...} }
        const { action, item } = body;
        if (!action) {
          return NextResponse.json({ success: false, error: '缺少 action' }, { status: 400 });
        }
        switch (action) {
          case 'upsertAccount':
            item.user_id = userId;
            await UserDataStore.simulator.upsertAccount(item);
            break;
          case 'upsertPosition':
            await UserDataStore.simulator.upsertPosition(item);
            break;
          case 'deletePosition':
            await UserDataStore.simulator.deletePosition(item.accountId, item.code);
            break;
          case 'addTrade':
            await UserDataStore.simulator.addTrade(item);
            break;
          case 'addEquityPoint':
            await UserDataStore.simulator.addEquityPoint(item);
            break;
          case 'upsertOrder':
            await UserDataStore.simulator.upsertOrder(item);
            break;
          case 'deleteAccount':
            await UserDataStore.simulator.deleteAccount(item.accountId);
            break;
          default:
            return NextResponse.json({ success: false, error: `未知 action: ${action}` }, { status: 400 });
        }
        return NextResponse.json({ success: true });
      }

      case 'factor-weights': {
        const { item } = body;
        if (item) {
          item.user_id = userId;
          await UserDataStore.factorWeights.save(item);
        }
        return NextResponse.json({ success: true });
      }

      case 'factor-ic-history': {
        const { items, action } = body;
        if (action === 'clear') {
          await UserDataStore.factorIcHistory.deleteAll(userId);
        } else if (Array.isArray(items)) {
          for (const item of items) {
            item.user_id = userId;
            await UserDataStore.factorIcHistory.record(item);
          }
        }
        return NextResponse.json({ success: true });
      }

      case 'pipelines': {
        const { item } = body;
        if (item) {
          item.user_id = userId;
          await UserDataStore.pipelines.save(item);
        }
        return NextResponse.json({ success: true });
      }

      case 'preferences': {
        // body: { prefs: { key: value } } 或 { key: 'xxx', value: 'xxx' }
        const { prefs, key, value } = body;
        if (prefs) {
          await UserDataStore.preferences.setBatch(userId, prefs);
        } else if (key) {
          await UserDataStore.preferences.set(userId, key, value);
        }
        return NextResponse.json({ success: true });
      }

      default:
        return NextResponse.json({ success: false, error: '未支持 domain' }, { status: 400 });
    }
  } catch (e) {
    console.error('[API/user-data] POST error:', e);
    return NextResponse.json({ success: false, error: '服务端错误' }, { status: 500 });
  }
}

// ==================== DELETE ====================

export async function DELETE(request: NextRequest) {
  try {
    const { userId } = await getServerUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }

    const domain = request.nextUrl.searchParams.get('domain') as DataDomain | null;
    if (!domain || !VALID_DOMAINS.has(domain)) {
      return NextResponse.json({ success: false, error: `无效 domain: ${domain}` }, { status: 400 });
    }

    const id = request.nextUrl.searchParams.get('id');

    switch (domain) {
      case 'strategies':
        if (id) await UserDataStore.strategies.delete(id);
        break;
      case 'watchlists':
        if (id) await UserDataStore.watchlists.delete(id);
        break;
      case 'pipelines':
        if (id) await UserDataStore.pipelines.delete(id);
        break;
      case 'preferences': {
        const key = request.nextUrl.searchParams.get('key');
        if (key) await UserDataStore.preferences.delete(userId, key);
        break;
      }
      default:
        return NextResponse.json({ success: false, error: 'DELETE 不支持此 domain' }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (e) {
    console.error('[API/user-data] DELETE error:', e);
    return NextResponse.json({ success: false, error: '服务端错误' }, { status: 500 });
  }
}
