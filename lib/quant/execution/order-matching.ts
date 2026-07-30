/**
 * Quant V3 — 订单撮合增强 (P1-5)
 *
 * 在现有 orderBook 基础上增加：
 * 1. 订单优先级排序（止损单 > 限价单；同类型按价格/时间FIFO）
 * 2. 部分成交（大单按成交量比例分片，模拟深度不足）
 *
 * 部分成交算法：
 *  - 当日可成交量 = max(dailyVolume * participationRate, minFill)
 *  - participationRate 默认 5%（不超过当日成交量的5%）
 *  - 若订单量 > 可成交量，只成交一部分，剩余留在 orderBook
 */

import type { Order, KBar } from '@/lib/quant/types';

// ==================== 配置 ====================

export interface OrderMatchingConfig {
  /** 单笔订单占当日成交量最大比例（默认 0.05 = 5%） */
  participationRate: number;
  /** 最小成交股数（默认 100 = 1手） */
  minFillShares: number;
  /** 部分成交后剩余订单保留在 orderBook 中的最大轮数（默认 5） */
  maxQueueRounds: number;
  /** 止损单优先级权重（数字越小越优先） */
  stopOrderPriority: number;
  /** 限价单优先级权重 */
  limitOrderPriority: number;
  /** 市价单优先级权重 */
  marketOrderPriority: number;
}

export const DEFAULT_ORDER_MATCHING_CONFIG: OrderMatchingConfig = {
  participationRate: 0.05,
  minFillShares: 100,
  maxQueueRounds: 5,
  stopOrderPriority: 0,    // 最高优先
  limitOrderPriority: 1,
  marketOrderPriority: 2,
};

// ==================== 增强的订单簿条目 ====================

export interface EnhancedOrderBookEntry {
  order: Order;
  /** 已排队轮数（用于超时淘汰） */
  queueRounds: number;
  /** 期望成交价（限价单才有） */
  limitPrice?: number;
  /** 是否为止盈/止损单 */
  isStopOrder: boolean;
}

// ==================== 排序 ====================

/**
 * 订单优先级排序
 * 规则：
 * 1. 止损单优先于限价单优先于市价单
 * 2. 同类型中，买入限价单按价格降序（高价优先），卖出限价单按价格升序（低价优先）
 * 3. 价格相同则按时间 FIFO
 */
export function sortOrderBookByPriority(entries: EnhancedOrderBookEntry[]): EnhancedOrderBookEntry[] {
  return [...entries].sort((a, b) => {
    // 按类别优先级
    const priA = a.isStopOrder ? 0 : (a.limitPrice !== undefined ? 1 : 2);
    const priB = b.isStopOrder ? 0 : (b.limitPrice !== undefined ? 1 : 2);
    if (priA !== priB) return priA - priB;

    // 限价单：按价格排序
    if (a.limitPrice !== undefined && b.limitPrice !== undefined) {
      if (a.order.direction === 'long') {
        // 买入限价单：价格高的优先（更容易成交）
        if (b.limitPrice !== a.limitPrice) return b.limitPrice - a.limitPrice;
      } else {
        // 卖出限价单：价格低的优先（更容易成交）
        if (a.limitPrice !== b.limitPrice) return a.limitPrice - b.limitPrice;
      }
    }

    // 同价格按时间 FIFO
    return a.order.timestamp - b.order.timestamp;
  });
}

// ==================== 部分成交 ====================

export interface PartialFillResult {
  /** 本次成交股数 */
  filledShares: number;
  /** 剩余未成交股数 */
  remainingShares: number;
  /** 是否完全成交 */
  fullyFilled: boolean;
  /** 是否部分成交 */
  isPartial: boolean;
}

/**
 * 计算本次可成交量（考虑市场深度）
 * @param order 订单
 * @param dailyVolume 当日已成交量（股）
 * @param config 撮合配置
 */
export function computePartialFill(
  order: Order,
  dailyVolume: number,
  config: OrderMatchingConfig = DEFAULT_ORDER_MATCHING_CONFIG
): PartialFillResult {
  // 止损单不分片（风控要求必须立即执行）
  if ((order as any).isStopOrder) {
    return {
      filledShares: order.volume - order.filledVolume,
      remainingShares: 0,
      fullyFilled: true,
      isPartial: false,
    };
  }

  const remaining = order.volume - order.filledVolume;
  if (remaining <= 0) {
    return { filledShares: 0, remainingShares: 0, fullyFilled: true, isPartial: false };
  }

  // 计算可成交量
  const maxByParticipation = Math.floor(dailyVolume * config.participationRate);
  const maxFill = Math.max(maxByParticipation, config.minFillShares);

  if (remaining <= maxFill) {
    // 单次可全成交
    return {
      filledShares: remaining,
      remainingShares: 0,
      fullyFilled: true,
      isPartial: false,
    };
  }

  // 只能部分成交
  return {
    filledShares: maxFill,
    remainingShares: remaining - maxFill,
    fullyFilled: false,
    isPartial: true,
  };
}

/**
 * 创建部分成交后的新订单（剩余量）
 */
export function createRemainderOrder(order: Order, filledShares: number): Order {
  return {
    ...order,
    id: `${order.id}_r${Date.now()}`,
    volume: order.volume - filledShares,
    filledVolume: 0,
    status: 'pending',
    timestamp: Date.now(),
  };
}

// ==================== 订单状态 ====================

export enum OrderTriggerResult {
  /** 价格触发，可以成交 */
  TRIGGERED = 'triggered',
  /** 价格未触发 */
  NOT_TRIGGERED = 'not_triggered',
  /** 已过期 */
  EXPIRED = 'expired',
  /** 超出排队轮次限制 */
  QUEUE_TIMEOUT = 'queue_timeout',
}

/**
 * 检查限价单是否触发
 */
export function checkOrderTrigger(
  entry: EnhancedOrderBookEntry,
  currentPrice: number
): OrderTriggerResult {
  // 超时检查
  if (entry.queueRounds >= DEFAULT_ORDER_MATCHING_CONFIG.maxQueueRounds) {
    return OrderTriggerResult.QUEUE_TIMEOUT;
  }

  const limitPrice = entry.limitPrice;
  if (limitPrice === undefined) {
    // 市价单立即触发
    return OrderTriggerResult.TRIGGERED;
  }

  if (entry.order.direction === 'long') {
    return currentPrice <= limitPrice ? OrderTriggerResult.TRIGGERED : OrderTriggerResult.NOT_TRIGGERED;
  } else {
    return currentPrice >= limitPrice ? OrderTriggerResult.TRIGGERED : OrderTriggerResult.NOT_TRIGGERED;
  }
}
