/**
 * 用户数据持久化 Store（服务端）
 *
 * 统一封装 QuantDatabase 的 CRUD 操作，按 domain 划分。
 * 参数绑定全部用位置参数 `?`，兼容 sql.js。
 */

import { getQuantDb, saveDb } from '@/lib/quant/db/quant-database';
import type { Database } from 'sql.js';

// ==================== Domain 类型 ====================

export type DataDomain =
  | 'strategies'
  | 'watchlists'
  | 'simulator'
  | 'factor-weights'
  | 'factor-ic-history'
  | 'pipelines'
  | 'preferences';

// ==================== 辅助 ====================

function rowsToObjects(result: { columns: string[]; values: any[][] }[]): Record<string, any>[] {
  if (!result || result.length === 0 || !result[0].values) return [];
  const { columns, values } = result[0];
  return values.map(row => {
    const obj: Record<string, any> = {};
    columns.forEach((col, i) => (obj[col] = row[i]));
    return obj;
  });
}

function firstRow(db: Database, sql: string, params?: any[]): Record<string, any> | null {
  const rows = rowsToObjects(db.exec(sql, params));
  return rows[0] ?? null;
}

function allRows(db: Database, sql: string, params?: any[]): Record<string, any>[] {
  return rowsToObjects(db.exec(sql, params));
}

// ==================== Store ====================

export const UserDataStore = {

  async ensureUser(userId: string, source: 'invite' | 'guest' = 'invite'): Promise<void> {
    const db = await getQuantDb();
    const existing = firstRow(db, 'SELECT user_id FROM users WHERE user_id = ?', [userId]);
    if (!existing) {
      db.run(
        'INSERT INTO users (user_id, source, created_at, updated_at) VALUES (?, ?, unixepoch(), unixepoch())',
        [userId, source]
      );
      await saveDb();
    }
  },

  strategies: {
    async getAll(userId: string): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db, 'SELECT * FROM strategies WHERE user_id = ? ORDER BY created_at DESC', [userId]);
    },
    async getById(id: string): Promise<Record<string, any> | null> {
      const db = await getQuantDb();
      return firstRow(db, 'SELECT * FROM strategies WHERE id = ?', [id]);
    },
    async upsert(strategy: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO strategies
          (id, user_id, name, type, strategy_type, params, description,
           ensemble_mode, sub_strategies, weights, enabled, tags, backtest_result,
           created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, type=excluded.type, strategy_type=excluded.strategy_type,
          params=excluded.params, description=excluded.description,
          ensemble_mode=excluded.ensemble_mode, sub_strategies=excluded.sub_strategies,
          weights=excluded.weights, enabled=excluded.enabled, tags=excluded.tags,
          backtest_result=excluded.backtest_result, updated_at=excluded.updated_at
      `, [
        strategy.id, strategy.user_id, strategy.name, strategy.type,
        strategy.strategy_type ?? null, strategy.params ?? null, strategy.description ?? null,
        strategy.ensemble_mode ?? null, strategy.sub_strategies ?? null, strategy.weights ?? null,
        strategy.enabled ?? 1, strategy.tags ?? '[]', strategy.backtest_result ?? null,
        strategy.created_at ?? Math.floor(Date.now() / 1000),
        strategy.updated_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async delete(id: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM strategies WHERE id = ?', [id]);
      await saveDb();
    },
    async deleteAll(userId: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM strategies WHERE user_id = ?', [userId]);
      await saveDb();
    },
  },

  strategyBindings: {
    async getAll(userId: string): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db, 'SELECT * FROM strategy_bindings WHERE user_id = ?', [userId]);
    },
    async upsert(binding: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO strategy_bindings (id, user_id, strategy_id, account_id, enabled, priority)
        VALUES (?,?,?,?,?,?)
        ON CONFLICT(strategy_id, account_id) DO UPDATE SET
          enabled=excluded.enabled, priority=excluded.priority
      `, [binding.id, binding.user_id, binding.strategy_id, binding.account_id, binding.enabled ?? 1, binding.priority ?? 0]);
      await saveDb();
    },
    async deleteByStrategy(strategyId: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM strategy_bindings WHERE strategy_id = ?', [strategyId]);
      await saveDb();
    },
  },

  watchlists: {
    async getAll(userId: string): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db, 'SELECT * FROM watchlists WHERE user_id = ? ORDER BY updated_at DESC', [userId]);
    },
    async upsert(watchlist: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO watchlists (id, user_id, name, codes, color, sort_order, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          name=excluded.name, codes=excluded.codes, color=excluded.color,
          sort_order=excluded.sort_order, updated_at=excluded.updated_at
      `, [watchlist.id, watchlist.user_id, watchlist.name, watchlist.codes ?? '[]',
          watchlist.color ?? null, watchlist.sort_order ?? 0,
          watchlist.created_at ?? Math.floor(Date.now() / 1000),
          watchlist.updated_at ?? Math.floor(Date.now() / 1000)]);
      await saveDb();
    },
    async delete(id: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM watchlists WHERE id = ?', [id]);
      await saveDb();
    },
    async deleteAll(userId: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM watchlists WHERE user_id = ?', [userId]);
      await saveDb();
    },
  },

  simulator: {
    async getFullState(userId: string): Promise<Record<string, any> | null> {
      const db = await getQuantDb();
      const accounts = allRows(db, 'SELECT * FROM accounts WHERE user_id = ? ORDER BY updated_at DESC', [userId]);
      if (accounts.length === 0) return null;
      const ids = accounts.map(a => a.id);
      const ph = ids.map(() => '?').join(',');
      const positions = allRows(db, `SELECT * FROM positions WHERE account_id IN (${ph})`, ids);
      const trades = allRows(db, `SELECT * FROM trade_records WHERE account_id IN (${ph}) ORDER BY timestamp DESC LIMIT 200`, ids);
      const orders = allRows(db, `SELECT * FROM orders WHERE account_id IN (${ph}) ORDER BY timestamp DESC LIMIT 100`, ids);
      const equity = allRows(db, `SELECT * FROM equity_points WHERE account_id IN (${ph}) ORDER BY date ASC`, ids);
      return { accounts, positions, trades, orders, equityPoints: equity };
    },
    async getActiveAccount(userId: string): Promise<Record<string, any> | null> {
      const db = await getQuantDb();
      return firstRow(db, 'SELECT * FROM accounts WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1', [userId]);
    },
    async upsertAccount(account: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO accounts (id, user_id, name, description, initial_cash, current_cash, frozen,
          total_assets, status, auto_pilot, max_position_pct, stop_loss_pct, take_profit_pct,
          total_pnl, trading_codes, strategy_type, ensemble_type, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          current_cash=excluded.current_cash, frozen=excluded.frozen,
          total_assets=excluded.total_assets, status=excluded.status,
          auto_pilot=excluded.auto_pilot, total_pnl=excluded.total_pnl,
          trading_codes=excluded.trading_codes, strategy_type=excluded.strategy_type,
          ensemble_type=excluded.ensemble_type, updated_at=excluded.updated_at
      `, [
        account.id, account.user_id, account.name, account.description ?? null,
        account.initial_cash ?? 1000000, account.current_cash ?? 1000000, account.frozen ?? 0,
        account.total_assets ?? 1000000, account.status ?? 'paused', account.auto_pilot ?? 0,
        account.max_position_pct ?? 0.2, account.stop_loss_pct ?? 0.07, account.take_profit_pct ?? 0.15,
        account.total_pnl ?? 0, account.trading_codes ?? null, account.strategy_type ?? null,
        account.ensemble_type ?? null,
        account.created_at ?? Math.floor(Date.now() / 1000),
        account.updated_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async upsertPosition(position: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO positions (id, account_id, code, name, volume, avg_cost, current_price,
          market_value, unrealized_pnl, realized_pnl, frozen_volume, buy_date, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          volume=excluded.volume, avg_cost=excluded.avg_cost, current_price=excluded.current_price,
          market_value=excluded.market_value, unrealized_pnl=excluded.unrealized_pnl,
          realized_pnl=excluded.realized_pnl, frozen_volume=excluded.frozen_volume,
          buy_date=excluded.buy_date, updated_at=excluded.updated_at
      `, [
        position.id, position.account_id, position.code, position.name ?? null,
        position.volume ?? 0, position.avg_cost ?? 0, position.current_price ?? 0,
        position.market_value ?? 0, position.unrealized_pnl ?? 0, position.realized_pnl ?? 0,
        position.frozen_volume ?? 0, position.buy_date ?? null,
        position.updated_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async deletePosition(accountId: string, code: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM positions WHERE account_id = ? AND code = ?', [accountId, code]);
      await saveDb();
    },
    async addTrade(trade: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO trade_records (id, account_id, timestamp, code, name, direction, price,
          volume, commission, pnl, strategy_id, signal_id)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
      `, [
        trade.id, trade.account_id, trade.timestamp, trade.code, trade.name ?? null,
        trade.direction, trade.price, trade.volume, trade.commission ?? 0,
        trade.pnl ?? 0, trade.strategy_id ?? null, trade.signal_id ?? null,
      ]);
      await saveDb();
    },
    async addEquityPoint(point: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO equity_points (id, account_id, date, equity, cash, position_value, daily_return, benchmark_equity)
        VALUES (?,?,?,?,?,?,?,?)
        ON CONFLICT(account_id, date) DO UPDATE SET
          equity=excluded.equity, cash=excluded.cash, position_value=excluded.position_value,
          daily_return=excluded.daily_return, benchmark_equity=excluded.benchmark_equity
      `, [
        point.id, point.account_id, point.date, point.equity, point.cash,
        point.position_value, point.daily_return ?? null, point.benchmark_equity ?? null,
      ]);
      await saveDb();
    },
    async upsertOrder(order: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO orders (id, account_id, code, direction, type, price, volume, filled_volume,
          status, timestamp, strategy_id, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)
        ON CONFLICT(id) DO UPDATE SET
          filled_volume=excluded.filled_volume, status=excluded.status, updated_at=excluded.updated_at
      `, [
        order.id, order.account_id, order.code, order.direction, order.type,
        order.price, order.volume, order.filled_volume ?? 0, order.status ?? 'pending',
        order.timestamp, order.strategy_id ?? null,
        order.updated_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async deleteAccount(accountId: string): Promise<void> {
      const db = await getQuantDb();
      ['positions', 'trade_records', 'equity_points', 'orders', 'accounts'].forEach(t => {
        db.run(`DELETE FROM ${t} WHERE account_id = ?`, [accountId]);
      });
      await saveDb();
    },
  },

  factorWeights: {
    async getLatest(userId: string, period: '5d' | '20d'): Promise<Record<string, any> | null> {
      const db = await getQuantDb();
      return firstRow(db,
        'SELECT * FROM factor_weights WHERE user_id = ? AND period = ? ORDER BY created_at DESC LIMIT 1',
        [userId, period]);
    },
    async save(entry: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO factor_weights (id, user_id, period, regime, weights, source, degradation_report, created_at)
        VALUES (?,?,?,?,?,?,?,?)
      `, [
        entry.id, entry.user_id, entry.period, entry.regime ?? null,
        entry.weights, entry.source ?? 'ic', entry.degradation_report ?? null,
        entry.created_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async list(userId: string, limit = 20): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db,
        'SELECT * FROM factor_weights WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
        [userId, limit]);
    },
  },

  factorIcHistory: {
    async getRecent(userId: string, factorName: string, limit = 10): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db,
        'SELECT * FROM factor_ic_history WHERE user_id = ? AND factor_name = ? ORDER BY recorded_at DESC LIMIT ?',
        [userId, factorName, limit]);
    },
    async getAllForUser(userId: string): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db,
        'SELECT * FROM factor_ic_history WHERE user_id = ? ORDER BY recorded_at DESC LIMIT 500',
        [userId]);
    },
    async record(entry: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO factor_ic_history (id, user_id, factor_name, ic_mean, period, recorded_at)
        VALUES (?,?,?,?,?,?)
      `, [
        entry.id, entry.user_id, entry.factor_name, entry.ic_mean,
        entry.period, entry.recorded_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async deleteAll(userId: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM factor_ic_history WHERE user_id = ?', [userId]);
      await saveDb();
    },
  },

  pipelines: {
    async getAll(userId: string, limit = 20): Promise<Record<string, any>[]> {
      const db = await getQuantDb();
      return allRows(db,
        'SELECT * FROM pipeline_results WHERE user_id = ? ORDER BY created_at DESC LIMIT ?',
        [userId, limit]);
    },
    async getById(id: string): Promise<Record<string, any> | null> {
      const db = await getQuantDb();
      return firstRow(db, 'SELECT * FROM pipeline_results WHERE id = ?', [id]);
    },
    async save(result: Record<string, any>): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO pipeline_results (id, user_id, name, start_date, end_date, rebalance_mode,
          top_n, weight_method, total_return, annual_return, sharpe_ratio, max_drawdown,
          alpha, beta, win_rate, rebalance_log, equity_curve, created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `, [
        result.id, result.user_id, result.name, result.start_date, result.end_date,
        result.rebalance_mode, result.top_n, result.weight_method,
        result.total_return ?? null, result.annual_return ?? null, result.sharpe_ratio ?? null,
        result.max_drawdown ?? null, result.alpha ?? null, result.beta ?? null,
        result.win_rate ?? null, result.rebalance_log ?? null, result.equity_curve ?? null,
        result.created_at ?? Math.floor(Date.now() / 1000),
      ]);
      await saveDb();
    },
    async delete(id: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM pipeline_results WHERE id = ?', [id]);
      await saveDb();
    },
  },

  preferences: {
    async getAll(userId: string): Promise<Record<string, string>> {
      const db = await getQuantDb();
      const rows = allRows(db, 'SELECT key, value FROM user_preferences WHERE user_id = ?', [userId]);
      const map: Record<string, string> = {};
      for (const row of rows) map[row.key] = row.value;
      return map;
    },
    async get(userId: string, key: string): Promise<string | null> {
      const db = await getQuantDb();
      const row = firstRow(db, 'SELECT value FROM user_preferences WHERE user_id = ? AND key = ?', [userId, key]);
      return row?.value ?? null;
    },
    async set(userId: string, key: string, value: string): Promise<void> {
      const db = await getQuantDb();
      db.run(`
        INSERT INTO user_preferences (user_id, key, value, updated_at)
        VALUES (?,?,?,unixepoch())
        ON CONFLICT(user_id, key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
      `, [userId, key, value]);
      await saveDb();
    },
    async setBatch(userId: string, entries: Record<string, string>): Promise<void> {
      const db = await getQuantDb();
      for (const [key, value] of Object.entries(entries)) {
        db.run(`
          INSERT INTO user_preferences (user_id, key, value, updated_at)
          VALUES (?,?,?,unixepoch())
          ON CONFLICT(user_id, key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at
        `, [userId, key, value]);
      }
      await saveDb();
    },
    async delete(userId: string, key: string): Promise<void> {
      const db = await getQuantDb();
      db.run('DELETE FROM user_preferences WHERE user_id = ? AND key = ?', [userId, key]);
      await saveDb();
    },
  },
};
