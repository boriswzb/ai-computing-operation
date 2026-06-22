/**
 * Factor v2 — 主入口
 *
 * 提供：
 * 1. scoreStocks() — 跑 v2 全流程
 *
 * 外部用法（推荐）：
 *   import { scoreStocks } from '@/lib/quant/factor/v2';
 */

export * from './types';
export * from './factors';
export * from './alphas';
export * from './percentile';
export * from './neutralize';
export * from './real-moneyflow';
export * from './weights';
export * from './concentration';
export * from './barra-optimizer';
export * from './walkforward-recommendation';
export {
  scoreV2,
  type ScoreV2Input,
  type ScoreV2Output,
} from './scorer';
