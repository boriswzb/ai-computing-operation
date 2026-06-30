/**
 * 用户数据同步工具（浏览器侧）
 *
 * 浏览器端 store 在写入 Dexie/内存后，调用这些函数将数据同步到服务端 SQLite。
 * 所有请求都是 fire-and-forget（不阻塞 UI）。
 *
 * 用法：
 *   import { syncStrategies, syncWatchlists, ... } from '@/lib/quant/sync/user-data-sync';
 *   await syncStrategies(userId, allStrategies);  // 全量替换
 */

const API_BASE = '/api/user-data';

// ==================== 策略 ====================

/**
 * 全量同步策略列表到服务端
 */
export async function syncStrategies(userId: string, items: Record<string, any>[]): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=strategies`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  } catch (e) {
    console.warn('[sync] strategies 同步失败:', e);
  }
}

/**
 * 批量读取服务端策略
 */
export async function loadStrategiesFromServer(userId: string): Promise<Record<string, any>[]> {
  try {
    const res = await fetch(`${API_BASE}?domain=strategies`);
    const json = await res.json();
    if (json.success) return json.data || [];
  } catch { /* ignore */ }
  return [];
}

// ==================== 盯盘 ====================

/**
 * 全量同步盯盘到服务端
 */
export async function syncWatchlists(userId: string, items: Record<string, any>[]): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=watchlists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  } catch (e) {
    console.warn('[sync] watchlists 同步失败:', e);
  }
}

/**
 * 从服务端加载盯盘
 */
export async function loadWatchlistsFromServer(userId: string): Promise<Record<string, any>[]> {
  try {
    const res = await fetch(`${API_BASE}?domain=watchlists`);
    const json = await res.json();
    if (json.success) return json.data || [];
  } catch { /* ignore */ }
  return [];
}

// ==================== 模拟器 ====================

export async function syncSimulatorAction(action: string, item: Record<string, any>): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=simulator`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, item }),
    });
  } catch (e) {
    console.warn('[sync] simulator 同步失败:', e);
  }
}

/**
 * 从服务端恢复完整的模拟器状态
 */
export async function loadSimulatorFromServer(userId: string): Promise<Record<string, any> | null> {
  try {
    const res = await fetch(`${API_BASE}?domain=simulator`);
    const json = await res.json();
    if (json.success) return json.data;
  } catch { /* ignore */ }
  return null;
}

// ==================== 因子权重 ====================

export async function syncFactorWeights(userId: string, entry: Record<string, any>): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=factor-weights`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: entry }),
    });
  } catch (e) {
    console.warn('[sync] factor-weights 同步失败:', e);
  }
}

export async function loadFactorWeightsFromServer(userId: string, period?: string): Promise<Record<string, any> | null> {
  try {
    const url = period
      ? `${API_BASE}?domain=factor-weights&period=${period}`
      : `${API_BASE}?domain=factor-weights`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.success) return json.data;
  } catch { /* ignore */ }
  return null;
}

// ==================== IC 历史 ====================

export async function syncFactorIcHistory(userId: string, items: Record<string, any>[]): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=factor-ic-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items }),
    });
  } catch (e) {
    console.warn('[sync] factor-ic-history 同步失败:', e);
  }
}

export async function clearFactorIcHistory(userId: string): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=factor-ic-history`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'clear' }),
    });
  } catch (e) {
    console.warn('[sync] factor-ic-history clear 失败:', e);
  }
}

export async function loadFactorIcHistoryFromServer(userId: string, factorName?: string): Promise<Record<string, any>[]> {
  try {
    const url = factorName
      ? `${API_BASE}?domain=factor-ic-history&factor=${encodeURIComponent(factorName)}`
      : `${API_BASE}?domain=factor-ic-history`;
    const res = await fetch(url);
    const json = await res.json();
    if (json.success) return json.data || [];
  } catch { /* ignore */ }
  return [];
}

// ==================== Pipeline ====================

export async function syncPipelineResult(userId: string, item: Record<string, any>): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=pipelines`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item }),
    });
  } catch (e) {
    console.warn('[sync] pipeline 同步失败:', e);
  }
}

export async function loadPipelinesFromServer(userId: string): Promise<Record<string, any>[]> {
  try {
    const res = await fetch(`${API_BASE}?domain=pipelines`);
    const json = await res.json();
    if (json.success) return json.data || [];
  } catch { /* ignore */ }
  return [];
}

// ==================== 偏好 ====================

export async function syncPreferences(userId: string, prefs: Record<string, string>): Promise<void> {
  try {
    await fetch(`${API_BASE}?domain=preferences`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefs }),
    });
  } catch (e) {
    console.warn('[sync] preferences 同步失败:', e);
  }
}

export async function loadPreferencesFromServer(userId: string): Promise<Record<string, string>> {
  try {
    const res = await fetch(`${API_BASE}?domain=preferences`);
    const json = await res.json();
    if (json.success) return json.data || {};
  } catch { /* ignore */ }
  return {};
}
