import type { Artifact } from "@/types/agent";

// 防重入：requestId → 已完成的结果。命中就直接重放，不重复调模型。
// 内存版局限：进程重启清零、多实例不共享——生产应换 Redis（阶段 6 只讲）。
const TTL_MS = 5 * 60_000; // 5 分钟过期
const MAX_ENTRIES = 1000;  // 上限：最多缓存 1000 条，防止内存无限增长

interface Entry {
  artifact: Artifact;
  expiresAt: number;
}

const cache = new Map<string, Entry>();

export function getIdempotentResult(requestId: string): Artifact | null {
  const entry = cache.get(requestId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(requestId);
    return null;
  }
  return entry.artifact;
}

export function setIdempotentResult(requestId: string, artifact: Artifact): void {
  const now = Date.now();

  // 清扫：每次写入时顺手删掉已过期的项（机会式清理，防止 Map 无限增长）
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }

  cache.set(requestId, { artifact, expiresAt: now + TTL_MS });

  // 上限：超了就淘汰最早写入的那条（Map 保持插入顺序，第一个 key 最旧）
  if (cache.size > MAX_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) cache.delete(oldestKey);
  }
}
