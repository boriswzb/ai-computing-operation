/**
 * Quant V3 — 券商网关 (non-invasive wrapper)
 *
 * 不修改 LiveSimulator，只拦截 submitOrder：
 *   实盘模式 → brokerClient → QMT → 券商
 *   模拟模式 → simulator.submitOrder (原逻辑)
 *
 * 环境变量:
 *   BROKER_URL=http://192.168.1.100:8800
 *   USE_REAL_BROKER=true
 */

import type { LiveSimulator } from '../simulator/live-simulator';
import type { Order, Direction, OrderType, OrderSource } from '../types';
import { brokerClient } from './broker-client';

export class BrokerGateway {
  private simulator: LiveSimulator;
  private enabled: boolean;

  constructor(simulator: LiveSimulator) {
    this.simulator = simulator;
    this.enabled = process.env.USE_REAL_BROKER === 'true';
  }

  enable(): void { this.enabled = true; brokerClient.enable(); }
  disable(): void { this.enabled = false; brokerClient.disable(); }
  isEnabled(): boolean { return this.enabled; }

  /** 提交订单 — 实盘走券商，否则走模拟 */
  async submitOrder(
    code: string, direction: Direction, type: OrderType,
    volume: number, limitPrice?: number, source: OrderSource = 'auto',
  ): Promise<Order> {
    if (this.enabled) {
      try {
        const health = await brokerClient.health();
        if (health.status === 'ok' || health.status === 'connected') {
          const result = direction === 'long'
            ? await brokerClient.buy(code, volume, limitPrice || 0)
            : await brokerClient.sell(code, volume, limitPrice || 0);

          if (result.success) {
            return {
              id: `broker_${result.data?.order_id || Date.now()}`,
              code, direction, type: 'limit',
              price: limitPrice || 0, volume,
              filledVolume: 0, status: 'pending',
              source, timestamp: Date.now(),
            };
          }
          console.warn(`[BrokerGateway] 券商下单失败: ${result.error}`);
        }
      } catch (e: any) {
        console.warn(`[BrokerGateway] 券商异常: ${e.message}，回退模拟引擎`);
      }
    }
    return this.simulator.submitOrder(code, direction, type, volume, limitPrice, source);
  }
}