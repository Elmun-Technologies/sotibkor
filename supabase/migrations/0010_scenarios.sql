-- 0010_scenarios.sql — sotuvchining o'z ssenariylari serverda (qurilmalar orasida sinxron).
-- Avval faqat localStorage'da edi: boshqa qurilma yoki brauzer tozalansa yo'qolardi.
-- O'chirish "deleted = true" bilan (boshqa qurilmalar ham o'chirsin), ma'lumot
-- serverda src/lib/scenario.ts buildScenario bilan tozalanadi.

create table if not exists scenarios (
  user_id    uuid not null references users (id) on delete cascade,
  id         text not null check (id ~ '^[A-Za-z0-9_-]{4,64}$'),
  data       jsonb not null,
  niche_key  text,
  deleted    boolean not null default false,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  primary key (user_id, id)
);
create index if not exists scenarios_niche_idx on scenarios (niche_key) where not deleted;

alter table scenarios enable row level security;
revoke all on scenarios from anon, authenticated;
grant all on scenarios to service_role;
