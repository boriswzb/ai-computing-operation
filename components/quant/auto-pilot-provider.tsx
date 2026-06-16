'use client';

import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
import React from 'react';

// ==================== 自动驾驶全局状态（Context）====================
// 速览模式多个区块（TopBar / 今日推荐 / 模拟交易）需要共享
// 5s 轮询一次 /api/simulator，避免每个组件各自拉

export interface SimOrder {
  id: string;
  code: string;
  direction: 'long' | 'short';
  type: 'market' | 'limit';
  price: number;
  volume: number;
  filledVolume: number;
  status: 'pending' | 'filled' | 'partial' | 'cancelled' | 'rejected';
  timestamp: number;
}

interface AutoPilotState {
  isRunning: boolean;
  isAutoPilot: boolean;
  tradingCodes: string[];
  totalAssets: number;
  totalPnL: number;
  orders: SimOrder[];
  refresh: () => Promise<void>;
  setAutoPilot: (enabled: boolean) => Promise<boolean>;
}

const AutoPilotContext = createContext<AutoPilotState | null>(null);

export function useAutoPilot() {
  const ctx = useContext(AutoPilotContext);
  if (!ctx) throw new Error('useAutoPilot must be inside <AutoPilotProvider>');
  return ctx;
}

export function AutoPilotProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState({
    isRunning: false, isAutoPilot: false, tradingCodes: [] as string[],
    totalAssets: 0, totalPnL: 0, orders: [] as SimOrder[],
  });
  const refreshRef = useRef<() => Promise<void>>(async () => {});

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/simulator');
      const json = await res.json();
      if (json.success) {
        setState({
          isRunning: !!json.data.isRunning,
          isAutoPilot: !!json.data.isAutoPilot,
          tradingCodes: json.data.tradingCodes || [],
          totalAssets: json.data.account?.totalAssets || 0,
          totalPnL: json.data.account?.totalPnL || 0,
          orders: json.data.orders || [],
        });
      }
    } catch { /* ignore */ }
  }, []);

  useEffect(() => { refreshRef.current = refresh; }, [refresh]);

  const prevOrderIdsRef = useRef<Set<string>>(new Set());
  const notifyEnabled = typeof window !== 'undefined' && localStorage.getItem('quant_notify_enabled') === '1';
  useEffect(() => {
    if (!notifyEnabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const currentIds = new Set(state.orders.map(o => o.id));
    const newIds = state.orders.filter(o => !prevOrderIdsRef.current.has(o.id));
    if (prevOrderIdsRef.current.size > 0 && newIds.length > 0) {
      const newAuto = newIds.filter(o => state.tradingCodes.includes(o.code) && o.status === 'filled');
      if (newAuto.length > 0) {
        new Notification('🤖 自动驾驶新成交', {
          body: newAuto.map(o =>
            `${o.direction === 'long' ? '↑ 买入' : '↓ 卖出'} ${o.code} ¥${o.price.toFixed(2)} × ${o.filledVolume || o.volume}`
          ).join('\n'),
          icon: '/quant-logo.svg',
          tag: 'auto-trade',
        });
      }
    }
    prevOrderIdsRef.current = currentIds;
  }, [state.orders, state.tradingCodes, notifyEnabled]);

  const setAutoPilot = useCallback(async (enabled: boolean) => {
    try {
      const res = await fetch('/api/simulator', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'autopilot', enabled }),
      });
      const json = await res.json();
      setTimeout(() => refreshRef.current(), 300);
      return !!json.success;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 5_000);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <AutoPilotContext.Provider value={{ ...state, refresh, setAutoPilot }}>
      {children}
    </AutoPilotContext.Provider>
  );
}
