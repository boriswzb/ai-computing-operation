/**
 * Pipeline 状态管理 — 串联多因子组合 ↔ 回测面板 ↔ 模拟交易
 * 每次写入同时同步到服务端 SQLite
 */

import { create } from 'zustand';
import { nanoid } from 'nanoid';
import { syncPipelineResult, loadPipelinesFromServer } from '@/lib/quant/sync/user-data-sync';

// ==================== 类型 ====================

export interface PortfolioHolding {
  code: string;
  weight: number;
  score?: number;
}

export interface RebalanceEntry {
  date: string;
  holdings: PortfolioHolding[];
  equity: number;
  benchmarkReturn?: number;
  portfolioReturn?: number;
}

export interface PipelineResult {
  id: string;
  name: string;
  createdAt: number;
  startDate: string;
  endDate: string;
  rebalanceMode: string;
  topN: number;
  weightMethod: string;
  totalReturn: number;
  annualReturn: number;
  sharpeRatio: number;
  maxDrawdown: number;
  alpha: number;
  beta: number;
  winRate: number;
  rebalanceLog: RebalanceEntry[];
  equityCurve: { date: string; equity: number; benchmark?: number }[];
}

interface PipelineState {
  results: PipelineResult[];
  activeResultId: string | null;
  activeRebalanceIdx: number | null;
  currentUserId: string | null;

  loadFromServer: (userId: string) => Promise<void>;
  addResult: (result: PipelineResult) => void;
  removeResult: (id: string) => void;
  setActive: (id: string | null, rebalanceIdx?: number | null) => void;
  clearAll: () => void;

  getActiveResult: () => PipelineResult | null;
  getActiveRebalance: () => RebalanceEntry | null;
}

// ==================== 服务端同步辅助 ====================

function _syncToServer(userId: string, result: PipelineResult) {
  if (!userId) return;
  syncPipelineResult(userId, {
    id: result.id,
    user_id: userId,
    name: result.name,
    start_date: result.startDate,
    end_date: result.endDate,
    rebalance_mode: result.rebalanceMode,
    top_n: result.topN,
    weight_method: result.weightMethod,
    total_return: result.totalReturn,
    annual_return: result.annualReturn,
    sharpe_ratio: result.sharpeRatio,
    max_drawdown: result.maxDrawdown,
    alpha: result.alpha,
    beta: result.beta,
    win_rate: result.winRate,
    rebalance_log: JSON.stringify(result.rebalanceLog),
    equity_curve: JSON.stringify(result.equityCurve),
    created_at: Math.floor(result.createdAt / 1000),
  });
}

// ==================== Store ====================

export const usePipelineStore = create<PipelineState>((set, get) => ({
  results: [],
  activeResultId: null,
  activeRebalanceIdx: null,
  currentUserId: null,

  loadFromServer: async (userId) => {
    set({ currentUserId: userId });
    try {
      const serverResults = await loadPipelinesFromServer(userId);
      if (serverResults.length > 0) {
        const results: PipelineResult[] = serverResults.map((r: Record<string, any>) => ({
          id: r.id,
          name: r.name,
          createdAt: (r.created_at || 0) * 1000,
          startDate: r.start_date,
          endDate: r.end_date,
          rebalanceMode: r.rebalance_mode,
          topN: r.top_n,
          weightMethod: r.weight_method,
          totalReturn: r.total_return,
          annualReturn: r.annual_return,
          sharpeRatio: r.sharpe_ratio,
          maxDrawdown: r.max_drawdown,
          alpha: r.alpha,
          beta: r.beta,
          winRate: r.win_rate,
          rebalanceLog: typeof r.rebalance_log === 'string' ? JSON.parse(r.rebalance_log) : (r.rebalance_log || []),
          equityCurve: typeof r.equity_curve === 'string' ? JSON.parse(r.equity_curve) : (r.equity_curve || []),
        }));
        set({ results });
      }
    } catch { /* server unavailable, use empty */ }
  },

  addResult: (result) => {
    set((s) => ({
      results: [result, ...s.results].slice(0, 20),
    }));
    _syncToServer(get().currentUserId || '', result);
  },

  removeResult: (id) => {
    set((s) => {
      const results = s.results.filter((r) => r.id !== id);
      return {
        results,
        activeResultId: s.activeResultId === id ? null : s.activeResultId,
        activeRebalanceIdx: s.activeResultId === id ? null : s.activeRebalanceIdx,
      };
    });
  },

  setActive: (id, rebalanceIdx = null) => {
    set({ activeResultId: id, activeRebalanceIdx: rebalanceIdx });
  },

  clearAll: () => {
    set({ results: [], activeResultId: null, activeRebalanceIdx: null });
  },

  getActiveResult: () => {
    const { results, activeResultId } = get();
    return results.find((r) => r.id === activeResultId) ?? null;
  },

  getActiveRebalance: () => {
    const result = get().getActiveResult();
    const idx = get().activeRebalanceIdx;
    if (!result || idx === null) return null;
    return result.rebalanceLog[idx] ?? null;
  },
}));
