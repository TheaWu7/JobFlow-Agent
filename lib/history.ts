"use client";

import type { Artifact, HistoryRecord } from "@/types/agent";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/config";

const HISTORY_KEY = "interviewflow.history.v1";
const MAX_HISTORY = 30;

// 原本读 localStorage 的逻辑，改名为私有函数，作为兜底
export function loadLocalHistory(): HistoryRecord[] {
  if (typeof window === "undefined") {
    return [];
  }
  const raw = window.localStorage.getItem(HISTORY_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw) as HistoryRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// 把记录写入 localStorage（本地缓存）
function writeLocalHistory(records: HistoryRecord[]) {
  window.localStorage.setItem(HISTORY_KEY, JSON.stringify(records));
}

// 判断两批记录是否一致：记录不可变，按有序 id 列表比较即可
export function sameHistory(a: HistoryRecord[], b: HistoryRecord[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((record, index) => record.id === b[index].id);
}

// 按 id 合并两批记录：fresh（Supabase 真源）优先，local 里 fresh 没有的（刚写还没落库的）补在前面
function mergeById(fresh: HistoryRecord[], local: HistoryRecord[]): HistoryRecord[] {
  const ids = new Set(fresh.map((r) => r.id));
  const extra = local.filter((r) => !ids.has(r.id));
  return [...extra, ...fresh];
}

// 读路径：优先 Supabase，读不到（未配置/未登录/出错）退回 localStorage
export async function loadHistory(): Promise<HistoryRecord[]> {
  const local = loadLocalHistory();

  if (!isSupabaseConfigured()) {
    return local;
  }

  try {
    const supabase = createClient();

    const {
      data: { session }
    } = await supabase.auth.getSession();
    if (!session?.user) {
      return local;
    }

    const { data, error } = await supabase
      .from("artifacts")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(MAX_HISTORY);

    if (error || !data) {
      return local;
    }

    // 数据库的行 → 前端 HistoryRecord 的形状（列名映射）
    const fresh = data.map((row) => ({
      id: row.id,
      type: row.task_type,
      title: row.title,
      createdAt: row.created_at,
      summary: row.summary,
      artifact: row.artifact
    }));
    const merged = mergeById(fresh, local); // 按 id 合并，保留刚写还没落库的新记录
    writeLocalHistory(merged);
    return merged;
  } catch {
    return local;
  }
}

export function saveArtifactToHistory(
  artifact: Artifact,
  summary: string,
  requestId?: string
): void {
  const record: HistoryRecord = {
    id: requestId ?? crypto.randomUUID(), // 幂等：id 稳定为 requestId，重复保存不插重复行
    type: artifact.type,
    title: artifact.title,
    createdAt: new Date().toISOString(),
    summary,
    artifact
  };

  // 只写 localStorage（Supabase 由后端 persistArtifact 落库，单写避免竞态）
  const next = [record, ...loadLocalHistory().filter((r) => r.id !== record.id)].slice(0, MAX_HISTORY);
  writeLocalHistory(next);
  window.dispatchEvent(new Event("interviewflow-history-updated"));
}

// 重命名单条记录标题：本地 localStorage 立即更新，并尽力同步 Supabase 的 title 列。
// title 是唯一数据源（单一来源），JSON 面板里的 artifact.title 由显示层「展开覆盖」兜底，这里不再双写。
// 注意：不派发 history-updated 事件——History 页改名时已乐观更新，无需再触发全量刷新（避免多余的一次 GET artifacts 请求）。
export async function renameHistoryRecord(id: string, title: string): Promise<void> {
  const nextTitle = title.trim();
  if (!nextTitle) return;

  const records = loadLocalHistory();
  const target = records.find((r) => r.id === id);
  if (!target) return;

  const updated = records.map((r) =>
    r.id === id ? { ...r, title: nextTitle } : r
  );
  writeLocalHistory(updated);

  if (!isSupabaseConfigured()) {
    return;
  }
  try {
    const supabase = createClient();
    const {
      data: { session }
    } = await supabase.auth.getSession();
    if (!session?.user) {
      return;
    }
    // 只更新 title 列（唯一数据源），artifact 列不动
    await supabase.from("artifacts").update({ title: nextTitle }).eq("id", id);
  } catch {
    // 云端更新失败不影响本地结果
  }
}

// 删除单条记录：同步删 Supabase（已配置且已登录时）+ 本地 localStorage。
export async function deleteHistoryRecord(id: string): Promise<void> {
  // 先删本地缓存（无论云端是否可删，本地都要移除）
  writeLocalHistory(loadLocalHistory().filter((r) => r.id !== id));

  // 云端删除：未配置/未登录/出错时静默跳过（和读路径的兜底一致）
  if (!isSupabaseConfigured()) {
    window.dispatchEvent(new Event("interviewflow-history-updated"));
    return;
  }
  try {
    const supabase = createClient();
    const {
      data: { session }
    } = await supabase.auth.getSession();
    if (!session?.user) {
      window.dispatchEvent(new Event("interviewflow-history-updated"));
      return;
    }
    await supabase.from("artifacts").delete().eq("id", id);
  } catch {
    // 云端删除失败不影响本地结果
  }
  window.dispatchEvent(new Event("interviewflow-history-updated"));
}
