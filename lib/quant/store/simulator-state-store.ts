/**
 * 服务器侧模拟交易状态持久化
 * 通过 SQLite（UserDataStore）读写
 */

// ==================== 类型定义 ====================

export interface PersistedPosition {
  code: string; name?: string; volume: number; avgCost: number;
  currentPrice: number; marketValue: number;
  unrealizedPnL: number; realizedPnL: number; buyDate?: string;
}

export interface PersistedOrder {
  id: string; code: string; direction: 'long' | 'short';
  type: 'market' | 'limit'; price: number; volume: number;
  filledVolume: number; status: 'pending' | 'filled' | 'partial' | 'cancelled' | 'rejected';
  timestamp: number;
  source?: string;
}

export interface PersistedTrade {
  id: string; timestamp: number; code: string; name?: string;
  direction: 'long' | 'short'; price: number; volume: number;
  pnl: number; strategyId?: string;
}

export interface PersistedBuyRecord {
  code: string; date: string; volume: number;
}

export interface SimulatorRuntimeConfig {
  tradingCodes: string[]; strategyType?: string; ensembleType?: string;
  autoPilot: boolean; watchlist: { code: string; name: string }[];
}

export interface SimulatorState {
  userId: string; updatedAt: number;
  account: { cash: number; frozen: number; totalAssets: number; totalPnL: number; initialCash: number };
  positions: PersistedPosition[]; orders: PersistedOrder[];
  trades: PersistedTrade[]; buyRecords: PersistedBuyRecord[];
  runtime: SimulatorRuntimeConfig;
}

// ==================== Store ====================

class SimulatorStateStore {
  private writeQueue = new Map<string, Promise<void>>();

  async load(userId: string): Promise<SimulatorState | null> {
    if (!userId) return null;
    try {
      const { UserDataStore } = await import('./user-data-store');
      const full = await UserDataStore.simulator.getFullState(userId);
      if (!full || !full.accounts || full.accounts.length === 0) return null;

      const account = full.accounts[0];
      const tradingCodes: string[] = account.trading_codes
        ? (typeof account.trading_codes === 'string' ? JSON.parse(account.trading_codes) : account.trading_codes)
        : [];

      const state: SimulatorState = {
        userId,
        updatedAt: Date.now(),
        account: {
          cash: account.current_cash ?? 0,
          frozen: account.frozen ?? 0,
          totalAssets: account.total_assets ?? 0,
          totalPnL: account.total_pnl ?? 0,
          initialCash: account.initial_cash ?? 1000000,
        },
        positions: (full.positions || []).map(p => ({
          code: p.code, name: p.name || undefined,
          volume: p.volume, avgCost: p.avg_cost,
          currentPrice: p.current_price, marketValue: p.market_value,
          unrealizedPnL: p.unrealized_pnl, realizedPnL: p.realized_pnl,
          buyDate: p.buy_date || undefined,
        })),
        orders: (full.orders || []).map(o => ({
          id: o.id, code: o.code, direction: o.direction, type: o.type,
          price: o.price, volume: o.volume, filledVolume: o.filled_volume,
          status: o.status, timestamp: o.timestamp,
        })),
        trades: (full.trades || []).map(t => ({
          id: t.id, timestamp: t.timestamp, code: t.code,
          name: t.name || undefined, direction: t.direction,
          price: t.price, volume: t.volume, pnl: t.pnl,
          strategyId: t.strategy_id || undefined,
        })),
        buyRecords: [],
        runtime: {
          tradingCodes,
          strategyType: account.strategy_type || undefined,
          ensembleType: account.ensemble_type || undefined,
          autoPilot: account.auto_pilot === 1,
          watchlist: [],
        },
      };
      return state;
    } catch (err) {
      console.error(`[simulator-state] load failed for ${userId}:`, err);
      return null;
    }
  }

  /**
   * 保存到 SQLite
   * ⚠️ 空状态保护：如果引擎传空状态（0 持仓、cash 接近初始值）但数据库有持仓，跳过写入
   */
  async save(state: SimulatorState): Promise<void> {
    const userId = state.userId;
    if (!userId) return;

    // 空状态保护：引擎空状态 + 数据库有数据 → 跳过
    // 例外：手动清仓（有手动卖单）后应保存，不跳过
    const hasManualClear = state.orders.some(o =>
      o.direction === 'short' && o.status === 'filled' && (o as any).source === 'manual'
    );
    if (state.positions.length === 0 && state.account.cash >= 900000 && !hasManualClear) {
      const existing = await this._quickLoadCheck(userId);
      if (existing && existing.positions.length > 0) {
        console.log(`[simulator-state] 空状态保护：跳过保存 ${userId}（引擎空，库有 ${existing.positions.length} 条持仓）`);
        return;
      }
    }

    const prev = this.writeQueue.get(userId) || Promise.resolve();
    const next = prev.then(async () => {
      try {
        const { UserDataStore } = await import('./user-data-store');
        const now = Math.floor(Date.now() / 1000);
        const accountId = `srv_${userId}`;

        await UserDataStore.simulator.upsertAccount({
          id: accountId, user_id: userId, name: '模拟账户',
          initial_cash: state.account.totalAssets - state.account.totalPnL,
          current_cash: state.account.cash, frozen: state.account.frozen,
          total_assets: state.account.totalAssets, total_pnl: state.account.totalPnL,
          status: 'running', auto_pilot: state.runtime.autoPilot ? 1 : 0,
          max_position_pct: 0.2, stop_loss_pct: 0.07, take_profit_pct: 0.15,
          trading_codes: JSON.stringify(state.runtime.tradingCodes),
          strategy_type: state.runtime.strategyType || null,
          ensemble_type: state.runtime.ensembleType || null,
          created_at: now, updated_at: now,
        });

        const existing = await UserDataStore.simulator.getFullState(userId);
        if (existing?.positions) {
          for (const p of existing.positions) {
            await UserDataStore.simulator.deletePosition(p.account_id, p.code);
          }
        }

        for (const pos of state.positions) {
          await UserDataStore.simulator.upsertPosition({
            id: `pos_${pos.code}_${userId}_${now}`,
            account_id: accountId, code: pos.code, name: pos.name || null,
            volume: pos.volume, avg_cost: pos.avgCost,
            current_price: pos.currentPrice, market_value: pos.marketValue,
            unrealized_pnl: pos.unrealizedPnL, realized_pnl: pos.realizedPnL,
            frozen_volume: 0, buy_date: pos.buyDate || null,
            updated_at: now,
          });
        }

        for (const o of state.orders.slice(0, 100)) {
          await UserDataStore.simulator.upsertOrder({
            id: o.id, account_id: accountId, code: o.code,
            direction: o.direction, type: o.type,
            price: o.price, volume: o.volume,
            filled_volume: o.filledVolume, status: o.status,
            timestamp: o.timestamp, updated_at: now,
          });
        }

        for (const t of state.trades.slice(0, 200)) {
          await UserDataStore.simulator.addTrade({
            id: t.id, account_id: accountId,
            timestamp: t.timestamp, code: t.code, name: t.name || null,
            direction: t.direction, price: t.price,
            volume: t.volume, commission: 0, pnl: t.pnl ?? 0,
            strategy_id: t.strategyId || null,
          });
        }
      } catch (err) {
        console.error(`[simulator-state] save failed for ${userId}:`, err);
      }
    }).catch(() => {});

    this.writeQueue.set(userId, next);
    return next;
  }

  /** 轻量查询：只读持仓数和资金，不构建完整 state（用于空状态保护） */
  private async _quickLoadCheck(userId: string): Promise<{ positions: PersistedPosition[] } | null> {
    try {
      const { UserDataStore } = await import('./user-data-store');
      const full = await UserDataStore.simulator.getFullState(userId);
      if (full && full.positions) {
        return { positions: full.positions.map((p: any) => ({
          code: p.code, volume: p.volume, avgCost: p.avg_cost,
          currentPrice: p.current_price, marketValue: p.market_value,
          unrealizedPnL: p.unrealized_pnl, realizedPnL: p.realized_pnl,
        })) };
      }
    } catch { /* ignore */ }
    return null;
  }

  async remove(userId: string): Promise<void> {
    if (!userId) return;
    try {
      const { UserDataStore } = await import('./user-data-store');
      const full = await UserDataStore.simulator.getFullState(userId);
      if (full?.accounts) {
        for (const a of full.accounts) {
          await UserDataStore.simulator.deleteAccount(a.id);
        }
      }
    } catch (err) {
      console.error(`[simulator-state] remove failed for ${userId}:`, err);
    }
  }

  async listUsers(): Promise<string[]> {
    try {
      const { getQuantDb } = await import('../db/quant-database');
      const db = await getQuantDb();
      const rows = db.exec('SELECT DISTINCT user_id FROM accounts');
      if (rows[0]?.values) return rows[0].values.map(r => String(r[0] ?? ''));
    } catch { /* ignore */ }
    return [];
  }
}

export const simulatorStateStore = new SimulatorStateStore();
