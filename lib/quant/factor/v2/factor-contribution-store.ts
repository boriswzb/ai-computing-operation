/**
 * N-P0-2: 因子贡献缓存 — 服务端按 userId_code 存储推荐时的 8 大类因子贡献
 *
 * 生命周期：写入 = 前端 addCodes/start 时附带；读取 = 引擎买入成交后；清理 = 用户重置/删除时
 */

// userId_code → Record<factorName, contribution>
const contributionCache = new Map<string, Record<string, number>>();

export function storeFactorContributions(
  userId: string,
  contributions: Record<string, Record<string, number>>
): void {
  for (const [code, contrib] of Object.entries(contributions)) {
    contributionCache.set(`${userId}_${code}`, contrib);
  }
}

export function getFactorContributions(
  userId: string,
  code: string
): Record<string, number> | undefined {
  return contributionCache.get(`${userId}_${code}`);
}

export function removeFactorContributions(userId: string, code: string): void {
  contributionCache.delete(`${userId}_${code}`);
}

export function clearUserFactorContributions(userId: string): void {
  for (const key of contributionCache.keys()) {
    if (key.startsWith(`${userId}_`)) {
      contributionCache.delete(key);
    }
  }
}

export function getContributionCacheStats(): { size: number } {
  return { size: contributionCache.size };
}
