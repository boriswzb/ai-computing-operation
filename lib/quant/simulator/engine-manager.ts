/**
 * Quant V3 — Per-User Simulator Engine Manager
 *
 * 修复核心隔离问题：每个用户拥有独立的 LiveSimulator 实例，
 * 持仓、现金、策略、自动驾驶状态完全隔离。
 */

import { LiveSimulator } from './live-simulator';
import { simulatorPersistence } from '../store/simulator-persistence';
import { UserDataStore } from '../store/user-data-store';

export class SimulatorEngineManager {
  private engines = new Map<string, LiveSimulator>();
  private lastAccess = new Map<string, number>();

  /** 获取指定用户的引擎（懒加载） */
  async getForUser(userId: string): Promise<LiveSimulator> {
    let engine = this.engines.get(userId);

    if (!engine) {
      engine = new LiveSimulator();
      // 确保账户存在
      const accountId = await simulatorPersistence.findOrCreateAccount(userId, 1000000);
      // 从 DB 加载该用户的完整状态并注入到该用户的引擎
      const result = await simulatorPersistence.restore(userId, engine);
      engine.setPersistUserId(userId);
      engine.setAccountId(accountId);
      this.engines.set(userId, engine);
      console.log(`[EngineManager] Created engine for user: ${userId}, restored=${result.restored}, accountId=${accountId}`);
    }

    this.lastAccess.set(userId, Date.now());
    return engine;
  }

  /** 直接获取已创建的引擎（不触发懒加载） */
  getExisting(userId: string): LiveSimulator | null {
    return this.engines.get(userId) ?? null;
  }

  /** 移除用户引擎（用户删除时调用） */
  remove(userId: string): void {
    const engine = this.engines.get(userId);
    if (engine && engine.isActive()) {
      engine.stop();
    }
    this.engines.delete(userId);
    this.lastAccess.delete(userId);
  }

  /** 清理长时间不活动的引擎（默认 30 分钟） */
  cleanupInactive(maxIdleMs = 30 * 60 * 1000): number {
    const now = Date.now();
    let cleaned = 0;
    for (const [userId, lastSeen] of this.lastAccess.entries()) {
      if (now - lastSeen > maxIdleMs && userId !== 'guest_anonymous') {
        this.remove(userId);
        cleaned++;
      }
    }
    if (cleaned > 0) {
      console.log(`[EngineManager] Cleaned up ${cleaned} inactive engines`);
    }
    return cleaned;
  }

  /** 获取统计信息 */
  getStats(): { total: number; users: string[] } {
    return {
      total: this.engines.size,
      users: Array.from(this.engines.keys()),
    };
  }

  /** 列出所有活动的引擎 */
  getActiveEngines(): { userId: string; isRunning: boolean; isAutoPilot: boolean }[] {
    const result = [];
    for (const [userId, engine] of this.engines.entries()) {
      result.push({
        userId,
        isRunning: engine.isActive(),
        isAutoPilot: engine.isAutoPilotActive(),
      });
    }
    return result;
  }
}

// 全局单例引擎管理器
export const engineManager = new SimulatorEngineManager();
