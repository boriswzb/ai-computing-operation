/**
 * 盯盘数据 API — 多设备同步
 * 每个用户有独立的抓盘列表 JSON 文件
 * GET  /api/watchlist — 获取当前用户的抓盘
 * POST /api/watchlist — 保存当前用户的抓盘
 */
import { NextRequest, NextResponse } from 'next/server';
import { getServerUserId } from '@/lib/server/invite-codes';
import { promises as fs } from 'fs';
import { existsSync, mkdirSync } from 'fs';
import path from 'path';

const DATA_DIR = path.join(process.cwd(), 'data', 'watchlist');

function ensureDir() {
  if (!existsSync(DATA_DIR)) {
    mkdirSync(DATA_DIR, { recursive: true });
  }
}

function filePath(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 64) || 'anonymous';
  return path.join(DATA_DIR, `${safe}.json`);
}

export async function GET() {
  try {
    const { userId, invited } = await getServerUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }
    const file = filePath(userId);
    if (!existsSync(file)) {
      return NextResponse.json({ success: true, data: [] });
    }
    const raw = await fs.readFile(file, 'utf-8');
    const data = JSON.parse(raw);
    return NextResponse.json({ success: true, data: Array.isArray(data) ? data : [] });
  } catch (e) {
    console.error('[API/watchlist] GET error:', e);
    return NextResponse.json({ success: false, error: '读取失败' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const { userId } = await getServerUserId();
    if (!userId) {
      return NextResponse.json({ success: false, error: '未登录' }, { status: 401 });
    }
    const body = await request.json();
    const list = body.list || [];
    if (!Array.isArray(list)) {
      return NextResponse.json({ success: false, error: '格式错误' }, { status: 400 });
    }
    ensureDir();
    await fs.writeFile(filePath(userId), JSON.stringify(list, null, 2), 'utf-8');
    return NextResponse.json({ success: true, count: list.length });
  } catch (e) {
    console.error('[API/watchlist] POST error:', e);
    return NextResponse.json({ success: false, error: '保存失败' }, { status: 500 });
  }
}
