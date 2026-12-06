import { requireUser } from "@/lib/supabase/requireUser";
import { getClientIp, rateLimit } from "@/lib/rateLimit";
import { logger } from "@/lib/logger";

/**
 * 接口守门员：鉴权 + 限流。
 * - 返回 null → 放行，继续处理业务。
 * - 返回 Response → 用它直接拒绝（401 未登录 / 429 超限）。
 */
export async function guardApi(request: Request): Promise<Response | null> {
  const auth = await requireUser();
  if (auth.enforce && !auth.user) {
    logger.warn("api.unauthorized");
    return Response.json({ error: "未登录" }, { status: 401 });
  }

  const rateLimitKey = auth.user?.id ?? getClientIp(request);
  const limit = rateLimit(rateLimitKey);
  if (!limit.allowed) {
    logger.warn("api.rate_limited", { retryAfter: limit.retryAfter });
    return new Response("Too Many Requests", {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfter) }
    });
  }

  return null;
}
