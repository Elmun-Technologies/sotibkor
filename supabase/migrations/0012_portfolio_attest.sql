-- 0012_portfolio_attest.sql — sotuvchi savdo raqamlarini ish beruvchi tasdiqlashi.
-- Kompaniya rahbari (org_role owner/manager) o'z xodimining portfoliodagi savdo
-- raqamlarini tasdiqlaydi. Raqamlarning nusxasi saqlanadi: sotuvchi keyin
-- raqamni o'zgartirsa, tasdiq ochiq sahifada ko'rinmaydi (eskirgan bo'ladi).

create table if not exists portfolio_attestations (
  user_id     uuid primary key references users (id) on delete cascade,
  org_id      uuid references orgs (id) on delete set null,
  org_name    text not null,
  attested_by uuid references users (id) on delete set null,
  deals       int,
  customers   int,
  period      text not null default '',
  attested_at timestamptz not null default now()
);

alter table portfolio_attestations enable row level security;
revoke all on portfolio_attestations from anon, authenticated;
grant all on portfolio_attestations to service_role;

create or replace function org_attest_sales(p_actor uuid, p_member uuid) returns jsonb
language plpgsql as $$
declare v_org uuid; v_stats jsonb; v_row portfolio_attestations;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  if p_member = p_actor then raise exception 'cannot_self_attest'; end if;
  if not exists (select 1 from users where id = p_member and org_id = v_org) then raise exception 'not_member'; end if;
  select sales_stats into v_stats from portfolios where user_id = p_member;
  if v_stats is null or (jsonb_typeof(v_stats->'deals') is distinct from 'number'
                         and jsonb_typeof(v_stats->'customers') is distinct from 'number') then
    raise exception 'no_sales';
  end if;
  insert into portfolio_attestations (user_id, org_id, org_name, attested_by, deals, customers, period, attested_at)
  values (p_member, v_org, (select name from orgs where id = v_org), p_actor,
          case when jsonb_typeof(v_stats->'deals') = 'number' then (v_stats->>'deals')::int end,
          case when jsonb_typeof(v_stats->'customers') = 'number' then (v_stats->>'customers')::int end,
          coalesce(v_stats->>'period', ''), now())
  on conflict (user_id) do update set org_id = excluded.org_id, org_name = excluded.org_name,
    attested_by = excluded.attested_by, deals = excluded.deals, customers = excluded.customers,
    period = excluded.period, attested_at = excluded.attested_at
  returning * into v_row;
  return to_jsonb(v_row);
end $$;

create or replace function org_attest_revoke(p_actor uuid, p_member uuid) returns boolean
language plpgsql as $$
declare v_org uuid;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  delete from portfolio_attestations where user_id = p_member and org_id = v_org;
  return found;
end $$;

-- Panel uchun: kompaniya xodimlarining savdo raqamlari va tasdiq holati.
create or replace function org_member_sales(p_actor uuid) returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'userId', u.id,
    'deals', case when jsonb_typeof(p.sales_stats->'deals') = 'number' then (p.sales_stats->>'deals')::int end,
    'customers', case when jsonb_typeof(p.sales_stats->'customers') = 'number' then (p.sales_stats->>'customers')::int end,
    'period', coalesce(p.sales_stats->>'period', ''),
    'attestedAt', a.attested_at,
    'attestedCurrent', a.user_id is not null and a.org_id = u.org_id
      and a.deals is not distinct from case when jsonb_typeof(p.sales_stats->'deals') = 'number' then (p.sales_stats->>'deals')::int end
      and a.customers is not distinct from case when jsonb_typeof(p.sales_stats->'customers') = 'number' then (p.sales_stats->>'customers')::int end
      and a.period = coalesce(p.sales_stats->>'period', '')
  )), '[]'::jsonb)
  from users u
  join portfolios p on p.user_id = u.id
  left join portfolio_attestations a on a.user_id = u.id
  where u.org_id = org_manager_org(p_actor)
    and (jsonb_typeof(p.sales_stats->'deals') = 'number' or jsonb_typeof(p.sales_stats->'customers') = 'number');
$$;

revoke all on function org_attest_sales(uuid, uuid), org_attest_revoke(uuid, uuid), org_member_sales(uuid)
  from public, anon, authenticated;
grant execute on function org_attest_sales(uuid, uuid), org_attest_revoke(uuid, uuid), org_member_sales(uuid)
  to service_role;
