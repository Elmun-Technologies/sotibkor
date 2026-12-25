-- 0011_employer.sql — ish beruvchi paneli: kompaniya, taklif havolasi, xodim natijalari.
-- Xodim taklif havolasi orqali o'zi qo'shiladi (rozilik sahifasida nimalar
-- ko'rinishi yozilgan): ish beruvchi faqat ball, mashq soni, faollik va zaif
-- nuqtani ko'radi, suhbat matnlarini ko'rmaydi.
-- Hamma funksiya service_role orqali, ilova sessiyadan olingan user id bilan chaqiradi.

create table if not exists org_invites (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references orgs (id) on delete cascade,
  team_id     uuid references teams (id) on delete set null,
  code        text not null unique check (code ~ '^[A-Za-z0-9]{10,32}$'),
  created_by  uuid references users (id) on delete set null,
  max_uses    int not null default 50 check (max_uses between 1 and 1000),
  uses        int not null default 0,
  revoked     boolean not null default false,
  expires_at  timestamptz not null default now() + interval '30 days',
  created_at  timestamptz not null default now()
);
create index if not exists org_invites_org_idx on org_invites (org_id);
alter table users add column if not exists org_joined_at timestamptz;
-- Kompaniyadagi huquq alohida ustunda: users.role'ni foydalanuvchi o'zi o'zgartira
-- oladi (0006), org_role'ga esa faqat server yozadi.
alter table users add column if not exists org_role text
  check (org_role is null or org_role in ('owner', 'manager', 'member'));

alter table org_invites enable row level security;
revoke all on org_invites from anon, authenticated;
grant all on org_invites to service_role;

-- Boshqaruvchi: kompaniya egasi yoki egasi tayinlagan menejer (org_role).
create or replace function org_manager_org(p_user uuid) returns uuid
language sql stable as $$
  select u.org_id from users u join orgs o on o.id = u.org_id
  where u.id = p_user and (o.owner_id = u.id or u.org_role in ('owner', 'manager'));
$$;

create or replace function org_create(p_user uuid, p_name text, p_industry text, p_size text)
returns uuid language plpgsql as $$
declare v_org uuid; v_cur uuid;
begin
  select org_id into v_cur from users where id = p_user for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_cur is not null then raise exception 'already_in_org'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'invalid_name'; end if;
  insert into orgs (name, owner_id, industry, size)
    values (left(btrim(p_name), 120), p_user, nullif(left(btrim(coalesce(p_industry, '')), 80), ''),
            nullif(left(btrim(coalesce(p_size, '')), 20), ''))
    returning id into v_org;
  update users set org_id = v_org, role = 'rop', org_role = 'owner', org_joined_at = now(),
         company = coalesce(company, left(btrim(p_name), 120))
   where id = p_user;
  return v_org;
end $$;

create or replace function org_invite_create(p_actor uuid, p_code text, p_team uuid, p_max_uses int, p_days int)
returns jsonb language plpgsql as $$
declare v_org uuid; v_row org_invites;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  if p_team is not null and not exists (select 1 from teams where id = p_team and org_id = v_org) then
    raise exception 'invalid_team';
  end if;
  if (select count(*) from org_invites where org_id = v_org and not revoked and expires_at > now()) >= 20 then
    raise exception 'too_many_invites';
  end if;
  insert into org_invites (org_id, team_id, code, created_by, max_uses, expires_at)
    values (v_org, p_team, p_code, p_actor, greatest(1, least(coalesce(p_max_uses, 50), 1000)),
            now() + make_interval(days => greatest(1, least(coalesce(p_days, 30), 90))))
    returning * into v_row;
  return to_jsonb(v_row);
end $$;

create or replace function org_invite_revoke(p_actor uuid, p_invite uuid) returns boolean
language plpgsql as $$
declare v_org uuid;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  update org_invites set revoked = true where id = p_invite and org_id = v_org;
  return found;
end $$;

-- Ochiq ko'rinish (taklif sahifasi): faqat kompaniya nomi va jamoa.
create or replace function org_invite_preview(p_code text) returns jsonb
language sql stable as $$
  select jsonb_build_object('org', o.name, 'team', t.name, 'industry', o.industry)
  from org_invites i join orgs o on o.id = i.org_id left join teams t on t.id = i.team_id
  where i.code = p_code and not i.revoked and i.expires_at > now() and i.uses < i.max_uses;
$$;

create or replace function org_join(p_user uuid, p_code text) returns jsonb
language plpgsql as $$
declare v_inv org_invites; v_cur uuid;
begin
  select * into v_inv from org_invites where code = p_code for update;
  if not found or v_inv.revoked or v_inv.expires_at <= now() or v_inv.uses >= v_inv.max_uses then
    raise exception 'invite_invalid';
  end if;
  select org_id into v_cur from users where id = p_user for update;
  if not found then raise exception 'user_not_found'; end if;
  if v_cur = v_inv.org_id then
    return jsonb_build_object('org_id', v_inv.org_id, 'already', true);
  end if;
  if v_cur is not null then raise exception 'already_in_org'; end if;
  update users set org_id = v_inv.org_id, team_id = v_inv.team_id, org_joined_at = now(), org_role = 'member',
         company = (select name from orgs where id = v_inv.org_id)
   where id = p_user;
  update org_invites set uses = uses + 1 where id = v_inv.id;
  return jsonb_build_object('org_id', v_inv.org_id, 'already', false);
end $$;

create or replace function org_leave(p_user uuid) returns boolean
language plpgsql as $$
declare v_org uuid; v_owner uuid;
begin
  select u.org_id, o.owner_id into v_org, v_owner from users u left join orgs o on o.id = u.org_id where u.id = p_user;
  if v_org is null then return false; end if;
  if v_owner = p_user and exists (select 1 from users where org_id = v_org and id <> p_user) then
    raise exception 'owner_has_members';
  end if;
  update users set org_id = null, team_id = null, org_joined_at = null, org_role = null where id = p_user;
  return true;
end $$;

create or replace function org_remove_member(p_actor uuid, p_member uuid) returns boolean
language plpgsql as $$
declare v_org uuid;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  if p_member = p_actor or p_member = (select owner_id from orgs where id = v_org) then
    raise exception 'cannot_remove';
  end if;
  update users set org_id = null, team_id = null, org_joined_at = null, org_role = null
   where id = p_member and org_id = v_org;
  return found;
end $$;

create or replace function org_set_member_team(p_actor uuid, p_member uuid, p_team uuid) returns boolean
language plpgsql as $$
declare v_org uuid;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  if p_team is not null and not exists (select 1 from teams where id = p_team and org_id = v_org) then
    raise exception 'invalid_team';
  end if;
  update users set team_id = p_team where id = p_member and org_id = v_org;
  return found;
end $$;

-- Faqat egasi boshqa xodimni menejer qiladi yoki menejerlikdan oladi.
create or replace function org_set_member_role(p_actor uuid, p_member uuid, p_role text) returns boolean
language plpgsql as $$
declare v_org uuid;
begin
  select id into v_org from orgs where owner_id = p_actor;
  if v_org is null then raise exception 'not_owner'; end if;
  if p_role not in ('manager', 'member') or p_member = p_actor then raise exception 'invalid_role'; end if;
  update users set org_role = p_role where id = p_member and org_id = v_org;
  return found;
end $$;

create or replace function org_team_create(p_actor uuid, p_name text) returns uuid
language plpgsql as $$
declare v_org uuid; v_id uuid;
begin
  v_org := org_manager_org(p_actor);
  if v_org is null then raise exception 'not_manager'; end if;
  if length(btrim(coalesce(p_name, ''))) < 2 then raise exception 'invalid_name'; end if;
  insert into teams (org_id, name) values (v_org, left(btrim(p_name), 80))
    on conflict (org_id, lower(name)) do nothing returning id into v_id;
  if v_id is null then
    select id into v_id from teams where org_id = v_org and lower(name) = lower(btrim(p_name));
  end if;
  return v_id;
end $$;

-- Panel hisobotti: a'zolar, ularning tanlangan davrdagi natijalari, jamoalar, takliflar.
-- Ball bo'limlari voronka bosqichiga foizda: kontakt=salomlashish/10, ehtiyoj=ehtiyoj_aniqlash/20,
-- prezentatsiya=ohang/20, etiroz=otkazlarga_ishlov/30, yopish=closing/20.
create or replace function org_report(p_actor uuid, p_from timestamptz) returns jsonb
language plpgsql stable as $$
declare v_org uuid; v_result jsonb;
begin
  select org_id into v_org from users where id = p_actor;
  if v_org is null then return null; end if;
  if org_manager_org(p_actor) is null then
    return jsonb_build_object('org', (select jsonb_build_object('id', id, 'name', name) from orgs where id = v_org),
                              'manager', false);
  end if;
  with m as (
    select u.id, u.full_name, u.email, u.org_role, u.team_id, u.streak_days, u.weak_objection_type,
           u.last_active, u.org_joined_at, u.level, u.xp
    from users u where u.org_id = v_org
  ), s as (
    select se.user_id, se.id, se.started_at, se.ended_at, se.duration_ms, se.status, sc.total, sc.breakdown
    from sessions se join m on m.id = se.user_id
    left join scores sc on sc.session_id = se.id
    where se.started_at >= p_from
  ), agg as (
    select user_id,
           count(*) filter (where status = 'finished') as finished,
           round(avg(total))::int as avg_score,
           max(total) as best,
           coalesce(sum(duration_ms), 0) / 60000 as minutes,
           max(coalesce(ended_at, started_at)) as last_session,
           round(avg(((breakdown->>'salomlashish')::numeric / 10) * 100))::int as f_kontakt,
           round(avg(((breakdown->>'ehtiyoj_aniqlash')::numeric / 20) * 100))::int as f_ehtiyoj,
           round(avg(((breakdown->>'ohang')::numeric / 20) * 100))::int as f_prezentatsiya,
           round(avg(((breakdown->>'otkazlarga_ishlov')::numeric / 30) * 100))::int as f_etiroz,
           round(avg(((breakdown->>'closing')::numeric / 20) * 100))::int as f_yopish
    from s group by user_id
  ), daily as (
    select date_trunc('day', started_at)::date as day, count(*) filter (where status = 'finished') as finished,
           round(avg(total))::int as avg_score
    from s group by 1
  )
  select jsonb_build_object(
    'manager', true,
    'myRole', (select coalesce(org_role, case when o2.owner_id = p_actor then 'owner' else 'manager' end)
               from users u2 join orgs o2 on o2.id = u2.org_id where u2.id = p_actor),
    'org', (select jsonb_build_object('id', o.id, 'name', o.name, 'industry', o.industry, 'size', o.size,
                                      'ownerId', o.owner_id, 'createdAt', o.created_at) from orgs o where o.id = v_org),
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name) order by t.name)
                       from teams t where t.org_id = v_org), '[]'::jsonb),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'id', m.id, 'name', coalesce(nullif(m.full_name, ''), split_part(m.email, '@', 1), 'Xodim'),
        'email', m.email, 'role', coalesce(m.org_role, 'member'), 'teamId', m.team_id, 'streakDays', m.streak_days,
        'weakObjection', m.weak_objection_type, 'level', m.level, 'xp', m.xp, 'joinedAt', m.org_joined_at,
        'finished', coalesce(a.finished, 0), 'avg', coalesce(a.avg_score, 0), 'best', a.best,
        'minutes', coalesce(a.minutes, 0),
        'lastActive', greatest(a.last_session, m.last_active::timestamptz),
        'funnel', jsonb_build_object('kontakt', coalesce(a.f_kontakt, 0), 'ehtiyoj', coalesce(a.f_ehtiyoj, 0),
                                     'prezentatsiya', coalesce(a.f_prezentatsiya, 0), 'etiroz', coalesce(a.f_etiroz, 0),
                                     'yopish', coalesce(a.f_yopish, 0)),
        'portfolioSlug', (select p.slug from portfolios p where p.user_id = m.id and p.is_public limit 1)
      ) order by coalesce(a.avg_score, 0) desc) from m left join agg a on a.user_id = m.id), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', day, 'finished', finished, 'avg', avg_score) order by day)
                       from daily), '[]'::jsonb),
    'invites', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'code', i.code, 'teamId', i.team_id,
                         'uses', i.uses, 'maxUses', i.max_uses, 'expiresAt', i.expires_at) order by i.created_at desc)
                       from org_invites i where i.org_id = v_org and not i.revoked and i.expires_at > now()), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

revoke all on function org_manager_org(uuid), org_create(uuid, text, text, text),
  org_invite_create(uuid, text, uuid, int, int), org_invite_revoke(uuid, uuid), org_invite_preview(text),
  org_join(uuid, text), org_leave(uuid), org_remove_member(uuid, uuid), org_set_member_team(uuid, uuid, uuid),
  org_set_member_role(uuid, uuid, text), org_team_create(uuid, text), org_report(uuid, timestamptz) from public, anon, authenticated;
grant execute on function org_manager_org(uuid), org_create(uuid, text, text, text),
  org_invite_create(uuid, text, uuid, int, int), org_invite_revoke(uuid, uuid), org_invite_preview(text),
  org_join(uuid, text), org_leave(uuid), org_remove_member(uuid, uuid), org_set_member_team(uuid, uuid, uuid),
  org_set_member_role(uuid, uuid, text), org_team_create(uuid, text), org_report(uuid, timestamptz) to service_role;
