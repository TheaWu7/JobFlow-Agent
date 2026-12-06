import { createClient } from "@supabase/supabase-js";

// 服务端专用客户端：用 service_role（管理员权限，绕过 RLS）。
// 只能用在服务端（route handler / server 代码），绝不能进客户端或 NEXT_PUBLIC_ 变量。
export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } }
  );
}
