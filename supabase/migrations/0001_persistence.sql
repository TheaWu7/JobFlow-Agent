-- 阶段 1：历史记录持久化，第一张表 artifacts
-- 在 Supabase Dashboard → SQL Editor → New query 里粘贴执行

create table public.artifacts (
  id uuid primary key default gen_random_uuid(),              -- 每条记录的唯一 id
  user_id uuid not null references auth.users(id) on delete cascade, -- 属于哪个用户
  task_type text not null check (task_type in ('resume','interview','review')), -- 任务类型
  title text not null,                                        -- 结果标题
  summary text not null default '',                           -- 一句话摘要
  artifact jsonb not null,                                    -- 完整结构化结果（JSON）
  created_at timestamptz not null default now()               -- 创建时间
);

-- 索引：让"按用户查最近的历史"更快
create index artifacts_user_id_created_at_idx
  on public.artifacts (user_id, created_at desc);

-- 开启行级安全（RLS）
alter table public.artifacts enable row level security;

-- 三条策略：只能操作自己的数据
create policy "artifacts_select_own" on public.artifacts
  for select using (auth.uid() = user_id);
create policy "artifacts_insert_own" on public.artifacts
  for insert with check (auth.uid() = user_id);
create policy "artifacts_delete_own" on public.artifacts
  for delete using (auth.uid() = user_id);
