-- ============================================================
-- 指标查询集：request_metrics 表的常用分析查询
-- 用法：Supabase → SQL Editor 粘贴运行；建议每条存成 snippet
-- 思路：先跑一遍记「基线」，之后每次改 prompt / 逻辑重跑对比
-- ============================================================


-- ① 成功率（可靠性故事）
-- 回答：「我的接口成功率高不高」
-- count(*) filter (where ...) = 只数满足条件的行（Postgres 特有语法）
select
  endpoint,
  count(*) as total,
  count(*) filter (where status = 200) as ok,
  round(100.0 * count(*) filter (where status = 200) / count(*), 1) as success_rate
from request_metrics
where event in ('chat.done', 'classify.done')
group by endpoint;


-- ② 平均延迟，按 task + 真假分（性能故事，最重要）
-- 回答：「每个任务平均多慢；真实调用 vs demo 差多少」
-- demo_mode 区分真假：demo 的延迟是假的（8ms 逐字），要过滤掉
select
  task,
  demo_mode,
  count(*) as calls,
  round(avg(duration_ms)) as avg_ms
from request_metrics
where event = 'chat.done'
group by task, demo_mode
order by avg_ms desc;


-- ③ 错误分布（排查故事）
-- 回答：「都出了哪些错、各几次」
-- ilike '%error%' = 模糊匹配所有带 error 的事件（不区分大小写）
select event, message, count(*)
from request_metrics
where event ilike '%error%'
   or event in ('api.unauthorized', 'api.rate_limited')
group by event, message;


-- ④ 安全事件（防护故事）
-- 回答：「401 / 429 各触发了几次（防护在起作用吗）」
select event, count(*)
from request_metrics
where event in ('api.unauthorized', 'api.rate_limited')
group by event;


-- ⑤ 最慢的 N 次（优化目标）
-- 回答：「哪些请求最慢，该从哪里优化」
select task, duration_ms, created_at
from request_metrics
where event = 'chat.done' and demo_mode = false
order by duration_ms desc
limit 10;


-- ⑥ 按天趋势（累计 / 趋势故事）
-- 回答：「我每天调了多少次、平均延迟怎么变（攒数据看趋势）」
select
  date_trunc('day', created_at) as day,
  count(*) as calls,
  round(avg(duration_ms)) as avg_ms
from request_metrics
where event = 'chat.done' and demo_mode = false
group by day
order by day;
