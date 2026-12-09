-- 阶段 5：质量评测，反馈打分表 feedback
-- 在 Supabase Dashboard → SQL Editor → New query 里粘贴执行

create table public.feedback (
  id uuid primary key default gen_random_uuid(),             -- 每条反馈的唯一 id
  user_id uuid not null references auth.users(id) on delete cascade, -- 谁点的
  artifact_id uuid not null,                                  -- 对哪条结果（= artifacts.id = requestId，软引用不建外键，避免落库失败拖累反馈）
  rating text not null check (rating in ('good','bad')),      -- 👍(good) 还是 👎(bad)
  reason text,                                                -- 简短原因（可选，点了之后再填）
  created_at timestamptz not null default now()               -- 什么时候点的
);

-- 唯一索引：同一个用户对同一条结果只能有一票（幂等：重复点 = 更新，不是追加）
create unique index feedback_user_artifact_idx
  on public.feedback (user_id, artifact_id);

-- 索引：按结果查它的所有反馈（5.3 闭环要按 artifact 聚合）
create index feedback_artifact_id_idx
  on public.feedback (artifact_id);

-- 行级安全：用户只能读写自己的反馈
alter table public.feedback enable row level security;
create policy "feedback_select_own" on public.feedback
  for select using (auth.uid() = user_id);
create policy "feedback_insert_own" on public.feedback
  for insert with check (auth.uid() = user_id);
create policy "feedback_update_own" on public.feedback
  for update using (auth.uid() = user_id);
