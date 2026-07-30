/**
 * 模拟交易 API — 用户隔离版
 *
 * 每个用户通过 engineManager 获取独立的 LiveSimulator 实例。
 * 持仓、现金、策略、自动驾驶状态完全隔离。
 */

import { NextRequest, NextResponse } from 'next/server';
import { engineManager } from '@/lib/quant/simulator/engine-manager';
import { LiveSimulator } from '@/lib/quant/simulator/live-simulator';
import { simulatorPersistence } from '@/lib/quant/store/simulator-persistence';
import { storeFactorContributions, clearUserFactorContributions } from '@/lib/quant/factor/v2/factor-contribution-store';
import { getServerUserId } from '@/lib/server/invite-codes';
import { UserDataStore } from '@/lib/quant/store/user-data-store';
import {
  MACDStrategy, KDJStrategy, MAStrategy,
  BollingerStrategy, RSIStrategy
} from '@/lib/quant/strategies/strategy-engine';
import {
  CompositeStrategy,
  FactorScoreStrategy,
} from '@/lib/quant/strategies/new-strategies';
import {
  StrategyEnsemble,
  EnsembleMode,
  createVotingEnsemble,
  createFilterEnsemble,
  createWeightedEnsemble,
  createDynamicEnsemble,
} from '@/lib/quant/strategies/strategy-ensemble';
import { dataSourceManager } from '@/lib/quant/data/data-source';
import type { Direction } from '@/lib/quant/types';

// ==================== 辅助函数 ====================

/** 获取当前用户的引擎实例（确保隔离）
 * 支持从请求体/查询字符串显式传入 userId（前端通过 body 同步登录态） */
async function getUserEngine(explicitUserId?: string) {
  const { userId, invited } = await getServerUserId(explicitUserId);
  await UserDataStore.ensureUser(userId, invited ? 'invite' : 'guest');
  const engine = await engineManager.getForUser(userId);
  return { userId, invited, engine };
}

/** 从用户盯盘列表读取股票代码（合并所有分组，作为交易池的下钻来源） */
async function getCodesFromWatchlist(userId: string): Promise<string[]> {
  try {
    const watchlists = await UserDataStore.watchlists.getAll(userId);
    const allCodes = new Set<string>();
    for (const wl of watchlists) {
      if (!wl?.codes) continue;
      try {
        const codes = typeof wl.codes === 'string' ? JSON.parse(wl.codes) : wl.codes;
        if (Array.isArray(codes)) {
          for (const c of codes) {
            const code = typeof c === 'string' ? c : c?.code;
            if (code) allCodes.add(code);
          }
        }
      } catch { /* skip bad entry */ }
    }
    return [...allCodes];
  } catch { return []; }
}

/** 从用户现有持仓读取股票代码（保证持仓也能被策略池管理） */
async function getCodesFromPositions(userId: string): Promise<string[]> {
  try {
    const { getQuantDb } = await import('@/lib/quant/db/quant-database');
    const db = await getQuantDb();
    // 先通过 accounts 找 account_id（兼容 positions.user_id 为空的老数据）
    const accRows = db.exec('SELECT id FROM accounts WHERE user_id = ? LIMIT 1', [userId]);
    const accountId = accRows[0]?.values?.[0]?.[0];
    if (!accountId) return [];
    const rows = db.exec('SELECT DISTINCT code FROM positions WHERE account_id = ? AND volume > 0', [accountId]);
    if (!rows[0]?.values) return [];
    return rows[0].values.map((r: any) => r[0]);
  } catch { return []; }
}

// 辅助：异步将该用户的引擎状态写盘（不阻塞响应）
const syncAfter = (userId: string, eng: LiveSimulator, action: string) => {
  simulatorPersistence.syncCurrentToDisk(userId, eng).catch(err => {
    console.error(`[simulator API] sync after ${action} failed:`, err);
  });
};

// ==================== 开机自启动引擎 ====================

let _autoStarted = false;

/**
 * 服务器启动时自动运行所有 auto_pilot=1 的账号引擎
 * 股票池来源：持仓(position) + 盯盘列表(watchlist)
 * 优先顺序：持仓中有仓位的 > 盯盘列表中的
 */
async function autoStartEngines() {
  if (_autoStarted) return;
  _autoStarted = true;

  try {
    const { getQuantDb } = await import('@/lib/quant/db/quant-database');
    const db = await getQuantDb();

    // 1. 查找所有开启自动交易的账号
    const accRows = db.exec(`
      SELECT id, user_id, name FROM accounts
      WHERE auto_pilot = 1 ORDER BY created_at DESC
    `);
    if (!accRows[0]?.values?.length) {
      console.log('[AutoStart] 没有开启自动驾驶的账号');
      return;
    }

    const accounts: { id: string; user_id: string; name: string }[] = [];
    for (const row of accRows[0].values) {
      accounts.push({ id: row[0], user_id: row[1], name: row[2] });
    }
    console.log(`[AutoStart] 发现 ${accounts.length} 个自动交易账号: ${accounts.map(a => a.user_id).join(', ')}`);

    let started = 0;
    for (const acc of accounts) {
      try {
        // 2. 读取该账号的持仓股票代码
        const posRows = db.exec(
          'SELECT DISTINCT code FROM positions WHERE account_id = ? AND volume > 0',
          [acc.id]
        );
        const posCodes: string[] = posRows[0]?.values?.map(r => r[0]) || [];

        // 3. 读取该账号的盯盘列表
        const wlRows = db.exec(
          'SELECT codes FROM watchlists WHERE user_id = ?',
          [acc.user_id]
        );
        const wlCodes: string[] = [];
        if (wlRows[0]?.values?.length) {
          for (const row of wlRows[0].values) {
            try {
              const parsed = typeof row[0] === 'string' ? JSON.parse(row[0]) : row[0];
              if (Array.isArray(parsed)) {
                for (const item of parsed) {
                  const code = typeof item === 'string' ? item : item?.code;
                  if (code) wlCodes.push(code);
                }
              }
            } catch { /* skip */ }
          }
        }

        // 4. 合并股票池（去重）
        const codeSet = new Set([...posCodes, ...wlCodes]);
        const codes = [...codeSet];

        if (codes.length === 0) {
          console.log(`[AutoStart] ${acc.user_id}: 空股票池（持仓+盯盘均为空），跳过启动 — 请在盯盘列表中添加股票后重启`);
          continue;
        }

        // 5. 初始化引擎
        const engine = await engineManager.getForUser(acc.user_id);
        engine.setAccountId(acc.id);
        engine.setPersistUserId(acc.user_id);

        // 6. 为每只股票注册 MACD 策略（默认）
        const { MACDStrategy } = await import('@/lib/quant/strategies/strategy-engine');
        for (const code of codes) {
          engine.addStrategy(code, new MACDStrategy());
        }

        // 7. 启动引擎 + 开启自动驾驶
        await engine.start();
        engine.setAutoPilot(true);

        // 8. 持久化绑定
        const { simulatorPersistence } = await import('@/lib/quant/store/simulator-persistence');
        await simulatorPersistence.updateAccountRuntime(acc.id, codes, 'macd', undefined);
        await simulatorPersistence.syncCurrentToDisk(acc.user_id, engine);

        console.log(`[AutoStart] ${acc.user_id} ✅ 引擎已自动启动 | 股票池: ${codes.join(',')} (${codes.length}支) | 自动驾驶: ON`);
        started++;
      } catch (err: any) {
        console.error(`[AutoStart] ${acc.user_id} 启动失败:`, err.message);
      }
    }

    console.log(`[AutoStart] 完成: ${started}/${accounts.length} 个引擎已自动运行`);
  } catch (err: any) {
    console.error('[AutoStart] 初始化失败:', err.message);
  }
}

// 模块加载时即触发自启动（异步，不阻塞 HTTP 响应）
autoStartEngines().catch(err => console.error('[AutoStart] 初始化异常:', err));

// ==================== GET: 查询状态 ====================

export async function GET(request: NextRequest) {
  try {
    const queryUserId = request.nextUrl.searchParams.get('userId') || undefined;
    const { userId, invited, engine } = await getUserEngine(queryUserId);

    // 刷新持仓价格
    try {
      const updated = await engine.refreshHoldingPrices();
      if (updated > 0) {
        console.log(`[simulator GET] refreshHoldingPrices updated ${updated} positions for ${userId}`);
      }
    } catch (e) {
      console.warn('[simulator GET] refreshHoldingPrices failed:', e);
    }

    const account = engine.getAccount();
    const isRunning = engine.isActive();
    const isAutoPilot = engine.isAutoPilotActive();
    const orders = engine.getOrders().slice(-50).reverse();
    const tradingCodes = engine.getTradingCodes();
    const strategiesCount = engine.getStrategiesCount();
    const signalHistory = engine.getSignalHistory().slice(-20).reverse();
    const portfolioRiskReport = engine.getPortfolioRiskReport();

    return NextResponse.json({
      success: true,
      data: {
        isRunning,
        isAutoPilot,
        account,
        orders,
        userId,
        isInviteUser: invited,
        tradingCodes,
        strategiesCount,
        signalHistory,
        portfolioRiskReport,
      }
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==================== POST: 操作 ====================

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, userId: bodyUserId, ...params } = body;
    const { userId, engine } = await getUserEngine(bodyUserId);

    switch (action) {

      // ── 启动：单策略模式 ──
      case 'start':
      case 'startWithStrategy': {
        let { codes, strategyType, initialCash, strategyParams, factorContributions } = params as {
          codes: string[];
          strategyType: 'macd' | 'kdj' | 'ma' | 'bollinger' | 'rsi' | 'factor';
          initialCash?: number;
          strategyParams?: { factorScores?: Record<string, number> };
          factorContributions?: Record<string, Record<string, number>>;
        };

        const factorScores = strategyParams?.factorScores;

        // 如果 codes 为空，自动从盯盘列表读取
        if (!codes || codes.length === 0) {
          const wlCodes = await getCodesFromWatchlist(userId);
          if (wlCodes.length > 0) {
            codes = wlCodes;
            console.log(`[simulator] 启动时 codes 为空，自动从盯盘读取 ${wlCodes.length} 只股票`);
          }
        }

        if (!codes || codes.length === 0) {
          return NextResponse.json({ success: false, error: '请添加股票或先设置盯盘列表' }, { status: 400 });
        }

        // 持仓股票也纳入策略池（ robot 需要管理已持有的仓位信号 ）
        const posCodes = await getCodesFromPositions(userId);
        for (const c of posCodes) {
          if (!codes.includes(c)) codes.push(c);
        }

        if (codes.length > 10) {
          return NextResponse.json({ success: false, error: '最多10支' }, { status: 400 });
        }

        // 存储因子贡献（N-P0-2）
        if (factorContributions) {
          storeFactorContributions(userId, factorContributions);
        }

        // 查找或创建账户
        const accountId = await simulatorPersistence.findOrCreateAccount(userId, initialCash || 1000000);
        engine.setAccountId(accountId);
        engine.setPersistUserId(userId);

        // 重置引擎到该用户的账户状态
        engine.reset(initialCash || 1000000);

        for (const code of codes) {
          const strategy = createSingleStrategy(strategyType, factorScores);
          engine.addStrategy(code, strategy);
        }

        await engine.start();
        await dataSourceManager.setActiveSource('akshare');

        // 默认开启自动驾驶（盯盘商品 → 自动交易）
        engine.setAutoPilot(true);

        // 保存 runtime 绑定（含 auto_pilot=1，由 syncAfter 持久化）
        if (accountId) {
          await simulatorPersistence.updateAccountRuntime(accountId, codes, strategyType, undefined);
        }
        syncAfter(userId, engine, 'start');

        return NextResponse.json({
          success: true,
          message: `策略已启动（自动驾驶已开启）`,
          data: { isRunning: true, isAutoPilot: true, mode: 'single', strategyType, userId, accountId, codes }
        });
      }

      // ── 启动：组合策略模式 ──
      case 'startEnsemble': {
        let { codes, ensembleType, initialCash } = params as {
          codes: string[];
          ensembleType: 'voting' | 'filter' | 'weighted' | 'dynamic';
          initialCash?: number;
        };

        // 如果 codes 为空，自动从盯盘列表读取
        if (!codes || codes.length === 0) {
          const wlCodes = await getCodesFromWatchlist(userId);
          if (wlCodes.length > 0) {
            codes = wlCodes;
            console.log(`[simulator] 启动时 codes 为空，自动从盯盘读取 ${wlCodes.length} 只股票`);
          }
        }

        if (!codes || codes.length === 0) {
          return NextResponse.json({ success: false, error: '请添加股票或先设置盯盘列表' }, { status: 400 });
        }

        // 持仓股票也纳入策略池
        const posCodes = await getCodesFromPositions(userId);
        for (const c of posCodes) {
          if (!codes.includes(c)) codes.push(c);
        }

        if (codes.length > 10) {
          return NextResponse.json({ success: false, error: '最多10支' }, { status: 400 });
        }

        const accountId = await simulatorPersistence.findOrCreateAccount(userId, initialCash || 1000000);
        engine.setAccountId(accountId);
        engine.setPersistUserId(userId);
        engine.reset(initialCash || 1000000);

        for (const code of codes) {
          const ensemble = createPresetEnsemble(ensembleType);
          engine.addEnsemble(code, ensemble);
        }

        await engine.start();
        await dataSourceManager.setActiveSource('akshare');

        // 默认开启自动驾驶
        engine.setAutoPilot(true);

        if (accountId) {
          await simulatorPersistence.updateAccountRuntime(accountId, codes, undefined, ensembleType);
        }
        syncAfter(userId, engine, 'startEnsemble');

        return NextResponse.json({
          success: true,
          message: `组合策略已启动（自动驾驶已开启）`,
          data: { isRunning: true, isAutoPilot: true, mode: 'ensemble', ensembleType, userId, accountId, codes }
        });
      }

      // ── 自动驾驶开关 ──
      case 'autopilot': {
        const { enabled } = params as { enabled: boolean };
        engine.setAutoPilot(enabled);
        syncAfter(userId, engine, 'autopilot');
        return NextResponse.json({
          success: true,
          message: enabled ? '自动驾驶已开启' : '自动驾驶已关闭，转为手动模式',
          data: { isAutoPilot: enabled }
        });
      }

      // ── 停止 ──
      case 'stop': {
        await engine.stop();
        syncAfter(userId, engine, 'stop');
        return NextResponse.json({ success: true, message: '模拟交易已停止' });
      }

      // ── 重置 ──
      case 'reset': {
        const cash = params.initialCash || 1000000;
        const accountId = await simulatorPersistence.findOrCreateAccount(userId, cash);
        if (accountId) {
          await simulatorPersistence.resetAccountData(accountId, cash);
        }
        // 清除因子贡献缓存
        clearUserFactorContributions(userId);
        engine.reset(cash);
        engine.setAccountId(accountId);
        syncAfter(userId, engine, 'reset');
        return NextResponse.json({ success: true, message: '账户已重置' });
      }

      // ── 手动下单 ──
      case 'order': {
        const { code, direction, volume, type, limitPrice } = params as {
          code: string;
          direction: Direction;
          volume: number;
          type: 'market' | 'limit';
          limitPrice?: number;
        };

        if (!code || !direction || !volume) {
          return NextResponse.json({ success: false, error: '参数不完整' }, { status: 400 });
        }

        const order = await engine.submitOrder(code, direction, type, volume, limitPrice, 'manual');
        if (order.status === 'filled') {
          const accountId = engine.getAccountId();
          if (accountId) {
            const positions = engine.getPositionsForPersist();
            const zeroVolCodes = new Set<string>();
            for (const pos of positions) {
              if (pos.volume === 0) {
                zeroVolCodes.add(pos.code);
              }
            }
            // 删除清仓的持仓
            for (const zc of zeroVolCodes) {
              await simulatorPersistence.removePosition(accountId, zc);
            }
            // 保存当前持仓
            for (const pos of positions) {
              if (pos.volume > 0) {
                await simulatorPersistence.savePosition({
                  accountId,
                  userId: userId,
                  code: pos.code,
                  name: pos.name,
                  volume: pos.volume,
                  avgCost: pos.avgCost,
                  currentPrice: pos.currentPrice,
                  marketValue: pos.marketValue,
                  unrealizedPnL: pos.unrealizedPnL,
                  realizedPnL: pos.realizedPnL || 0,
                  buyDate: pos.buyDate,
                });
              }
            }
            // 更新账户现金
            const acc = engine.getAccount();
            await simulatorPersistence.updateAccountCash(
              accountId, acc.cash, acc.frozen, acc.totalAssets, acc.totalPnL
            );
          }
        }
        syncAfter(userId, engine, 'order');
        return NextResponse.json({ success: true, data: { order } });
      }

      // ── 追加股票（不重置引擎不重置账户）──
      case 'addCodes': {
        const { codes, strategyType, ensembleType, factorScores, factorContributions } = params as {
          codes: string[];
          strategyType?: 'macd' | 'kdj' | 'ma' | 'bollinger' | 'rsi' | 'factor';
          ensembleType?: 'voting' | 'filter' | 'weighted' | 'dynamic';
          factorScores?: Record<string, number>;
          factorContributions?: Record<string, Record<string, number>>;
        };

        if (!codes || codes.length === 0) {
          return NextResponse.json({ success: false, error: '请传入 codes' }, { status: 400 });
        }

        // 存储因子贡献（N-P0-2）
        if (factorContributions) {
          storeFactorContributions(userId, factorContributions);
        }

        const accountId = engine.getAccountId()
          || await simulatorPersistence.findOrCreateAccount(userId, engine.getAccount().cash);
        engine.setAccountId(accountId);

        const existingCodes = new Set(engine.getTradingCodes());
        const addedCodes: string[] = [];
        const skippedCodes: string[] = [];
        for (const code of codes) {
          if (existingCodes.has(code)) {
            skippedCodes.push(code);
            continue;
          }
          if (ensembleType) {
            const ensemble = createPresetEnsemble(ensembleType);
            engine.addEnsemble(code, ensemble);
          } else {
            const strategy = createSingleStrategy(strategyType || 'factor', factorScores);
            engine.addStrategy(code, strategy);
          }
          addedCodes.push(code);
        }

        // 如果引擎还没启动就启动
        if (!engine.isActive()) {
          await engine.start();
          await dataSourceManager.setActiveSource('akshare');
        } else {
          await engine.reloadAllHistory();
        }

        // 持久化 runtime 绑定
        if (accountId) {
          const allCodes = engine.getTradingCodes();
          await simulatorPersistence.updateAccountRuntime(
            accountId, allCodes,
            ensembleType ? undefined : (strategyType || 'factor'),
            ensembleType
          );
        }
        syncAfter(userId, engine, 'addCodes');

        return NextResponse.json({
          success: true,
          message: `已追加 ${addedCodes.length} 只${skippedCodes.length > 0 ? `（跳过 ${skippedCodes.length} 只已在池中）` : ''}`,
          data: { addedCodes, skippedCodes, totalCodes: engine.getTradingCodes().length, isRunning: engine.isActive() }
        });
      }

      // ── 删除股票 ──
      case 'removeCode': {
        const { code } = params as { code: string };
        if (!code) {
          return NextResponse.json({ success: false, error: '请传入 code' }, { status: 400 });
        }
        engine.removeTradingCode(code);
        syncAfter(userId, engine, 'removeCode');
        return NextResponse.json({ success: true, message: `已移除 ${code}` });
      }

      // ── 设置条件单（止损/止盈）──
      case 'setStopOrder': {
        const { code, stopLossPrice, takeProfitPrice } = params as {
          code: string;
          stopLossPrice?: number;
          takeProfitPrice?: number;
        };
        if (!code) {
          return NextResponse.json({ success: false, error: '缺少股票代码' }, { status: 400 });
        }
        // 通过风控引擎设置条件单
        engine.setConditionalOrder(code, stopLossPrice, takeProfitPrice);
        syncAfter(userId, engine, 'setStopOrder');
        return NextResponse.json({
          success: true,
          message: `${code} 条件单已设置`,
          data: { code, stopLossPrice, takeProfitPrice }
        });
      }

      // ── 获取引擎统计 ──
      case 'stats': {
        return NextResponse.json({
          success: true,
          data: engineManager.getStats(),
        });
      }

      default:
        return NextResponse.json({ success: false, error: '未知 action' }, { status: 400 });
    }
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// ==================== 策略工厂 ====================

function createSingleStrategy(type: string, factorScores?: Record<string, number>) {
  const strategies: Record<string, any> = {
    macd: MACDStrategy,
    kdj: KDJStrategy,
    ma: MAStrategy,
    bollinger: BollingerStrategy,
    rsi: RSIStrategy,
    factor: FactorScoreStrategy,
    composite: CompositeStrategy,
  };
  const StrategyClass = strategies[type] || MACDStrategy;
  return factorScores ? new StrategyClass(factorScores) : new StrategyClass();
}

function createPresetEnsemble(type: EnsembleMode): StrategyEnsemble {
  switch (type) {
    case 'voting': return createVotingEnsemble();
    case 'filter': return createFilterEnsemble();
    case 'weighted': return createWeightedEnsemble();
    case 'dynamic': return createDynamicEnsemble();
    default: return createVotingEnsemble();
  }
}
