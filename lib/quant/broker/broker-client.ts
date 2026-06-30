/**
 * Quant V3 — 券商 HTTP 客户端
 *
 * 调用 broker-bridge.py 暴露的 REST API 进行实盘交易。
 *
 * 使用方式:
 *   import { brokerClient } from '@/lib/quant/broker/broker-client';
 *   const result = await brokerClient.buy('600519.SH', 100, 1850.00);
 *
 * 配置:
 *   环境变量 BROKER_URL=http://192.168.1.100:8800
 *   或默认 http://localhost:8800
 *
 * 安全:
 *   - 仅在明确启用时使用（USE_REAL_BROKER=true）
 *   - 默认走模拟引擎，不触发真实下单
 */

const BROKER_URL = process.env.BROKER_URL || 'http://localhost:8800';
const BROKER_ENABLED = process.env.USE_REAL_BROKER === 'true';

export interface BrokerAccount {
  cash: number;
  frozenCash: number;
  marketValue: number;
  totalAsset: number;
}

export interface BrokerPosition {
  code: string;
  volume: number;
  canUseVolume: number;
  avgPrice: number;
  marketValue: number;
  profit: number;
}

export interface BrokerOrder {
  orderId: number;
  code: string;
  price: number;
  volume: number;
  tradedVolume: number;
  status: number;
}

export interface BrokerResult {
  success: boolean;
  data?: any;
  error?: string;
}

class BrokerClient {
  private enabled = BROKER_ENABLED;
  private baseUrl = BROKER_URL;

  /** 检查券商连接状态 */
  async health(): Promise<{ status: string; qmtPath?: string; account?: string }> {
    try {
      const res = await fetch(`${this.baseUrl}/health`, { signal: AbortSignal.timeout(5000) });
      return await res.json();
    } catch {
      return { status: 'unreachable' };
    }
  }

  /** 是否启用实盘模式 */
  isEnabled(): boolean { return this.enabled; }

  /** 手动启用 */
  enable(): void { this.enabled = true; }
  disable(): void { this.enabled = false; }

  /** 查询账户 */
  async getAccount(): Promise<BrokerAccount | null> {
    if (!this.enabled) return null;
    try {
      const res = await fetch(`${this.baseUrl}/account`, { signal: AbortSignal.timeout(5000) });
      const json = await res.json();
      if (json.success) return json.data;
      console.warn('[Broker] getAccount failed:', json.error);
      return null;
    } catch (e) {
      console.warn('[Broker] getAccount error:', e);
      return null;
    }
  }

  /** 查询持仓 */
  async getPositions(): Promise<BrokerPosition[]> {
    if (!this.enabled) return [];
    try {
      const res = await fetch(`${this.baseUrl}/positions`, { signal: AbortSignal.timeout(5000) });
      const json = await res.json();
      if (json.success) return json.data;
      return [];
    } catch {
      return [];
    }
  }

  /** 查询当日委托 */
  async getOrders(): Promise<BrokerOrder[]> {
    if (!this.enabled) return [];
    try {
      const res = await fetch(`${this.baseUrl}/orders`, { signal: AbortSignal.timeout(5000) });
      const json = await res.json();
      if (json.success) return json.data;
      return [];
    } catch {
      return [];
    }
  }

  /** 限价买入 */
  async buy(code: string, volume: number, price: number): Promise<BrokerResult> {
    if (!this.enabled) {
      return { success: false, error: '实盘模式未启用（设置 USE_REAL_BROKER=true）' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/buy`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, volume, price }),
      });
      return await res.json();
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }

  /** 限价卖出 */
  async sell(code: string, volume: number, price: number): Promise<BrokerResult> {
    if (!this.enabled) {
      return { success: false, error: '实盘模式未启用' };
    }
    try {
      const res = await fetch(`${this.baseUrl}/sell`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, volume, price }),
      });
      return await res.json();
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  }

  /** 撤单 */
  async cancel(orderId: number): Promise<boolean> {
    if (!this.enabled) return false;
    try {
      const res = await fetch(`${this.baseUrl}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ order_id: orderId }),
      });
      const json = await res.json();
      return json.success;
    } catch {
      return false;
    }
  }
}

/** 全局单例 */
export const brokerClient = new BrokerClient();