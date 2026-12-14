"use client";

import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

// 反馈打分：用户对某条结果点 👍/👎。
// 幂等：同一用户对同一结果重复点，是 upsert 更新而不是追加（靠 (user_id, artifact_id) 唯一索引）。
export async function recordFeedback(
  artifactId: string,
  rating: "good" | "bad",
  reason?: string
): Promise<void> {
  // 本地 demo 没配 Supabase → 跳过（和 artifacts 读路径的兜底一致）
  if (!isSupabaseConfigured()) return;

  try {
    const supabase = createClient();
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) return; // 未登录 → 跳过（RLS 本来也会拦，这里早退省一次请求）

    // reason 可选：没填就不带这个字段，避免把已有原因覆盖成空
    const row: { user_id: string; artifact_id: string; rating: "good" | "bad"; reason?: string } = {
      user_id: user.id,
      artifact_id: artifactId,
      rating
    };
    if (reason) row.reason = reason;

    await supabase.from("feedback").upsert(row, { onConflict: "user_id,artifact_id" });
  } catch {
    // 反馈失败不影响主流程
  }
}

// 读回某条结果的反馈（用于切页回来恢复 👍/👎 和原因）。没有就返回 null。
export async function loadFeedback(
  artifactId: string
): Promise<{ rating: "good" | "bad"; reason: string | null } | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    const supabase = createClient();
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) return null;

    const { data, error } = await supabase
      .from("feedback")
      .select("rating, reason")
      .eq("user_id", user.id)
      .eq("artifact_id", artifactId)
      .maybeSingle();

    if (error || !data) return null;
    return { rating: data.rating as "good" | "bad", reason: data.reason ?? null };
  } catch {
    return null;
  }
}

// 批量读回多条结果的反馈（history 页一次查全部，避免逐条 N 次请求）。
// 返回 artifactId → rating 的映射，没有反馈的记录不出现。
export async function loadFeedbacks(
  artifactIds: string[]
): Promise<Record<string, "good" | "bad">> {
  if (!isSupabaseConfigured() || artifactIds.length === 0) return {};
  try {
    const supabase = createClient();
    const {
      data: { user }
    } = await supabase.auth.getUser();
    if (!user) return {};

    const { data, error } = await supabase
      .from("feedback")
      .select("artifact_id, rating")
      .eq("user_id", user.id)
      .in("artifact_id", artifactIds);

    if (error || !data) return {};
    return Object.fromEntries(
      data.map((row) => [row.artifact_id as string, row.rating as "good" | "bad"])
    );
  } catch {
    return {};
  }
}
