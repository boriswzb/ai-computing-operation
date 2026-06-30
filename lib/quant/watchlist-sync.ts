/**
 * 盯盘数据多设备同步
 * 使用 /api/watchlist（服务端 SQLite + 用户名直接传递）
 * 本地 localStorage 仅做离线缓存
 */

const STORAGE_KEY = 'quant_watchlist';
const USER_KEY = 'quant_user';

async function getUserId(): Promise<string> {
  if (typeof window === 'undefined') return '';
  // 从 localStorage 读取
  let user = localStorage.getItem(USER_KEY) || '';
  if (user) return user;
  // 自动从 API 获取（首次加载时）
  try {
    const res = await fetch('/api/simulator?action=state', { credentials: 'include' });
    const json = await res.json();
    if (json.success && json.data && json.data.userId) {
      user = json.data.userId;
      if (user && user !== 'guest_anonymous') {
        localStorage.setItem(USER_KEY, user);
        return user;
      }
    }
  } catch {}
  return user;
}

export async function loadWatchlist(): Promise<{ code: string; name: string }[]> {
  // 获取 userId
  const userId = await getUserId();

  // 从服务端加载
  try {
    const url = userId ? `/api/watchlist?userId=${encodeURIComponent(userId)}` : '/api/watchlist';
    const res = await fetch(url, { credentials: 'include' });
    const json = await res.json();
    if (json.success && Array.isArray(json.data) && json.data.length > 0) {
      const list: { code: string; name: string }[] = [];
      for (const item of json.data) {
        const code = typeof item === 'string' ? item : item?.code;
        const name = typeof item === 'string' ? item : (item?.name || item?.code || '');
        if (code) list.push({ code, name });
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return list;
    }
  } catch {}

  // 兜底：本地缓存
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [];
}

export async function saveWatchlist(list: { code: string; name: string }[]): Promise<void> {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  const userId = await getUserId();

  try {
    await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list, userId: userId || undefined }),
      credentials: 'include',
    });
  } catch {}

  // 同步到模拟引擎
  try {
    const codes = list.map(item => item.code);
    await fetch('/api/simulator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'syncWatchlist', codes, userId: userId || undefined }),
      credentials: 'include',
    });
  } catch {}
}

export function setCurrentUser(username: string): void {
  if (typeof window !== 'undefined') localStorage.setItem(USER_KEY, username);
}

export function getCurrentUser(): string {
  return typeof window !== 'undefined' ? (localStorage.getItem(USER_KEY) || '') : '';
}