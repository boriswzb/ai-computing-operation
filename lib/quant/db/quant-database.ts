/**
 * 量化交易系统 — 服务端 SQLite 数据库
 *
 * 使用 sql.js（纯 WASM，无原生编译依赖）
 * 所有用户数据持久化到 data/quant.db
 *
 * 用法（服务端 only）：
 *   import { getQuantDb } from '@/lib/quant/db/quant-database';
 *   const db = await getQuantDb();
 *   const rows = db.exec("SELECT * FROM ...");
 */

import { promises as fs } from 'fs';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';
import initSqlJs, { type Database, type SqlJsStatic } from 'sql.js';

// ==================== 路径 ====================

const DB_DIR = path.join(process.cwd(), 'data');
const DB_PATH = path.join(DB_DIR, 'quant.db');

// ==================== 全局单例 ====================

let SQL: SqlJsStatic | null = null;
let _db: Database | null = null;

// ==================== Schema ====================

const SCHEMA_SQL = `

-- 用户表
CREATE TABLE IF NOT EXISTS users (
  user_id   TEXT PRIMARY KEY,
  source    TEXT NOT NULL DEFAULT 'guest' CHECK(source IN ('invite','guest')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- 策略
CREATE TABLE IF NOT EXISTS strategies (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL REFERENCES users(user_id),
  name           TEXT NOT NULL,
  type           TEXT NOT NULL CHECK(type IN ('single','ensemble')),
  strategy_type  TEXT,
  params         TEXT,
  description    TEXT,
  ensemble_mode  TEXT,
  sub_strategies TEXT,
  weights        TEXT,
  enabled        INTEGER NOT NULL DEFAULT 1,
  tags           TEXT DEFAULT '[]',
  backtest_result TEXT,
  created_at     INTEGER NOT NULL,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_strategies_user ON strategies(user_id);

-- 策略-账户绑定
CREATE TABLE IF NOT EXISTS strategy_bindings (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(user_id),
  strategy_id TEXT NOT NULL REFERENCES strategies(id),
  account_id  TEXT NOT NULL REFERENCES accounts(id),
  enabled     INTEGER NOT NULL DEFAULT 1,
  priority    INTEGER NOT NULL DEFAULT 0,
  UNIQUE(strategy_id, account_id)
);
CREATE INDEX IF NOT EXISTS idx_sb_user ON strategy_bindings(user_id);

-- K线缓存（服务端持久化，避免每次回测实时拉取）
CREATE TABLE IF NOT EXISTS stock_klines (
  code       TEXT NOT NULL,
  date       TEXT NOT NULL,
  open       REAL NOT NULL,
  high       REAL NOT NULL,
  low        REAL NOT NULL,
  close      REAL NOT NULL,
  volume     REAL NOT NULL,
  amount     REAL NOT NULL,
  fetched_at INTEGER NOT NULL,
  PRIMARY KEY (code, date)
);

-- 盯盘分组
CREATE TABLE IF NOT EXISTS watchlists (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(user_id),
  name       TEXT NOT NULL,
  codes      TEXT NOT NULL DEFAULT '[]',
  color      TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_watchlists_user ON watchlists(user_id);

-- 模拟账户
CREATE TABLE IF NOT EXISTS accounts (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(user_id),
  name             TEXT NOT NULL,
  description      TEXT,
  initial_cash     REAL NOT NULL DEFAULT 1000000,
  current_cash     REAL NOT NULL DEFAULT 1000000,
  frozen           REAL NOT NULL DEFAULT 0,
  total_assets     REAL NOT NULL DEFAULT 1000000,
  status           TEXT NOT NULL DEFAULT 'paused' CHECK(status IN ('running','paused','closed')),
  auto_pilot       INTEGER NOT NULL DEFAULT 0,
  max_position_pct REAL NOT NULL DEFAULT 0.2,
  stop_loss_pct    REAL NOT NULL DEFAULT 0.07,
  take_profit_pct  REAL NOT NULL DEFAULT 0.15,
  total_pnl        REAL NOT NULL DEFAULT 0,
  trading_codes    TEXT,
  strategy_type    TEXT,
  ensemble_type    TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_accounts_user ON accounts(user_id);

-- 持仓
CREATE TABLE IF NOT EXISTS positions (
  id             TEXT PRIMARY KEY,
  account_id     TEXT NOT NULL REFERENCES accounts(id),
  code           TEXT NOT NULL,
  name           TEXT,
  volume         INTEGER NOT NULL DEFAULT 0,
  avg_cost       REAL NOT NULL DEFAULT 0,
  current_price  REAL NOT NULL DEFAULT 0,
  market_value   REAL NOT NULL DEFAULT 0,
  unrealized_pnl REAL NOT NULL DEFAULT 0,
  realized_pnl   REAL NOT NULL DEFAULT 0,
  frozen_volume  INTEGER NOT NULL DEFAULT 0,
  buy_date       TEXT,
  updated_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_positions_account ON positions(account_id);
CREATE INDEX IF NOT EXISTS idx_positions_acc_code ON positions(account_id, code);

-- 历史成交
CREATE TABLE IF NOT EXISTS trade_records (
  id         TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id),
  timestamp  INTEGER NOT NULL,
  code       TEXT NOT NULL,
  name       TEXT,
  direction  TEXT NOT NULL CHECK(direction IN ('long','short')),
  price      REAL NOT NULL,
  volume     INTEGER NOT NULL,
  commission REAL NOT NULL DEFAULT 0,
  pnl        REAL NOT NULL DEFAULT 0,
  strategy_id TEXT,
  signal_id  TEXT
);
CREATE INDEX IF NOT EXISTS idx_trades_account ON trade_records(account_id);
CREATE INDEX IF NOT EXISTS idx_trades_acc_time ON trade_records(account_id, timestamp DESC);

-- 每日净值曲线
CREATE TABLE IF NOT EXISTS equity_points (
  id              TEXT PRIMARY KEY,
  account_id      TEXT NOT NULL REFERENCES accounts(id),
  date            TEXT NOT NULL,
  equity          REAL NOT NULL,
  cash            REAL NOT NULL,
  position_value  REAL NOT NULL,
  daily_return    REAL,
  benchmark_equity REAL,
  UNIQUE(account_id, date)
);
CREATE INDEX IF NOT EXISTS idx_equity_account ON equity_points(account_id);

-- 订单
CREATE TABLE IF NOT EXISTS orders (
  id            TEXT PRIMARY KEY,
  account_id    TEXT NOT NULL REFERENCES accounts(id),
  code          TEXT NOT NULL,
  direction     TEXT NOT NULL CHECK(direction IN ('long','short')),
  type          TEXT NOT NULL CHECK(type IN ('market','limit')),
  price         REAL NOT NULL,
  volume        INTEGER NOT NULL,
  filled_volume INTEGER NOT NULL DEFAULT 0,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','filled','partial','cancelled','rejected')),
  timestamp     INTEGER NOT NULL,
  strategy_id   TEXT,
  updated_at    INTEGER
);
CREATE INDEX IF NOT EXISTS idx_orders_account ON orders(account_id);
CREATE INDEX IF NOT EXISTS idx_orders_acc_status ON orders(account_id, status);

-- 因子权重快照
CREATE TABLE IF NOT EXISTS factor_weights (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(user_id),
  period             TEXT NOT NULL CHECK(period IN ('5d','20d')),
  regime             TEXT,
  weights            TEXT NOT NULL,
  source             TEXT NOT NULL DEFAULT 'ic' CHECK(source IN ('ic','default','manual')),
  degradation_report TEXT,
  created_at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_fw_user ON factor_weights(user_id);
CREATE INDEX IF NOT EXISTS idx_fw_user_period ON factor_weights(user_id, period);

-- 因子 IC 历史（失效检测用）
CREATE TABLE IF NOT EXISTS factor_ic_history (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(user_id),
  factor_name TEXT NOT NULL,
  ic_mean     REAL NOT NULL,
  period      TEXT NOT NULL CHECK(period IN ('5d','20d')),
  recorded_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ic_user ON factor_ic_history(user_id);
CREATE INDEX IF NOT EXISTS idx_ic_user_factor ON factor_ic_history(user_id, factor_name);

-- Pipeline 回测结果
CREATE TABLE IF NOT EXISTS pipeline_results (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(user_id),
  name            TEXT NOT NULL,
  start_date      TEXT NOT NULL,
  end_date        TEXT NOT NULL,
  rebalance_mode  TEXT NOT NULL,
  top_n           INTEGER NOT NULL,
  weight_method   TEXT NOT NULL,
  total_return    REAL,
  annual_return   REAL,
  sharpe_ratio    REAL,
  max_drawdown    REAL,
  alpha           REAL,
  beta            REAL,
  win_rate        REAL,
  rebalance_log   TEXT,
  equity_curve    TEXT,
  created_at      INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pr_user ON pipeline_results(user_id);
CREATE INDEX IF NOT EXISTS idx_pr_user_time ON pipeline_results(user_id, created_at DESC);

-- 用户偏好 (key-value)
CREATE TABLE IF NOT EXISTS user_preferences (
  user_id    TEXT NOT NULL REFERENCES users(user_id),
  key        TEXT NOT NULL,
  value      TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);

PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
`;

// ==================== 初始化 ====================

/**
 * 获取或初始化 SQLite 数据库
 * 懒初始化 + 全局单例，每个进程只加载一次 WASM
 */
export async function getQuantDb(): Promise<Database> {
  if (_db) return _db;

  // 1. 初始化 sql.js WASM
  if (!SQL) {
    SQL = await initSqlJs({
      locateFile: (file: string) => path.join(process.cwd(), 'node_modules', 'sql.js', 'dist', file),
    });
  }

  // 2. 确保 data 目录存在
  if (!existsSync(DB_DIR)) {
    mkdirSync(DB_DIR, { recursive: true });
  }

  // 3. 加载已有数据库或创建新的
  if (existsSync(DB_PATH)) {
    const buffer = await fs.readFile(DB_PATH);
    _db = new SQL.Database(buffer);
  } else {
    _db = new SQL.Database();
  }

  // 4. 执行 schema（幂等 — CREATE IF NOT EXISTS）
  _db.run(SCHEMA_SQL);

  // 5. 持久化：如果刚创建则立即写盘
  if (!existsSync(DB_PATH)) {
    await saveDb();
  }

  // 日志
  const tables = _db.exec("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
  const tableNames = tables[0]?.values.map((r: any) => r[0]) || [];
  console.log(`[QuantDB] Initialized: ${DB_PATH}, tables: ${tableNames.join(', ')}`);

  return _db;
}

/**
 * 将数据库写入磁盘
 */
export async function saveDb(): Promise<void> {
  if (!_db) return;
  const data = _db.export();
  await fs.writeFile(DB_PATH, Buffer.from(data));
}

/**
 * 关闭数据库
 */
export function closeDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
}

/**
 * 重置数据库（危险！仅调试用）
 */
export async function resetDb(): Promise<void> {
  closeDb();
  if (existsSync(DB_PATH)) {
    await fs.unlink(DB_PATH);
  }
  _db = null;
  SQL = null;
}
