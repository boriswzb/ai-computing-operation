/**
 * 旧 JSON 文件 → SQLite 迁移脚本
 *
 * 一次性迁移：
 *   data/simulator-state/<userId>.json  → accounts, positions, orders, trade_records
 *   data/watchlist/<userId>.json         → watchlists
 *
 * 用法：node scripts/migrate-to-sqlite.mjs
 */

import { promises as fs } from 'fs';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const ROOT = process.cwd();

// ==================== 初始化 SQLite ====================

let db;
async function initDb() {
  const initSqlJs = require('sql.js');
  const SQL = await initSqlJs({
    locateFile: (f) => path.join(ROOT, 'node_modules', 'sql.js', 'dist', f),
  });

  const dbPath = path.join(ROOT, 'data', 'quant.db');
  const dbDir = path.dirname(dbPath);
  if (!existsSync(dbDir)) mkdirSync(dbDir, { recursive: true });

  if (existsSync(dbPath)) {
    const buf = await fs.readFile(dbPath);
    db = new SQL.Database(buf);
    console.log(`[migrate] 加载已有数据库: ${dbPath}`);
  } else {
    db = new SQL.Database();
    console.log('[migrate] 创建新数据库');
  }

  // 执行 schema（幂等）
  db.run(SCHEMA_SQL);
  return dbPath;
}

function saveDb(dbPath) {
  const data = db.export();
  writeFileSync(dbPath, Buffer.from(data));
}

// ==================== Schema ====================

const SCHEMA_SQL = `
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS users (
  user_id TEXT PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'guest' CHECK(source IN ('invite','guest')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE IF NOT EXISTS strategies (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  name TEXT NOT NULL, type TEXT NOT NULL CHECK(type IN ('single','ensemble')),
  strategy_type TEXT, params TEXT, description TEXT,
  ensemble_mode TEXT, sub_strategies TEXT, weights TEXT,
  enabled INTEGER NOT NULL DEFAULT 1, tags TEXT DEFAULT '[]', backtest_result TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_strategies_user ON strategies(user_id);

CREATE TABLE IF NOT EXISTS strategy_bindings (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  strategy_id TEXT NOT NULL REFERENCES strategies(id),
  account_id TEXT NOT NULL REFERENCES accounts(id),
  enabled INTEGER NOT NULL DEFAULT 1, priority INTEGER NOT NULL DEFAULT 0,
  UNIQUE(strategy_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_sb_user ON strategy_bindings(user_id);

CREATE TABLE IF NOT EXISTS watchlists (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  name TEXT NOT NULL, codes TEXT NOT NULL DEFAULT '[]',
  color TEXT, sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_watchlists_user ON watchlists(user_id);

CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  name TEXT NOT NULL, description TEXT,
  initial_cash REAL NOT NULL DEFAULT 1000000, current_cash REAL NOT NULL DEFAULT 1000000,
  frozen REAL NOT NULL DEFAULT 0, total_assets REAL NOT NULL DEFAULT 1000000,
  status TEXT NOT NULL DEFAULT 'paused' CHECK(status IN ('running','paused','closed')),
  auto_pilot INTEGER NOT NULL DEFAULT 0, max_position_pct REAL NOT NULL DEFAULT 0.2,
  stop_loss_pct REAL NOT NULL DEFAULT 0.07, take_profit_pct REAL NOT NULL DEFAULT 0.15,
  total_pnl REAL NOT NULL DEFAULT 0, trading_codes TEXT, strategy_type TEXT, ensemble_type TEXT,
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);

CREATE TABLE IF NOT EXISTS positions (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
  code TEXT NOT NULL, name TEXT,
  volume INTEGER NOT NULL DEFAULT 0, avg_cost REAL NOT NULL DEFAULT 0,
  current_price REAL NOT NULL DEFAULT 0, market_value REAL NOT NULL DEFAULT 0,
  unrealized_pnl REAL NOT NULL DEFAULT 0, realized_pnl REAL NOT NULL DEFAULT 0,
  frozen_volume INTEGER NOT NULL DEFAULT 0, buy_date TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_positions_account ON positions(account_id);
CREATE INDEX IF NOT EXISTS idx_positions_acc_code ON positions(account_id, code);

CREATE TABLE IF NOT EXISTS trade_records (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
  timestamp INTEGER NOT NULL, code TEXT NOT NULL, name TEXT,
  direction TEXT NOT NULL CHECK(direction IN ('long','short')),
  price REAL NOT NULL, volume INTEGER NOT NULL, commission REAL NOT NULL DEFAULT 0,
  pnl REAL NOT NULL DEFAULT 0, strategy_id TEXT, signal_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_trades_account ON trade_records(account_id);
CREATE INDEX IF NOT EXISTS idx_trades_acc_time ON trade_records(account_id, timestamp DESC);

CREATE TABLE IF NOT EXISTS equity_points (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
  date TEXT NOT NULL, equity REAL NOT NULL, cash REAL NOT NULL,
  position_value REAL NOT NULL, daily_return REAL, benchmark_equity REAL,
  UNIQUE(account_id, date)
);
CREATE INDEX IF NOT EXISTS idx_equity_account ON equity_points(account_id);

CREATE TABLE IF NOT EXISTS orders (
  id TEXT PRIMARY KEY, account_id TEXT NOT NULL REFERENCES accounts(id),
  code TEXT NOT NULL, direction TEXT NOT NULL CHECK(direction IN ('long','short')),
  type TEXT NOT NULL CHECK(type IN ('market','limit')), price REAL NOT NULL,
  volume INTEGER NOT NULL, filled_volume INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','filled','partial','cancelled','rejected')),
  timestamp INTEGER NOT NULL, strategy_id TEXT, updated_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_account ON orders(account_id);
CREATE INDEX IF NOT EXISTS idx_orders_acc_status ON orders(account_id, status);

CREATE TABLE IF NOT EXISTS factor_weights (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  period TEXT NOT NULL CHECK(period IN ('5d','20d')),
  regime TEXT, weights TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ic' CHECK(source IN ('ic','default','manual')),
  degradation_report TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fw_user ON factor_weights(user_id);
CREATE INDEX IF NOT EXISTS idx_fw_user_period ON factor_weights(user_id, period);

CREATE TABLE IF NOT EXISTS factor_ic_history (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  factor_name TEXT NOT NULL, ic_mean REAL NOT NULL,
  period TEXT NOT NULL CHECK(period IN ('5d','20d')), recorded_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ic_user ON factor_ic_history(user_id);
CREATE INDEX IF NOT EXISTS idx_ic_user_factor ON factor_ic_history(user_id, factor_name);

CREATE TABLE IF NOT EXISTS pipeline_results (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(user_id),
  name TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL,
  rebalance_mode TEXT NOT NULL, top_n INTEGER NOT NULL, weight_method TEXT NOT NULL,
  total_return REAL, annual_return REAL, sharpe_ratio REAL, max_drawdown REAL,
  alpha REAL, beta REAL, win_rate REAL, rebalance_log TEXT, equity_curve TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pr_user ON pipeline_results(user_id);
CREATE INDEX IF NOT EXISTS idx_pr_user_time ON pipeline_results(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS user_preferences (
  user_id TEXT NOT NULL REFERENCES users(user_id),
  key TEXT NOT NULL, value TEXT NOT NULL, updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);
`;

// ==================== 迁移函数 ====================

/** 生成 nanoid 风格的短 ID */
function shortId() {
  return Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 6);
}

/** 确保用户存在 */
function ensureUser(userId, source = 'invite') {
  const existing = db.exec('SELECT user_id FROM users WHERE user_id = ?', [userId]);
  if (!existing[0]?.values?.length) {
    db.run('INSERT INTO users (user_id, source, created_at, updated_at) VALUES (?, ?, unixepoch(), unixepoch())',
      [userId, source]);
  }
}

/** 迁移 simulator-state JSON → SQLite */
function migrateSimulatorState(filePath, userId) {
  if (!existsSync(filePath)) return 0;
  const raw = readFileSync(filePath, 'utf-8');
  if (raw.trim().length < 3) return 0;

  const state = JSON.parse(raw);
  if (!state.account || !state.runtime) return 0;

  ensureUser(userId);

  const now = Math.floor(Date.now() / 1000);
  const accountId = `srv_${userId}`;

  // 创建/更新账户
  const initCash = (state.account.totalAssets ?? 1000000) - (state.account.totalPnL ?? 0);
  db.run(`
    INSERT INTO accounts (id, user_id, name, initial_cash, current_cash, frozen,
      total_assets, total_pnl, status, auto_pilot, max_position_pct, stop_loss_pct, take_profit_pct,
      trading_codes, strategy_type, ensemble_type, created_at, updated_at)
    VALUES (?, ?, '模拟账户', ?, ?, ?, ?, ?, 'running', ?, 0.2, 0.07, 0.15, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      current_cash=excluded.current_cash, frozen=excluded.frozen,
      total_assets=excluded.total_assets, total_pnl=excluded.total_pnl,
      auto_pilot=excluded.auto_pilot, trading_codes=excluded.trading_codes,
      strategy_type=excluded.strategy_type, ensemble_type=excluded.ensemble_type,
      updated_at=excluded.updated_at
  `, [
    accountId, userId,
    initCash,                                    // initial_cash
    state.account.cash ?? initCash,               // current_cash
    state.account.frozen ?? 0,                    // frozen
    state.account.totalAssets ?? initCash,        // total_assets
    state.account.totalPnL ?? 0,                  // total_pnl
    state.runtime.autoPilot ? 1 : 0,              // auto_pilot
    JSON.stringify(state.runtime.tradingCodes || []),  // trading_codes
    state.runtime.strategyType || null,           // strategy_type
    state.runtime.ensembleType || null,           // ensemble_type
    Math.floor(state.updatedAt / 1000) || now,    // created_at
    now,                                          // updated_at
  ]);

  // 持仓
  for (const pos of (state.positions || [])) {
    const id = `pos_${pos.code}_${shortId()}`;
    db.run(`
      INSERT INTO positions (id, account_id, code, volume, avg_cost, current_price,
        market_value, unrealized_pnl, realized_pnl, buy_date, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET volume=excluded.volume
    `, [
      id, accountId, pos.code, pos.volume, pos.avgCost, pos.currentPrice,
      pos.marketValue, pos.unrealizedPnL, pos.realizedPnL,
      pos.buyDate || null, now,
    ]);
  }

  // 订单
  for (const order of (state.orders || [])) {
    db.run(`
      INSERT INTO orders (id, account_id, code, direction, type, price, volume,
        filled_volume, status, timestamp, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET status=excluded.status, filled_volume=excluded.filled_volume
    `, [
      order.id, accountId, order.code, order.direction, order.type,
      order.price, order.volume, order.filledVolume, order.status,
      order.timestamp, now,
    ]);
  }

  // 成交历史
  for (const trade of (state.trades || [])) {
    db.run(`
      INSERT INTO trade_records (id, account_id, timestamp, code, name, direction, price,
        volume, commission, pnl, strategy_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `, [
      trade.id, accountId, trade.timestamp, trade.code, trade.name || null,
      trade.direction, trade.price, trade.volume,
      trade.pnl || 0, trade.strategyId || null,
    ]);
  }

  return 1 + (state.positions?.length || 0) + (state.orders?.length || 0) + (state.trades?.length || 0);
}

/** 迁移 watchlist JSON → SQLite */
function migrateWatchlist(filePath, userId) {
  if (!existsSync(filePath)) return 0;
  const raw = readFileSync(filePath, 'utf-8');
  if (raw.trim().length < 3) return 0;

  const list = JSON.parse(raw);
  if (!Array.isArray(list) || list.length === 0) return 0;

  ensureUser(userId);

  const now = Math.floor(Date.now() / 1000);
  // 保留名称：list 中 item 可能是 {code, name} 或纯字符串
  const codes = list.map((item) => {
    if (typeof item === 'string') return { code: item, name: item };
    return { code: item.code, name: item.name || item.code };
  });

  db.run(`
    INSERT INTO watchlists (id, user_id, name, codes, color, sort_order, created_at, updated_at)
    VALUES (?, ?, '自选股', ?, 'blue', 0, ?, ?)
    ON CONFLICT(id) DO UPDATE SET codes=excluded.codes, updated_at=excluded.updated_at
  `, [`default_${userId}`, userId, JSON.stringify(codes), now, now]);

  return codes.length;
}

// ==================== 主流程 ====================

async function main() {
  const dbPath = await initDb();

  const dataDir = path.join(ROOT, 'data');

  // 1. 迁移 simulator-state
  const simDir = path.join(dataDir, 'simulator-state');
  let simCount = 0, simUsers = 0;
  if (existsSync(simDir)) {
    const files = readdirSync(simDir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp'));
    for (const file of files) {
      const userId = file.replace(/\.json$/, '');
      const filePath = path.join(simDir, file);
      const n = migrateSimulatorState(filePath, userId);
      if (n > 0) {
        simUsers++;
        simCount += n;
        console.log(`  [simulator-state] ${userId}: 导入 ${n} 条记录`);
      }
    }
  }

  // 2. 迁移 watchlist
  const wlDir = path.join(dataDir, 'watchlist');
  let wlCount = 0, wlUsers = 0;
  if (existsSync(wlDir)) {
    const files = readdirSync(wlDir).filter(f => f.endsWith('.json') && !f.endsWith('.tmp'));
    for (const file of files) {
      const userId = file.replace(/\.json$/, '');
      const filePath = path.join(wlDir, file);
      const n = migrateWatchlist(filePath, userId);
      if (n > 0) {
        wlUsers++;
        wlCount += n;
        console.log(`  [watchlist] ${userId}: 导入 ${n} 只股票`);
      }
    }
  }

  // 3. 保存数据库
  saveDb(dbPath);

  // 统计
  const userCount = db.exec('SELECT count(*) FROM users')[0].values[0][0];
  const accCount = db.exec('SELECT count(*) FROM accounts')[0].values[0][0];
  const posCount = db.exec('SELECT count(*) FROM positions')[0].values[0][0];
  const ordCount = db.exec('SELECT count(*) FROM orders')[0].values[0][0];
  const trdCount = db.exec('SELECT count(*) FROM trade_records')[0].values[0][0];
  const wlCount2 = db.exec('SELECT count(*) FROM watchlists')[0].values[0][0];

  console.log(`\n✅ 迁移完成: ${dbPath}`);
  console.log(`   Users: ${userCount}, Accounts: ${accCount}, Positions: ${posCount}`);
  console.log(`   Orders: ${ordCount}, Trades: ${trdCount}, Watchlists: ${wlCount2}`);
  console.log(`   来源: simulator-state(${simUsers} users, ${simCount} records), watchlist(${wlUsers} users, ${wlCount} stocks)`);
}

main().catch(err => {
  console.error('[migrate] 失败:', err);
  process.exit(1);
});
