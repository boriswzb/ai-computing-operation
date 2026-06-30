/**
 * 自选股管理 Store
 * 多分组自选股，状态存储于 Dexie (IndexedDB)
 * 每次写入同时同步到服务端 SQLite
 */

import { create } from 'zustand';
import { nanoid } from 'nanoid';
import { syncWatchlists, loadWatchlistsFromServer } from '@/lib/quant/sync/user-data-sync';
import { db } from '../db/database';
import type { DbWatchlist } from '../db/schema';

// ==================== 类型 ====================

export interface WatchlistItem {
  id: string;
  name: string;
  codes: string[];
  color?: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

interface WatchlistStore {
  watchlists: WatchlistItem[];
  activeWatchlistId: string | null;
  isLoaded: boolean;
  currentUserId: string | null;

  loadFromDb: (userId: string) => Promise<void>;
  setCurrentUser: (userId: string) => void;
  clearState: () => void;

  // CRUD
  createWatchlist: (name: string, color?: string) => Promise<string>;
  renameWatchlist: (id: string, name: string) => Promise<void>;
  deleteWatchlist: (id: string) => Promise<void>;
  setWatchlistColor: (id: string, color: string) => Promise<void>;
  reorderWatchlists: (orderedIds: string[]) => Promise<void>;

  // 股票操作
  addStock: (watchlistId: string, code: string) => Promise<void>;
  addStocks: (watchlistId: string, codes: string[]) => Promise<void>;
  removeStock: (watchlistId: string, code: string) => Promise<void>;
  clearWatchlist: (watchlistId: string) => Promise<void>;

  // 快捷自选
  getDefaultWatchlist: () => WatchlistItem | null;
  addToDefault: (code: string) => Promise<void>;
  removeFromDefault: (code: string) => Promise<void>;
  isInDefault: (code: string) => boolean;

  setActive: (id: string | null) => void;
}

// ==================== 颜色预设 ====================

const DEFAULT_COLORS = [
  'blue', 'green', 'purple', 'orange', 'red',
  'cyan', 'pink', 'amber', 'violet', 'teal',
];

function nextColor(existing: string[]): string {
  for (const c of DEFAULT_COLORS) {
    if (!existing.includes(c)) return c;
  }
  return DEFAULT_COLORS[existing.length % DEFAULT_COLORS.length];
}

// ==================== 服务端同步辅助 ====================

function _syncToServer(userId: string, items: WatchlistItem[]) {
  if (!userId) return;
  const payload = items.map(w => ({
    id: w.id, user_id: userId,
    name: w.name, codes: JSON.stringify(w.codes),
    color: w.color || null, sort_order: w.sortOrder,
    created_at: Math.floor(w.createdAt / 1000),
    updated_at: Math.floor(w.updatedAt / 1000),
  }));
  syncWatchlists(userId, payload);
}

// ==================== 实现 ====================

export const useWatchlistStore = create<WatchlistStore>((set, get) => ({
  watchlists: [],
  activeWatchlistId: null,
  isLoaded: false,
  currentUserId: null,

  // -- 用户切换 ----------------------------------

  setCurrentUser: (userId) => {
    set({ currentUserId: userId });
  },

  clearState: () => {
    set({ watchlists: [], activeWatchlistId: null, isLoaded: false });
  },

  // -- 加载 ----------------------------------

  loadFromDb: async (userId) => {
    set({ currentUserId: userId });
    const rows = await db.watchlists!.where('userId').equals(userId).sortBy('sortOrder');
    const watchlists: WatchlistItem[] = rows.map(row => ({
      id: row.id,
      name: row.name,
      codes: row.codes || [],
      color: row.color,
      sortOrder: row.sortOrder,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));

    if (watchlists.length === 0) {
      const id = nanoid();
      const now = Date.now();
      const defaultList: DbWatchlist = {
        id, userId,
        name: '我的自选', codes: [], color: 'blue', sortOrder: 0,
        createdAt: now, updatedAt: now,
      };
      await db.watchlists!.add(defaultList);
      watchlists.push({
        id, name: '我的自选', codes: [], color: 'blue', sortOrder: 0,
        createdAt: now, updatedAt: now,
      });
    }

    set({
      watchlists,
      activeWatchlistId: watchlists[0]?.id ?? null,
      isLoaded: true,
    });

    // 加载完成后同步到服务端
    _syncToServer(userId, get().watchlists);
  },

  // -- CRUD ----------------------------------

  createWatchlist: async (name, color) => {
    const userId = get().currentUserId;
    if (!userId) throw new Error('User not authenticated');
    const existingColors = get().watchlists.map(w => w.color || 'blue');
    const resolvedColor = color || nextColor(existingColors);
    const maxOrder = Math.max(0, ...get().watchlists.map(w => w.sortOrder));
    const now = Date.now();

    const row: DbWatchlist = {
      id: nanoid(), userId, name, codes: [],
      color: resolvedColor, sortOrder: maxOrder + 1,
      createdAt: now, updatedAt: now,
    };
    await db.watchlists!.add(row);
    set(state => ({
      watchlists: [...state.watchlists, {
        id: row.id, name, codes: [], color: resolvedColor,
        sortOrder: row.sortOrder, createdAt: now, updatedAt: now,
      }],
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
    return row.id;
  },

  renameWatchlist: async (id, name) => {
    const now = Date.now();
    await db.watchlists!.update(id, { name, updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(w =>
        w.id === id ? { ...w, name, updatedAt: now } : w
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  deleteWatchlist: async (id) => {
    if (get().watchlists.length <= 1) return;
    await db.watchlists!.delete(id);
    const remaining = get().watchlists.filter(w => w.id !== id);
    set(state => ({
      watchlists: remaining,
      activeWatchlistId:
        state.activeWatchlistId === id ? (remaining[0]?.id ?? null) : state.activeWatchlistId,
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  setWatchlistColor: async (id, color) => {
    const now = Date.now();
    await db.watchlists!.update(id, { color, updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(w =>
        w.id === id ? { ...w, color, updatedAt: now } : w
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  reorderWatchlists: async (orderedIds) => {
    const now = Date.now();
    await db.transaction('rw', [db.watchlists!], async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await db.watchlists!.update(orderedIds[i], { sortOrder: i, updatedAt: now });
      }
    });
    set(state => {
      const map = new Map(state.watchlists.map(w => [w.id, w]));
      const reordered = orderedIds
        .map((id, i) => {
          const w = map.get(id);
          return w ? { ...w, sortOrder: i, updatedAt: now } : null;
        })
        .filter(Boolean) as WatchlistItem[];
      return { watchlists: reordered };
    });
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  // -- 股票操作 ----------------------------------

  addStock: async (watchlistId, code) => {
    const w = get().watchlists.find(w => w.id === watchlistId);
    if (!w || w.codes.includes(code)) return;
    const now = Date.now();
    const codes = [...w.codes, code];
    await db.watchlists!.update(watchlistId, { codes, updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(wl =>
        wl.id === watchlistId ? { ...wl, codes, updatedAt: now } : wl
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  addStocks: async (watchlistId, codes) => {
    const w = get().watchlists.find(w => w.id === watchlistId);
    if (!w) return;
    const now = Date.now();
    const newCodes = [...new Set([...w.codes, ...codes])];
    await db.watchlists!.update(watchlistId, { codes: newCodes, updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(wl =>
        wl.id === watchlistId ? { ...wl, codes: newCodes, updatedAt: now } : wl
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  removeStock: async (watchlistId, code) => {
    const w = get().watchlists.find(w => w.id === watchlistId);
    if (!w) return;
    const now = Date.now();
    const codes = w.codes.filter(c => c !== code);
    await db.watchlists!.update(watchlistId, { codes, updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(wl =>
        wl.id === watchlistId ? { ...wl, codes, updatedAt: now } : wl
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  clearWatchlist: async (watchlistId) => {
    const now = Date.now();
    await db.watchlists!.update(watchlistId, { codes: [], updatedAt: now });
    set(state => ({
      watchlists: state.watchlists.map(wl =>
        wl.id === watchlistId ? { ...wl, codes: [], updatedAt: now } : wl
      ),
    }));
    _syncToServer(get().currentUserId || '', get().watchlists);
  },

  // -- 快捷自选 ----------------------------------

  getDefaultWatchlist: () => {
    return get().watchlists[0] ?? null;
  },

  addToDefault: async (code) => {
    let defaultList = get().getDefaultWatchlist();
    if (!defaultList) {
      const id = nanoid();
      const now = Date.now();
      const row: DbWatchlist = {
        id, userId: get().currentUserId ?? 'anonymous',
        name: '我的自选', codes: [], color: 'blue', sortOrder: 0,
        createdAt: now, updatedAt: now,
      };
      await db.watchlists!.add(row);
      defaultList = {
        id, name: '我的自选', codes: [], color: 'blue', sortOrder: 0,
        createdAt: now, updatedAt: now,
      };
      set(state => ({
        watchlists: [...state.watchlists, defaultList!],
        activeWatchlistId: id,
      }));
    }
    await get().addStock(defaultList.id, code);
  },

  removeFromDefault: async (code) => {
    const defaultList = get().getDefaultWatchlist();
    if (defaultList) await get().removeStock(defaultList.id, code);
  },

  isInDefault: (code) => {
    const defaultList = get().getDefaultWatchlist();
    return defaultList ? defaultList.codes.includes(code) : false;
  },

  setActive: (id) => {
    set({ activeWatchlistId: id });
  },
}));
