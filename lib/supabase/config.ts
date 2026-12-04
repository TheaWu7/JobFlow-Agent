// 判断 Supabase 是否已配置（两个 NEXT_PUBLIC 变量都非空才算配置好）。
export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  );
}
