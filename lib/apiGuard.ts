import { requireUser } from "@/lib/supabase/requireUser";
import { getClientIp, rateLimit } from "@/lib/rateLimit";
import { record } from "@/lib/metrics";

/**
 * 接口守门员：鉴权 + 限流。
 * - 返回 null → 放行，继续处理业务。
 * - 返回 Response → 用它直接拒绝（401 未登录 / 429 超限）。
 */
export async function guardApi(request: Request): Promise<Response | null> {
  const auth = await requireUser();
  if (auth.enforce && !auth.user) {
    record("api.unauthorized", { status: 401 }, "warn");
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  const rateLimitKey = auth.user?.id ?? getClientIp(request);
  const limit = rateLimit(rateLimitKey);
  if (!limit.allowed) {
    record("api.rate_limited", { status: 429, message: `retryAfter ${limit.retryAfter}s` }, "warn");
    return new Response("Too Many Requests", {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) }
    });
  }

  return null;
}
