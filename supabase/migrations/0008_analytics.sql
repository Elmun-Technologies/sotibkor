-- 0008_analytics.sql — o'z analitikamiz (PostHog / GA / Yandex Metrika o'rniga).
--
-- Nima yig'iladi:
--   analytics_visitors  — har bir brauzer (anonim id, cookie `sk_aid`): birinchi
--                         va oxirgi tashrif manbasi (UTM, referrer, landing).
--   analytics_events    — sahifa ko'rish va mahsulot hodisalari (ro'yxatdan
--                         o'tish, mashq, dars, tarif ...). Nomlar ruxsat
--                         ro'yxatidan (src/lib/analytics/events.ts).
--   user_attribution    — ro'yxatdan o'tgan paytdagi manba surati (first/last touch).
--   payments            — to'lovlar (hozircha admin qo'lda kiritadi; Payme/Click
--                         webhook keyin shu jadvalga yozadi).
--   teams               — kompaniya ichidagi jamoalar (ish beruvchi paneli uchun).
--
-- Maxfiylik: IP manzil saqlanmaydi; User-Agent'dan faqat qurilma turi, brauzer
-- va OS oilasi olinadi; hodisa maydonlari serverda ruxsat ro'yxati bo'yicha
-- tozalanadi (email/telefon kesiladi). Brauzerdan to'g'ridan-to'g'ri kirish yo'q:
-- RLS yoqilgan, siyosat yo'q, anon/authenticated huquqlari olib tashlangan —
-- faqat server (service key) yozadi va o'qiydi. Saqlash muddati:
-- `select analytics_purge(interval '13 months')` (cron yoki qo'lda).

-- ── Kompaniya va jamoa ma'lumotlari ─────────────────────────────────
alter table orgs add column if not exists industry text;
alter table orgs add column if not exists size     text;   -- '1-10' | '11-50' | '51-200' | '200+'
alter table orgs add column if not exists website  text;

create table if not exists teams (
  id         uuid primary key default gen_random_uuid(),
  org_id     uuid not null references orgs (id) on delete cascade,
  name       text not null,
  lead_id    uuid references users (id) on delete set null,
  created_at timestamptz not null default now()
);
create unique index if not exists teams_org_name_uidx on teams (org_id, lower(name));

alter table users add column if not exists team_id uuid references teams (id) on delete set null;

-- ── Tashrifchilar ───────────────────────────────────────────────────
create table if not exists analytics_visitors (
  anon_id     text primary key check (anon_id ~ '^[A-Za-z0-9_-]{16,64}$'),
  user_id     uuid references users (id) on delete set null,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  -- birinchi tashrif (first touch) — hech qachon qayta yozilmaydi
  ft_source   text, ft_medium text, ft_campaign text, ft_content text, ft_term text,
  ft_referrer text, ft_landing text, ft_click text,
  -- oxirgi tashrif (last touch) — yangi manba kelganda yangilanadi
  lt_source   text, lt_medium text, lt_campaign text, lt_content text, lt_term text,
  lt_referrer text, lt_landing text, lt_click text, lt_at timestamptz,
  device      text,   -- 'mobile' | 'tablet' | 'desktop'
  browser     text,
  os          text,
  lang        text
);
create index if not exists analytics_visitors_first_seen_idx on analytics_visitors (first_seen);
create index if not exists analytics_visitors_user_idx on analytics_visitors (user_id) where user_id is not null;

-- ── Hodisalar ───────────────────────────────────────────────────────
create table if not exists analytics_events (
  id          bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  anon_id     text,
  user_id     uuid references users (id) on delete set null,
  name        text not null check (name ~ '^[a-z_]{2,40}$'),
  path        text,
  props       jsonb not null default '{}'::jsonb,
  -- hodisa paytidagi last-touch manba (kanal bo'yicha hisob uchun)
  source      text,
  medium      text,
  campaign    text
);
create index if not exists analytics_events_time_idx on analytics_events (occurred_at);
create index if not exists analytics_events_name_time_idx on analytics_events (name, occurred_at);
create index if not exists analytics_events_user_idx on analytics_events (user_id, occurred_at) where user_id is not null;
create index if not exists analytics_events_anon_idx on analytics_events (anon_id, occurred_at);

-- ── Ro'yxatdan o'tish paytidagi manba ───────────────────────────────
create table if not exists user_attribution (
  user_id     uuid primary key references users (id) on delete cascade,
  anon_id     text,
  signup_at   timestamptz not null default now(),
  ft_source   text, ft_medium text, ft_campaign text, ft_content text, ft_term text,
  ft_referrer text, ft_landing text,
  lt_source   text, lt_medium text, lt_campaign text, lt_content text, lt_term text,
  lt_referrer text, lt_landing text
);

-- ── To'lovlar ───────────────────────────────────────────────────────
create table if not exists payments (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid references users (id) on delete set null,
  org_id       uuid references orgs (id) on delete set null,
  company      text,                                  -- org bo'lmasa, kompaniya nomi
  plan         text not null,                          -- 'amaliyot' | 'profi' | 'solo' | 'b2b' ...
  amount_uzs   bigint not null check (amount_uzs >= 0),
  provider     text not null default 'manual',         -- 'manual' | 'payme' | 'click' | 'bank'
  status       text not null default 'paid' check (status in ('paid', 'refunded', 'failed', 'pending')),
  period_start date not null,
  period_end   date not null,
  paid_at      timestamptz not null default now(),
  external_id  text unique,
  note         text,
  created_by   uuid references users (id) on delete set null,
  created_at   timestamptz not null default now(),
  check (period_end > period_start)
);
create index if not exists payments_paid_at_idx on payments (paid_at);
create index if not exists payments_user_idx on payments (user_id);

-- ── RLS: faqat server ───────────────────────────────────────────────
alter table teams              enable row level security;
alter table analytics_visitors enable row level security;
alter table analytics_events   enable row level security;
alter table user_attribution   enable row level security;
alter table payments           enable row level security;
revoke all on teams, analytics_visitors, analytics_events, user_attribution, payments
  from anon, authenticated;

-- ── Yozish: bitta hodisa (tashrifchi + hodisa + ro'yxat manbasi) ────
-- p_touch: {"source","medium","campaign","content","term","referrer","landing","click"}
-- — faqat yangi tashrif boshlanganda (UTM yoki tashqi referrer bor) beriladi.
create or replace function analytics_ingest(
  p_anon    text,
  p_user    uuid,
  p_name    text,
  p_path    text,
  p_props   jsonb,
  p_touch   jsonb,
  p_device  text,
  p_browser text,
  p_os      text,
  p_lang    text
) returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_has_touch boolean := p_touch is not null and coalesce(p_touch->>'source', '') <> '';
  v public.analytics_visitors%rowtype;
begin
  insert into analytics_visitors as av (
    anon_id, user_id, device, browser, os, lang,
    ft_source, ft_medium, ft_campaign, ft_content, ft_term, ft_referrer, ft_landing, ft_click,
    lt_source, lt_medium, lt_campaign, lt_content, lt_term, lt_referrer, lt_landing, lt_click, lt_at
  ) values (
    p_anon, p_user, p_device, p_browser, p_os, p_lang,
    coalesce(p_touch->>'source', 'direct'), coalesce(p_touch->>'medium', '(none)'),
    p_touch->>'campaign', p_touch->>'content', p_touch->>'term',
    p_touch->>'referrer', coalesce(p_touch->>'landing', p_path), p_touch->>'click',
    coalesce(p_touch->>'source', 'direct'), coalesce(p_touch->>'medium', '(none)'),
    p_touch->>'campaign', p_touch->>'content', p_touch->>'term',
    p_touch->>'referrer', coalesce(p_touch->>'landing', p_path), p_touch->>'click', now()
  )
  on conflict (anon_id) do update set
    last_seen   = now(),
    user_id     = coalesce(excluded.user_id, av.user_id),
    device      = coalesce(excluded.device, av.device),
    browser     = coalesce(excluded.browser, av.browser),
    os          = coalesce(excluded.os, av.os),
    lang        = coalesce(av.lang, excluded.lang),
    lt_source   = case when v_has_touch then excluded.lt_source   else av.lt_source   end,
    lt_medium   = case when v_has_touch then excluded.lt_medium   else av.lt_medium   end,
    lt_campaign = case when v_has_touch then excluded.lt_campaign else av.lt_campaign end,
    lt_content  = case when v_has_touch then excluded.lt_content  else av.lt_content  end,
    lt_term     = case when v_has_touch then excluded.lt_term     else av.lt_term     end,
    lt_referrer = case when v_has_touch then excluded.lt_referrer else av.lt_referrer end,
    lt_landing  = case when v_has_touch then excluded.lt_landing  else av.lt_landing  end,
    lt_click    = case when v_has_touch then excluded.lt_click    else av.lt_click    end,
    lt_at       = case when v_has_touch then now()                else av.lt_at       end
  returning * into v;

  insert into analytics_events (anon_id, user_id, name, path, props, source, medium, campaign)
  values (p_anon, p_user, p_name, p_path, coalesce(p_props, '{}'::jsonb),
          v.lt_source, v.lt_medium, v.lt_campaign);

  -- Foydalanuvchi birinchi marta ko'rinsa — ro'yxatdan o'tish manbasini suratga olamiz.
  if p_user is not null then
    insert into user_attribution (
      user_id, anon_id,
      ft_source, ft_medium, ft_campaign, ft_content, ft_term, ft_referrer, ft_landing,
      lt_source, lt_medium, lt_campaign, lt_content, lt_term, lt_referrer, lt_landing
    ) values (
      p_user, p_anon,
      v.ft_source, v.ft_medium, v.ft_campaign, v.ft_content, v.ft_term, v.ft_referrer, v.ft_landing,
      v.lt_source, v.lt_medium, v.lt_campaign, v.lt_content, v.lt_term, v.lt_referrer, v.lt_landing
    ) on conflict (user_id) do nothing;
  end if;
end;
$$;

-- ── Eski hodisalarni tozalash ───────────────────────────────────────
create or replace function analytics_purge(p_older_than interval) returns bigint
language sql security invoker set search_path = public as $$
  with d as (
    delete from analytics_events where occurred_at < now() - p_older_than returning 1
  ) select count(*) from d;
$$;

-- ── O'qish: admin panel uchun bitta so'rovda hisobot ────────────────
-- p_model: 'first' (birinchi tashrif) | 'last' (oxirgi tashrif) — manbani qaysi
-- tashrifga bog'lash. Davr: [p_from, p_to).
create or replace function admin_analytics(p_from timestamptz, p_to timestamptz, p_model text default 'first')
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_last boolean := p_model = 'last';
  result jsonb;
begin
  with
  -- davrda birinchi marta kelgan tashrifchilar (voronka va manba kogortasi)
  vis as (
    select v.anon_id, v.user_id, v.first_seen, v.device, v.browser, v.os, v.lang,
      case when v_last then v.lt_source   else v.ft_source   end as source,
      case when v_last then v.lt_medium   else v.ft_medium   end as medium,
      case when v_last then v.lt_campaign else v.ft_campaign end as campaign,
      case when v_last then v.lt_content  else v.ft_content  end as content,
      case when v_last then v.lt_term     else v.ft_term     end as term,
      case when v_last then v.lt_referrer else v.ft_referrer end as referrer,
      case when v_last then v.lt_landing  else v.ft_landing  end as landing
    from analytics_visitors v
    where v.first_seen >= p_from and v.first_seen < p_to
  ),
  -- tashrifchi -> foydalanuvchi qadamlari (p_to gacha), oldindan yig'ilgan to'plamlar bilan
  trained_users as (
    select distinct user_id from sessions where user_id is not null and started_at < p_to
  ),
  lesson_users as (
    select distinct user_id from analytics_events
    where user_id is not null and name = 'lesson_passed' and occurred_at < p_to
  ),
  pay_users as (
    select user_id, sum(amount_uzs) as revenue from payments
    where user_id is not null and status = 'paid' and paid_at < p_to group by user_id
  ),
  steps as (
    select vis.*,
      vis.user_id is not null as signed_up,
      tu.user_id is not null as trained,
      lu.user_id is not null as lesson_passed,
      pu.user_id is not null as paid,
      coalesce(pu.revenue, 0) as revenue
    from vis
    left join trained_users tu on tu.user_id = vis.user_id
    left join lesson_users lu on lu.user_id = vis.user_id
    left join pay_users pu on pu.user_id = vis.user_id
  ),
  days as (
    select d::date as day from generate_series(date_trunc('day', p_from), p_to - interval '1 second', interval '1 day') d
  ),
  ev as (
    select * from analytics_events e where e.occurred_at >= p_from and e.occurred_at < p_to
  ),
  pay as (
    select p.*, coalesce(ua.ft_source, 'unknown') as ft_source, coalesce(ua.ft_medium, '') as ft_medium,
      coalesce(ua.lt_source, 'unknown') as lt_source, coalesce(ua.lt_medium, '') as lt_medium,
      coalesce(p.company, u.company) as company_name,
      (select s.soha from sessions s where s.user_id = p.user_id and s.soha is not null
        group by s.soha order by count(*) desc limit 1) as niche
    from payments p
    left join user_attribution ua on ua.user_id = p.user_id
    left join users u on u.id = p.user_id
    where p.status = 'paid' and p.paid_at >= p_from and p.paid_at < p_to
  ),
  months as (
    select m::date as month
    from generate_series(date_trunc('month', p_to - interval '11 months'), date_trunc('month', p_to - interval '1 second'), interval '1 month') m
  ),
  mrr as (
    -- har bir to'lov davri oylarga teng bo'linadi
    select mo.month,
      coalesce(sum(p.amount_uzs::numeric
        / greatest(1, round(extract(epoch from (p.period_end::timestamp - p.period_start::timestamp)) / 2629800.0))), 0)::bigint as mrr,
      count(distinct coalesce(p.user_id::text, p.company)) as payers
    from months mo
    left join payments p on p.status = 'paid'
      and p.period_start < (mo.month + interval '1 month') and p.period_end > mo.month
    group by mo.month
  ),
  cohorts as (
    select date_trunc('week', u.created_at)::date as week, u.id
    from users u
    where u.created_at >= date_trunc('week', p_to - interval '8 weeks') and u.created_at < p_to
  ),
  activity as (
    select s.user_id, date_trunc('week', s.started_at)::date as week from sessions s where s.started_at < p_to
    union
    select e.user_id, date_trunc('week', e.occurred_at)::date from analytics_events e
      where e.user_id is not null and e.occurred_at < p_to and e.name <> 'page_view'
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to, 'model', case when v_last then 'last' else 'first' end),
    'totals', jsonb_build_object(
      'visitors',      (select count(*) from vis),
      'signups',       (select count(*) from users u where u.created_at >= p_from and u.created_at < p_to),
      'activeUsers',   (select count(distinct user_id) from (
                          select user_id from sessions where started_at >= p_from and started_at < p_to
                          union select user_id from ev where user_id is not null) a),
      'trainings',     (select count(*) from sessions s where s.started_at >= p_from and s.started_at < p_to),
      'avgScore',      (select round(avg(sc.total)) from scores sc join sessions s on s.id = sc.session_id
                          where s.started_at >= p_from and s.started_at < p_to),
      'pageViews',     (select count(*) from ev where name = 'page_view'),
      'revenue',       (select coalesce(sum(amount_uzs), 0) from pay),
      'payments',      (select count(*) from pay),
      'payers',        (select count(distinct coalesce(user_id::text, company_name)) from pay),
      'totalUsers',    (select count(*) from users u where u.created_at < p_to),
      'companies',     (select count(distinct lower(trim(u.company))) from users u
                          where u.company is not null and trim(u.company) <> '' and u.created_at < p_to)
    ),
    'funnel', jsonb_build_object(
      'visitors',     (select count(*) from steps),
      'signedUp',     (select count(*) from steps where signed_up),
      'trained',      (select count(*) from steps where trained),
      'lessonPassed', (select count(*) from steps where lesson_passed),
      'paid',         (select count(*) from steps where paid)
    ),
    'daily', coalesce((
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'visitors',  coalesce(dv.n, 0),
        'signups',   coalesce(du.n, 0),
        'trainings', coalesce(ds.n, 0),
        'revenue',   coalesce(dp.n, 0)
      ) order by d.day)
      from days d
      left join (select first_seen::date as day, count(*) as n from vis group by 1) dv on dv.day = d.day
      left join (select created_at::date as day, count(*) as n from users
                 where created_at >= p_from and created_at < p_to group by 1) du on du.day = d.day
      left join (select started_at::date as day, count(*) as n from sessions
                 where started_at >= p_from and started_at < p_to group by 1) ds on ds.day = d.day
      left join (select paid_at::date as day, sum(amount_uzs) as n from pay group by 1) dp on dp.day = d.day
    ), '[]'::jsonb),
    'sources', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb order by x.visitors desc) from (
        select coalesce(source, 'direct') as source, coalesce(medium, '(none)') as medium,
          coalesce(campaign, '') as campaign, coalesce(content, '') as content, coalesce(term, '') as term,
          count(*) as visitors,
          count(*) filter (where signed_up) as signups,
          count(*) filter (where trained) as trained,
          count(*) filter (where paid) as payers,
          coalesce(sum(revenue), 0) as revenue
        from steps group by 1, 2, 3, 4, 5 order by visitors desc limit 500
      ) x), '[]'::jsonb),
    'referrers', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select referrer, count(*) as visitors, count(*) filter (where signed_up) as signups
        from steps where referrer is not null and referrer <> ''
        group by referrer order by visitors desc limit 30) x), '[]'::jsonb),
    'landings', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(landing, '/') as path, count(*) as visitors,
          count(*) filter (where signed_up) as signups
        from steps group by 1 order by visitors desc limit 30) x), '[]'::jsonb),
    'devices', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(device, 'unknown') as key, count(*) as visitors,
          count(*) filter (where signed_up) as signups
        from steps group by 1 order by visitors desc) x), '[]'::jsonb),
    'browsers', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(browser, 'unknown') as key, count(*) as visitors
        from steps group by 1 order by visitors desc limit 10) x), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select name, count(*) as count, count(distinct coalesce(user_id::text, anon_id)) as people
        from ev group by name order by count desc) x), '[]'::jsonb),
    'pages', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select path, count(*) as views, count(distinct anon_id) as people
        from ev where name = 'page_view' and path is not null
        group by path order by views desc limit 50) x), '[]'::jsonb),
    'niches', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(s.soha, 'boshqa') as key, count(*) as trainings,
          count(distinct s.user_id) as people,
          count(*) filter (where s.status = 'finished') as finished,
          round(avg(sc.total)) as avg_score
        from sessions s left join scores sc on sc.session_id = s.id
        where s.started_at >= p_from and s.started_at < p_to
        group by 1 order by trainings desc) x), '[]'::jsonb),
    'scenarioNiches', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(props->>'niche', 'custom') as key, count(*) as count,
          count(distinct coalesce(user_id::text, anon_id)) as people
        from ev where name in ('training_started', 'scenario_created', 'niche_selected')
          and props ? 'niche'
        group by 1 order by count desc limit 100) x), '[]'::jsonb),
    'personas', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(s.persona, 'boshqa') as key, count(*) as trainings, round(avg(sc.total)) as avg_score
        from sessions s left join scores sc on sc.session_id = s.id
        where s.started_at >= p_from and s.started_at < p_to
        group by 1 order by trainings desc) x), '[]'::jsonb),
    'lessons', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb) from (
        select props->>'lesson' as key,
          count(distinct coalesce(user_id::text, anon_id)) filter (where name = 'lesson_opened') as opened,
          count(distinct coalesce(user_id::text, anon_id)) filter (where name = 'quiz_passed') as quiz_passed,
          count(distinct coalesce(user_id::text, anon_id)) filter (where name = 'lesson_passed') as passed
        from ev where name in ('lesson_opened', 'quiz_passed', 'lesson_passed') and props ? 'lesson'
        group by 1 order by opened desc) x), '[]'::jsonb),
    'revenue', jsonb_build_object(
      'byPlan', coalesce((select jsonb_agg(row_to_json(x)::jsonb) from (
        select plan as key, sum(amount_uzs) as revenue, count(*) as payments,
          count(distinct coalesce(user_id::text, company_name)) as payers
        from pay group by plan order by revenue desc) x), '[]'::jsonb),
      'bySource', coalesce((select jsonb_agg(row_to_json(x)::jsonb) from (
        select case when v_last then lt_source else ft_source end as key,
          case when v_last then lt_medium else ft_medium end as medium,
          sum(amount_uzs) as revenue, count(*) as payments
        from pay group by 1, 2 order by revenue desc) x), '[]'::jsonb),
      'byNiche', coalesce((select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(niche, 'boshqa') as key, sum(amount_uzs) as revenue, count(*) as payments
        from pay group by 1 order by revenue desc) x), '[]'::jsonb),
      'byProvider', coalesce((select jsonb_agg(row_to_json(x)::jsonb) from (
        select provider as key, sum(amount_uzs) as revenue, count(*) as payments
        from pay group by 1 order by revenue desc) x), '[]'::jsonb),
      'byCompany', coalesce((select jsonb_agg(row_to_json(x)::jsonb) from (
        select coalesce(company_name, '—') as key, sum(amount_uzs) as revenue, count(*) as payments
        from pay group by 1 order by revenue desc limit 20) x), '[]'::jsonb),
      'mrr', coalesce((select jsonb_agg(jsonb_build_object('month', month, 'mrr', mrr, 'payers', payers)
        order by month) from mrr), '[]'::jsonb)
    ),
    'retention', coalesce((
      select jsonb_agg(row_to_json(x)::jsonb order by x.week) from (
        select c.week, count(*) as size,
          (select jsonb_agg((
              select count(distinct c2.id) from cohorts c2
              where c2.week = c.week
                and exists (select 1 from activity a where a.user_id = c2.id and a.week = c.week + k * 7)
            ) order by k)
           from generate_series(0, 7) k
           where c.week + k * 7 <= p_to::date) as weeks
        from cohorts c group by c.week) x), '[]'::jsonb)
  ) into result;

  return result;
end;
$$;

-- Foydalanuvchilar ro'yxati (admin). p_search: ism/email/kompaniya bo'yicha.
create or replace function admin_users(p_search text default null, p_limit int default 50, p_offset int default 0)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with base as (
    select u.*,
      (select count(*) from sessions s where s.user_id = u.id) as trainings,
      (select round(avg(sc.total)) from scores sc join sessions s on s.id = sc.session_id where s.user_id = u.id) as avg_score,
      (select max(s.started_at) from sessions s where s.user_id = u.id) as last_training,
      (select s.soha from sessions s where s.user_id = u.id and s.soha is not null
        group by s.soha order by count(*) desc limit 1) as top_niche,
      (select coalesce(sum(p.amount_uzs), 0) from payments p where p.user_id = u.id and p.status = 'paid') as revenue,
      (select p.plan from payments p where p.user_id = u.id and p.status = 'paid'
        and p.period_end >= current_date order by p.period_end desc limit 1) as active_plan,
      ua.ft_source, ua.ft_medium, ua.ft_campaign, ua.lt_source, ua.lt_medium
    from users u
    left join user_attribution ua on ua.user_id = u.id
    where p_search is null or p_search = ''
      or u.full_name ilike '%' || p_search || '%'
      or u.email ilike '%' || p_search || '%'
      or u.company ilike '%' || p_search || '%'
  )
  select jsonb_build_object(
    'total', (select count(*) from base),
    'rows', coalesce((select jsonb_agg(jsonb_build_object(
      'id', id, 'name', full_name, 'email', email, 'role', role,
      'company', company, 'team', team_name, 'createdAt', created_at,
      'lastActive', greatest(last_active::timestamptz, last_training),
      'trainings', trainings, 'avgScore', avg_score, 'level', level, 'xp', xp,
      'topNiche', top_niche, 'revenue', revenue, 'plan', coalesce(active_plan, 'bepul'),
      'source', ft_source, 'medium', ft_medium, 'campaign', ft_campaign,
      'lastSource', lt_source, 'lastMedium', lt_medium,
      'hasProduct', product is not null and product <> '', 'spheres', spheres
    ) order by created_at desc) from (
      select * from base order by created_at desc limit greatest(1, least(p_limit, 200)) offset greatest(0, p_offset)
    ) b), '[]'::jsonb)
  );
$$;

-- Kompaniyalar va jamoalar (admin). Kompaniya = orgs yoki users.company (normallashgan).
create or replace function admin_companies()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  with u as (
    select u.*, coalesce(o.name, nullif(trim(u.company), '')) as company_name
    from users u left join orgs o on o.id = u.org_id
  ),
  c as (
    select lower(company_name) as key, min(company_name) as name,
      count(*) as members,
      count(*) filter (where role in ('rop', 'boshliq')) as leads,
      count(distinct lower(team_name)) filter (where team_name is not null and team_name <> '') as teams,
      min(created_at) as first_seen,
      array_agg(id) as ids
    from u where company_name is not null
    group by lower(company_name)
  )
  select jsonb_build_object(
    'companies', coalesce((select jsonb_agg(jsonb_build_object(
      'key', c.key, 'name', c.name, 'members', c.members, 'leads', c.leads, 'teams', c.teams,
      'firstSeen', c.first_seen,
      'trainings30d', (select count(*) from sessions s where s.user_id = any(c.ids) and s.started_at > now() - interval '30 days'),
      'activeMembers30d', (select count(distinct s.user_id) from sessions s where s.user_id = any(c.ids) and s.started_at > now() - interval '30 days'),
      'avgScore', (select round(avg(sc.total)) from scores sc join sessions s on s.id = sc.session_id where s.user_id = any(c.ids)),
      'revenue', (select coalesce(sum(p.amount_uzs), 0) from payments p where p.status = 'paid'
                   and (p.user_id = any(c.ids) or lower(p.company) = c.key)),
      'source', (select ua.ft_source from user_attribution ua where ua.user_id = any(c.ids)
                   order by ua.signup_at limit 1)
    ) order by c.members desc) from c), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(row_to_json(t)::jsonb order by t.members desc) from (
      select min(company_name) as company, min(team_name) as team, count(*) as members,
        (select count(*) from sessions s where s.user_id = any(array_agg(u.id)) and s.started_at > now() - interval '30 days') as trainings30d,
        (select round(avg(sc.total)) from scores sc join sessions s on s.id = sc.session_id where s.user_id = any(array_agg(u.id))) as avg_score
      from u where company_name is not null and team_name is not null and trim(team_name) <> ''
      group by lower(company_name), lower(team_name)) t), '[]'::jsonb),
    'completeness', jsonb_build_object(
      'users',       (select count(*) from users),
      'withCompany', (select count(*) from users where company is not null and trim(company) <> ''),
      'withTeam',    (select count(*) from users where team_name is not null and trim(team_name) <> ''),
      'withProduct', (select count(*) from users where product is not null and trim(product) <> ''),
      'withSpheres', (select count(*) from users where cardinality(spheres) > 0),
      'withSource',  (select count(*) from user_attribution),
      'onboarded',   (select count(*) from users where onboarded)
    )
  );
$$;

revoke all on function analytics_ingest(text, uuid, text, text, jsonb, jsonb, text, text, text, text) from public, anon, authenticated;
revoke all on function analytics_purge(interval) from public, anon, authenticated;
revoke all on function admin_analytics(timestamptz, timestamptz, text) from public, anon, authenticated;
revoke all on function admin_users(text, int, int) from public, anon, authenticated;
revoke all on function admin_companies() from public, anon, authenticated;

grant execute on function analytics_ingest(text, uuid, text, text, jsonb, jsonb, text, text, text, text) to service_role;
grant execute on function analytics_purge(interval) to service_role;
grant execute on function admin_analytics(timestamptz, timestamptz, text) to service_role;
grant execute on function admin_users(text, int, int) to service_role;
grant execute on function admin_companies() to service_role;
grant all on teams, analytics_visitors, analytics_events, user_attribution, payments to service_role;
