/**
 * K线数据缓存 — 服务端 SQLite 持久化
 *
 * 策略：
 * 1. 先查 SQLite 缓存，看是否已有足够日期的数据
 * 2. 缺的数据从腾讯 API 补充
 * 3. 新数据写回 SQLite（下次直接读本地）
 *
 * 效果：回测从每次实时拉 240 只 × 200 天 → 仅首次拉取，后续本地读取
 */

import { promises as fs } from 'fs';
import path from 'path';
import https from 'node:https';
import { getQuantDb } from './quant-database';
import type { KBar } from '@/lib/quant/types';

// ==================== 腾讯 K线 API ====================

function httpGet(url: string, timeout = 15000): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        'Referer': 'https://finance.qq.com/',
        'Accept': '*/*',
      },
      secureProtocol: 'TLSv1_2_method',
    }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (d: Buffer) => chunks.push(d));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.setTimeout(timeout, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

function toQqCode(code: string): string {
  const num = code.replace(/\D/g, '');
  const suffix = code.endsWith('.SH') ? 'sh' : code.endsWith('.SZ') ? 'sz' : 'bj';
  return `${suffix}${num}`;
}

/**
 * 从腾讯 API 拉单只股票 K线
 */
async function fetchFromTencent(code: string, count: number): Promise<KBar[]> {
  const qqCode = toQqCode(code);
  const url = `https://web.ifzq.gtimg.cn/appstock/app/kline/kline?_var=kline_day&param=${qqCode},day,,,${count}`;
  const text = await httpGet(url);
  const jsonStr = text.split('=', 2)[1] || '{}';
  const json = JSON.parse(jsonStr);
  const bars = (json.data?.[qqCode]?.day || []).map((bar: string[]) => {
    const close = parseFloat(bar[2]) || 0;
    const volumeHand = parseFloat(bar[5]) || 0;
    return {
      code,
      timestamp: new Date(bar[0]).getTime(),
      open: parseFloat(bar[1]) || 0,
      high: parseFloat(bar[3]) || 0,
      low: parseFloat(bar[4]) || 0,
      close,
      volume: volumeHand,
      amount: volumeHand * 100 * close,  // 估算成交额
    } as KBar;
  });
  return bars;
}

/**
 * 转 KBar[] 为数据库行
 */
function barsToRows(code: string, bars: KBar[]): Array<{
  code: string; date: string; open: number; high: number;
  low: number; close: number; volume: number; amount: number; fetched_at: number;
}> {
  return bars.map(bar => ({
    code,
    date: new Date(bar.timestamp).toISOString().slice(0, 10),
    open: bar.open,
    high: bar.high,
    low: bar.low,
    close: bar.close,
    volume: bar.volume,
    amount: bar.amount,
    fetched_at: Date.now(),
  }));
}

// ==================== 公開 API ====================

/**
 * 读取 K线（SQLite 缓存优先，缺失从腾讯补充）
 *
 * @param code 股票代码（如 600519.SH）
 * @param minDays 最少需要多少天数据
 * @returns KBar[] 数组（按时间升序）
 */
export async function getKlinesCached(code: string, minDays = 200): Promise<KBar[]> {
  const db = await getQuantDb();

  // 1. 查本地缓存
  const rows = db.exec(`
    SELECT date, open, high, low, close, volume, amount
    FROM stock_klines
    WHERE code = ?
    ORDER BY date ASC
  `, [code]);

  const cached: KBar[] = [];
  if (rows.length > 0 && rows[0].values) {
    for (const row of rows[0].values) {
      cached.push({
        code,
        timestamp: new Date(row[0] as string + 'T00:00:00+08:00').getTime(),
        open: row[1] as number,
        high: row[2] as number,
        low: row[3] as number,
        close: row[4] as number,
        volume: row[5] as number,
        amount: row[6] as number,
      });
    }
  }

  // 如果已经有足够数据，直接返回
  if (cached.length >= minDays) {
    return cached;
  }

  // 2. 从腾讯 API 拉全量
  const fresh = await fetchFromTencent(code, Math.max(minDays + 60, 200));
  if (fresh.length === 0) {
    // 拉取失败，有缓存就用缓存
    return cached;
  }

  // 3. 写回 SQLite（upsert 避免主键冲突）
  const rowsToInsert = barsToRows(code, fresh);
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO stock_klines (code, date, open, high, low, close, volume, amount, fetched_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of rowsToInsert) {
    stmt.run([r.code, r.date, r.open, r.high, r.low, r.close, r.volume, r.amount, r.fetched_at]);
  }
  stmt.free();

  // 保存
  const buffer = db.export();
  const dbPath = path.join(process.cwd(), 'data', 'quant.db');
  await fs.writeFile(dbPath, buffer);

  console.log(`[KlineCache] cached ${fresh.length} days for ${code}`);
  return fresh;
}

/**
 * 批量读取 K线（并行拉取，共享缓存）
 */
export async function getKlinesBatchCached(
  codes: string[],
  minDays = 200,
  concurrency = 12
): Promise<Map<string, KBar[]>> {
  const result = new Map<string, KBar[]>();

  // 分批并发
  for (let i = 0; i < codes.length; i += concurrency) {
    const batch = codes.slice(i, i + concurrency);
    const batchResults = await Promise.all(
      batch.map(async (code): Promise<[string, KBar[]]> => {
        try {
          const bars = await getKlinesCached(code, minDays);
          return [code, bars];
        } catch {
          return [code, []];
        }
      })
    );
    for (const [code, bars] of batchResults) {
      if (bars.length > 0) result.set(code, bars);
    }
  }

  return result;
}
