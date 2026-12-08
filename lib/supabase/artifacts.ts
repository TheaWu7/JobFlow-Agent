import type { Artifact } from "@/types/agent";
import { createAdminClient } from "@/lib/supabase/admin";
import { isSupabaseConfigured } from "@/lib/supabase/config";
import { historySummary } from "@/lib/historySummary";

// 后端落库：结果一生成就持久化到 artifacts（用 service_role，不依赖前端收没收到）。
// 这是「断网恢复」的关键——即使前端断网没收到结果，结果也已经安全落库了。
export async function persistArtifact(
  userId: string | null,
  artifact: Artifact,
  requestId: string
): Promise<void> {
  // 没配 Supabase / 没登录 / 没配 service_role → 跳过（本地 demo 模式）
  if (!isSupabaseConfigured() || !userId || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  // clarify 不入历史（和前端行为一致）
  if (artifact.type === "clarify") return;
  try {
    const supabase = createAdminClient();
    await supabase.from("artifacts").upsert({
      id: requestId,
      user_id: userId,
      task_type: artifact.type,
      title: artifact.title,
      summary: historySummary(artifact),
      artifact,
      created_at: new Date().toISOString()
    });
  } catch {
    // 落库失败不影响流式返回
  }
}
