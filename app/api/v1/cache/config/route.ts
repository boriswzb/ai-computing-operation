/**
 * KV Cache 配置管理 API
 * GET  /api/v1/cache/config?endpoint_id=xxx   — 获取缓存配置
 * POST /api/v1/cache/config                    — 更新缓存配置 (启用/禁用, TTL, 最大条目数, 最小前缀长度)
 *
 * 配置项:
 *   - enabled: 是否启用 KV Cache 前缀缓存 (0/1)
 *   - ttl_seconds: 缓存条目过期时间(秒), 默认 3600
 *   - max_entries: 最大缓存条目数, 默认 1000
 *   - min_prefix_length: 最小前缀长度(token数), 默认 64 (更短的prefix不缓存)
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';
import { saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return 'kvg_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const endpointId = searchParams.get('endpoint_id');

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  const configResult = db.exec(
    `SELECT id, endpoint_id, enabled, ttl_seconds, max_entries, min_prefix_length, updated_at
     FROM kv_cache_config WHERE endpoint_id = ?`,
    [endpointId]
  );

  if (configResult[0]?.values?.length) {
    const row = configResult[0].values[0];
    return NextResponse.json({
      success: true,
      data: {
        id: row[0],
        endpoint_id: row[1],
        enabled: row[2],
        ttl_seconds: row[3],
        max_entries: row[4],
        min_prefix_length: row[5],
        updated_at: row[6],
      },
    });
  }

  // 返回默认配置
  return NextResponse.json({
    success: true,
    data: {
      id: null,
      endpoint_id: endpointId,
      enabled: 1,
      ttl_seconds: 3600,
      max_entries: 1000,
      min_prefix_length: 64,
      updated_at: null,
      is_default: true,
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { endpoint_id: endpointId } = body;

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  // 读取现有配置
  const existing = db.exec(
    `SELECT id FROM kv_cache_config WHERE endpoint_id = ?`,
    [endpointId]
  );

  const now = Math.floor(Date.now() / 1000);

  // 解析参数 (带校验和默认值)
  const enabled = body.enabled !== undefined ? (body.enabled ? 1 : 0) : 1;
  const ttlSeconds = body.ttl_seconds !== undefined
    ? Math.max(60, Math.min(86400, parseInt(body.ttl_seconds, 10) || 3600))
    : 3600;
  const maxEntries = body.max_entries !== undefined
    ? Math.max(10, Math.min(10000, parseInt(body.max_entries, 10) || 1000))
    : 1000;
  const minPrefixLength = body.min_prefix_length !== undefined
    ? Math.max(1, Math.min(1024, parseInt(body.min_prefix_length, 10) || 64))
    : 64;

  if (existing[0]?.values?.length) {
    // 更新
    db.run(
      `UPDATE kv_cache_config
       SET enabled = ?, ttl_seconds = ?, max_entries = ?, min_prefix_length = ?, updated_at = ?
       WHERE endpoint_id = ?`,
      [enabled, ttlSeconds, maxEntries, minPrefixLength, now, endpointId]
    );
  } else {
    // 新建
    const id = generateId();
    db.run(
      `INSERT INTO kv_cache_config (id, endpoint_id, enabled, ttl_seconds, max_entries, min_prefix_length, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [id, endpointId, enabled, ttlSeconds, maxEntries, minPrefixLength, now]
    );
  }

  // 如果禁用缓存，清理已有缓存条目
  if (!enabled) {
    db.run(`DELETE FROM kv_cache_entries WHERE endpoint_id = ?`, [endpointId]);
  }

  // 如果减少最大条目数，淘汰多余条目
  if (maxEntries < 10000) {
    const countResult = db.exec(
      `SELECT COUNT(*) FROM kv_cache_entries WHERE endpoint_id = ?`,
      [endpointId]
    );
    const currentCount = countResult[0]?.values?.[0]?.[0] || 0;
    if (currentCount > maxEntries) {
      const toRemove = currentCount - maxEntries;
      db.run(
        `DELETE FROM kv_cache_entries WHERE endpoint_id = ? AND id IN (
          SELECT id FROM kv_cache_entries WHERE endpoint_id = ?
          ORDER BY hit_count ASC, last_hit_at ASC LIMIT ?
        )`,
        [endpointId, endpointId, toRemove]
      );
    }
  }

  await saveDb();

  return NextResponse.json({
    success: true,
    data: {
      endpoint_id: endpointId,
      enabled: enabled === 1,
      ttl_seconds: ttlSeconds,
      max_entries: maxEntries,
      min_prefix_length: minPrefixLength,
      updated_at: now,
    },
  });
}
