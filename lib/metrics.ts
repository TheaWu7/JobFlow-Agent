import { logger } from "@/lib/logger";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { createAdminClient } from "@/lib/supabase/admin";

// 指标双出口：console（实时调试）+ request_metrics 表（持久量化）。
export function record(
  event: string,
  data: Record<string, unknown> = {},
  level: "info" | "warn" | "error" = "info"
) {
  if (level === "error") logger.error(event, data);
  else if (level === "warn") logger.warn(event, data);
  else logger.info(event, data);

  void insertMetric(event, data);
}

async function insertMetric(event: string, data: Record<string, unknown>) {
  // 没配 Supabase 或没配 service_role → 跳过（本地 demo 只打日志，不落库）
  if (!isSupabaseConfigured() || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  try {
    const supabase = createAdminClient();
    await supabase.from("request_metrics").insert({
      endpoint: endpointOf(event),
      event,
      task: (data.task as string | undefined) ?? null,
      demo_mode: (data.demoMode as boolean | undefined) ?? false,
      duration_ms: (data.duration_ms as number | undefined) ?? null,
      status: (data.status as number | undefined) ?? null,
      message: (data.message as string | undefined) ?? null
    });
  } catch {
    // 落库失败不影响请求本身
  }
}

// "chat.done" → "chat"
function endpointOf(event: string): string {
  return event.split(".")[0];
}
