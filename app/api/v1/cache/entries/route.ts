/**
 * KV Cache 条目管理 API
 * GET  /api/v1/cache/entries?endpoint_id=xxx&limit=50  — 查询缓存条目列表
 * POST /api/v1/cache/entries                            — 手动预热缓存
 */
import { NextRequest, NextResponse } from 'next/server';
import { getGpuDb } from '@/lib/gpu/gpu-database';
import { saveDb } from '@/lib/gpu/gpu-database';

function generateId(): string {
  return 'kvc_' + Date.now().toString(36) + '_' + Math.random().toString(36).substring(2, 10);
}

function simpleHash(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash).toString(16).padStart(8, '0') + '_' + str.length.toString(16);
}

export async function GET(req: NextRequest) {
  const db = await getGpuDb();
  const { searchParams } = new URL(req.url);
  const endpointId = searchParams.get('endpoint_id');
  const limit = parseInt(searchParams.get('limit') || '50', 10);

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  // 查询缓存条目列表，按命中次数降序
  const entriesResult = db.exec(
    `SELECT prefix_hash, cached_tokens, hit_count, last_hit_at, size_mb, created_at, expires_at
     FROM kv_cache_entries
     WHERE endpoint_id = ?
     ORDER BY hit_count DESC, last_hit_at DESC
     LIMIT ?`,
    [endpointId, limit]
  );

  const columns = entriesResult[0]?.columns || [];
  const rows = entriesResult[0]?.values || [];

  const entries = rows.map((row: any[]) => ({
    prefix_hash: row[0],
    cached_tokens: row[1],
    hit_count: row[2],
    last_hit_at: row[3],
    size_mb: row[4],
    created_at: row[5],
    expires_at: row[6],
  }));

  // 汇总统计
  const summaryResult = db.exec(
    `SELECT
       COUNT(*) as total_entries,
       COALESCE(SUM(cached_tokens), 0) as total_cached_tokens,
       COALESCE(SUM(hit_count), 0) as total_hits,
       COALESCE(SUM(size_mb), 0) as total_size_mb,
       COALESCE(AVG(hit_count), 0) as avg_hits
     FROM kv_cache_entries
     WHERE endpoint_id = ?`,
    [endpointId]
  );

  return NextResponse.json({
    success: true,
    data: {
      endpoint_id: endpointId,
      entries,
      summary: {
        total_entries: summaryResult[0]?.values?.[0]?.[0] || 0,
        total_cached_tokens: summaryResult[0]?.values?.[0]?.[1] || 0,
        total_hits: summaryResult[0]?.values?.[0]?.[2] || 0,
        total_size_mb: Math.round((summaryResult[0]?.values?.[0]?.[3] || 0) * 100) / 100,
        avg_hits: Math.round((summaryResult[0]?.values?.[0]?.[4] || 0) * 100) / 100,
      },
    },
  });
}

export async function POST(req: NextRequest) {
  const db = await getGpuDb();
  const body = await req.json();
  const { endpoint_id: endpointId, prefixes } = body;

  if (!endpointId) {
    return NextResponse.json({ success: false, error: 'endpoint_id is required' }, { status: 400 });
  }

  if (!prefixes || !Array.isArray(prefixes) || prefixes.length === 0) {
    return NextResponse.json({ success: false, error: 'prefixes array is required' }, { status: 400 });
  }

  const now = Math.floor(Date.now() / 1000);
  const ttlSeconds = 3600; // 默认1小时TTL
  const results: any[] = [];

  for (const prefix of prefixes) {
    const prefixText = typeof prefix === 'string' ? prefix : prefix.text || '';
    const prefixTokens = typeof prefix === 'object' ? (prefix.tokens || Math.ceil(prefixText.length / 4)) : Math.ceil(prefixText.length / 4);
    const cachedTokens = prefixTokens; // 整个prefix都被缓存
    const prefixHash = simpleHash(prefixText);
    const sizeMb = (cachedTokens * 2 * 2) / (1024 * 1024); // 假设FP16, 2 bytes per element, 2 tensors (K+V)

    // 检查是否已存在相同hash的条目
    const existing = db.exec(
      `SELECT id FROM kv_cache_entries WHERE endpoint_id = ? AND prefix_hash = ?`,
      [endpointId, prefixHash]
    );

    if (existing[0]?.values?.length) {
      // 更新已有条目
      db.run(
        `UPDATE kv_cache_entries SET expires_at = ?, cached_tokens = ?, size_mb = ? WHERE endpoint_id = ? AND prefix_hash = ?`,
        [now + ttlSeconds, cachedTokens, sizeMb, endpointId, prefixHash]
      );
      results.push({ prefix_hash: prefixHash, status: 'updated', cached_tokens: cachedTokens });
    } else {
      // 插入新条目
      const id = generateId();
      db.run(
        `INSERT INTO kv_cache_entries (id, endpoint_id, prefix_hash, prefix_tokens, cached_tokens, hit_count, last_hit_at, created_at, expires_at, size_mb)
         VALUES (?, ?, ?, ?, ?, 0, NULL, ?, ?, ?)`,
        [id, endpointId, prefixHash, prefixTokens, cachedTokens, now, now + ttlSeconds, sizeMb]
      );
      results.push({ prefix_hash: prefixHash, status: 'created', cached_tokens: cachedTokens });
    }
  }

  await saveDb();

  return NextResponse.json({
    success: true,
    data: {
      endpoint_id: endpointId,
      warmed_up: results.length,
      entries: results,
    },
  });
}
