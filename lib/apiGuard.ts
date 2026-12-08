import type { User } from "@supabase/supabase-js";
import { requireUser } from "@/lib/supabase/requireUser";
import { getClientIp, rateLimit } from "@/lib/rateLimit";
import { record } from "@/lib/metrics";

export interface GuardResult {
  response: Response | null;
  user: User | null;
}

/**
 * 接口守门员：鉴权 + 限流。
 * - response 非 null → 用它直接拒绝（401 未登录 / 429 超限）。
 * - response 为 null → 放行，user 是当前登录用户（未配置 Supabase 时为 null）。
 */
export async function guardApi(request: Request): Promise<GuardResult> {
  const auth = await requireUser();
  if (auth.enforce && !auth.user) {
    record("api.unauthorized", { status: 401 }, "warn");
    return { response: Response.json({ error: "未登录" }, { status: 401 }), user: null };
  }

  const rateLimitKey = auth.user?.id ?? getClientIp(request);
  const limit = rateLimit(rateLimitKey);
  if (!limit.allowed) {
    record("api.rate_limited", { status: 429, message: `retryAfter ${limit.retryAfter}s` }, "warn");
    return {
      response: new Response("Too Many Requests", {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfter) }
      }),
      user: null
    };
  }

  return { response: null, user: auth.user };
}
