-- 阶段 4：给 artifacts 加 update 策略，支持幂等 upsert（同 id 更新、不重复插入）
-- 在 Supabase Dashboard → SQL Editor → New query 里粘贴执行

-- upsert = insert + on conflict update，其中「update」这条路径需要 update 策略。
-- 之前只有 select/insert/delete，缺 update，所以补上。
-- 用 drop if exists + create 保证可重复执行（幂等），重跑不报错。
drop policy if exists "artifacts_update_own" on public.artifacts;
create policy "artifacts_update_own" on public.artifacts
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
