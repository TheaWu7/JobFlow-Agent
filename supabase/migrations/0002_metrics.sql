-- 阶段 3：可观测性，指标落库表 request_metrics
-- 在 Supabase Dashboard → SQL Editor → New query 里粘贴执行

create table public.request_metrics (
  id uuid primary key default gen_random_uuid(),      -- 每条指标的唯一 id
  endpoint text not null,                              -- chat / classify / api
  event text not null,                                 -- request / done / error / unauthorized / rate_limited ...
  task text,                                           -- resume / interview / ...（可为空）
  demo_mode boolean not null default false,            -- 是否 demo（demo 的延迟/成本是假的，要能区分）
  duration_ms integer,                                 -- 延迟（毫秒）
  status integer,                                      -- 200 / 401 / 429 / 500
  message text,                                        -- 错误信息（出错时）
  created_at timestamptz not null default now()        -- 记录时间
);

-- 索引：让"按时间查最近 / 聚合"更快
create index request_metrics_created_at_idx
  on public.request_metrics (created_at desc);

-- 开启行级安全，但故意不给任何用户 policy：
-- 指标是服务端用 service_role 写的，普通用户（anon/authenticated）既不能读也不能写。
-- 想看数据用 Table Editor（管理员视角，天然绕过 RLS）。
alter table public.request_metrics enable row level security;
