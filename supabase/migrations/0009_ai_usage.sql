-- 0009_ai_usage.sql — AI xarajati (persona, baholash, STT, TTS) har so'rov bo'yicha.
-- Narx serverda hisoblanadi (src/lib/aiCost.ts), mikro-dollarda saqlanadi.
-- Admin: daromad sahifasida yalpi marja (tushum − AI xarajati).

create table if not exists ai_usage (
  id            bigint generated always as identity primary key,
  created_at    timestamptz not null default now(),
  user_id       uuid references users (id) on delete set null,
  session_id    uuid references sessions (id) on delete set null,
  kind          text not null check (kind in ('persona', 'score', 'stt', 'tts', 'complete')),
  provider      text not null,
  model         text not null,
  input_tokens  int not null default 0,
  cached_tokens int not null default 0,
  output_tokens int not null default 0,
  audio_seconds numeric(10, 1) not null default 0,
  chars         int not null default 0,
  cost_micros   bigint not null default 0,
  latency_ms    int
);
create index if not exists ai_usage_time_idx on ai_usage (created_at);
create index if not exists ai_usage_user_idx on ai_usage (user_id, created_at);

alter table ai_usage enable row level security;
revoke all on ai_usage from anon, authenticated;
grant all on ai_usage to service_role;

create or replace function admin_ai_costs(p_from timestamptz, p_to timestamptz)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with u as (
    select * from ai_usage where created_at >= p_from and created_at < p_to
  ),
  days as (
    select d::date as day from generate_series(date_trunc('day', p_from), p_to - interval '1 second', interval '1 day') d
  )
  select jsonb_build_object(
    'totalMicros', (select coalesce(sum(cost_micros), 0) from u),
    'requests',    (select count(*) from u),
    'users',       (select count(distinct user_id) from u where user_id is not null),
    'trainings',   (select count(*) from sessions where started_at >= p_from and started_at < p_to),
    'byKind', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.micros desc) from (
      select kind as key, sum(cost_micros) as micros, count(*) as requests,
        sum(input_tokens) as input_tokens, sum(output_tokens) as output_tokens,
        sum(audio_seconds) as audio_seconds, sum(chars) as chars
      from u group by kind) x), '[]'::jsonb),
    'byModel', coalesce((select jsonb_agg(row_to_json(x)::jsonb order by x.micros desc) from (
      select provider || ' / ' || model as key, sum(cost_micros) as micros, count(*) as requests,
        round(avg(latency_ms)) as avg_latency_ms
      from u group by provider, model) x), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d.day, 'micros', coalesce(x.micros, 0)) order by d.day)
      from days d left join (select created_at::date as day, sum(cost_micros) as micros from u group by 1) x on x.day = d.day), '[]'::jsonb)
  );
$$;

revoke all on function admin_ai_costs(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function admin_ai_costs(timestamptz, timestamptz) to service_role;
