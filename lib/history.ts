"use client";

import type { Artifact, HistoryRecord } from "@/types/agent";
import { createClient } from "@/lib/supabase/client";

const HISTORY_KEY = "interviewflow.history.v1";
const MAX_HISTORY = 30;

// 判断 Supabase 是否已配置（两个 NEXT_PUBLIC 变量都非空才算配置好）
function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}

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
    writeLocalHistory(fresh); // 保持本地缓存最新
    return fresh;
  } catch {
    return local;
  }
}

export async function saveArtifactToHistory(artifact: Artifact, summary: string): Promise<void> {
  const record: HistoryRecord = {
    id: crypto.randomUUID(),
    type: artifact.type,
    title: artifact.title,
    createdAt: new Date().toISOString(),
    summary,
    artifact
  };

  // 先写 localStorage（兜底：未配置/未登录/离线也能用，并触发 UI 更新事件）
  const next = [record, ...loadLocalHistory()].slice(0, MAX_HISTORY);
  writeLocalHistory(next);
  window.dispatchEvent(new Event("interviewflow-history-updated"));

  // 再写 Supabase（配置了 + 登录了才写；失败静默，不影响本地展示）
  if (!isSupabaseConfigured()) return;
  try {
    const supabase = createClient();
    const {
      data: { session }
    } = await supabase.auth.getSession();
    if (!session?.user) return;

    await supabase.from("artifacts").insert({
      id: record.id,
      user_id: session.user.id,
      task_type: record.type,
      title: record.title,
      summary: record.summary,
      artifact: record.artifact,
      created_at: record.createdAt
    });
  } catch {
    // 写 Supabase 失败时，本地兜底已生效，无需额外处理
  }
}

export function clearHistory() {
  window.localStorage.removeItem(HISTORY_KEY);
  window.dispatchEvent(new Event("interviewflow-history-updated"));
}
