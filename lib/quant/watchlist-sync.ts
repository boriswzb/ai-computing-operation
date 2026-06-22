/**
 * 盯盘数据多设备同步
 * 本地用 localStorage（离线可读），服务端用 JSON 文件（跨设备）
 */
const STORAGE_KEY = 'quant_watchlist';

/**
 * 从服务端加载盯盘列表，合并到本地
 */
export async function loadWatchlist(): Promise<{ code: string; name: string }[]> {
  // 先读本地（离线兜底）
  const localRaw = typeof window !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
  const local: { code: string; name: string }[] = localRaw ? JSON.parse(localRaw) : [];

  // 尝试从服务端拉取（新设备上服务器有数据）
  try {
    const res = await fetch('/api/watchlist');
    const json = await res.json();
    if (json.success && Array.isArray(json.data)) {
      const server = json.data as { code: string; name: string }[];
      // 合并：本地优先（可能用户在本地新增了还未同步的）
      const merged = [...server];
      const serverCodes = new Set(server.map(c => c.code));
      for (const item of local) {
        if (!serverCodes.has(item.code)) {
          merged.push(item);
        }
      }
      // 写回 localStorage
      localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // 网络失败时用本地数据
  }

  return local;
}

/**
 * 保存盯盘列表（本地 + 服务端）
 */
export async function saveWatchlist(list: { code: string; name: string }[]): Promise<void> {
  // 写本地
  localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  // 写服务端（fire-and-forget，不阻塞）
  try {
    await fetch('/api/watchlist', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ list }),
    });
  } catch {
    // 静默失败，下次同步会补上
  }
  // 盯盘即交易池：同步到自动驾驶引擎
  try {
    const codes = list.map(item => item.code);
    await fetch('/api/simulator', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'syncWatchlist', codes }),
    });
  } catch {
    // 引擎同步失败不阻塞用户操作
  }
}
