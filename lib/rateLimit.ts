// 内存固定窗口限流：同一 key 在窗口内最多 LIMIT 次。
// 局限（内存版）：进程重启清零、多实例不共享——生产应换 Redis（阶段 6 只讲）。
const WINDOW_MS = 60_000;
const LIMIT = 10;

interface Bucket {
  count: number;  // 计数
  resetAt: number;  // 窗口重置时间
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;  // 是否允许
  remaining: number;  // 剩余次数
  retryAfter: number;  // 重试时间
}

export function rateLimit(key: string): RateLimitResult {
  const now = Date.now();
  const bucket = buckets.get(key);

  // 没有记录，或上一个窗口已过期 → 开新窗口
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + WINDOW_MS });
    return { allowed: true, remaining: LIMIT - 1, retryAfter: 0 };
  }

  // 窗口内已达上限 → 拒绝
  if (bucket.count >= LIMIT) {
    return { allowed: false, remaining: 0, retryAfter: Math.ceil((bucket.resetAt - now) / 1000) };
  }

  // 窗口内未达上限 → 计数 +1
  bucket.count += 1;
  return { allowed: true, remaining: LIMIT - bucket.count, retryAfter: 0 };
}

// 从请求头取客户端 IP：Vercel/反向代理会注入 x-forwarded-for；本地取不到退回 "local"。
export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") ?? "local";
}
