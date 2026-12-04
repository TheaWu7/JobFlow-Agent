import type { User } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/config";

export interface RequireUserResult {
  user: User | null;
  /** 是否强制登录。未配置 Supabase（本地 demo）时为 false，接口放行；配置了才为 true。 */
  enforce: boolean;
}

/**
 * 给接口做登录校验。
 * - 未配置 Supabase（两个 NEXT_PUBLIC_ 变量为空）→ `{ user: null, enforce: false }`：本地 demo 放行。
 * - 配置了 → `{ user, enforce: true }`：未登录时 user 为 null，调用方据此返回 401。
 */
export async function requireUser(): Promise<RequireUserResult> {
  if (!isSupabaseConfigured()) {
    return { user: null, enforce: false };
  }

  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return { user, enforce: true };
}
