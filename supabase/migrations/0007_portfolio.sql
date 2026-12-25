-- 0007 — Sotuvchi portfoliosi (ish beruvchi ko'radigan ochiq profil).
--
-- Maxfiylik: profil standart holatda YOPIQ (is_public = false). Sotuvchi o'zi
-- ochadi; havola tasodifiy slug orqali, uni qayta yaratib eski havolani bekor
-- qilish mumkin. Brauzerdan to'g'ridan-to'g'ri kirish yo'q (RLS yoqilgan,
-- siyosat yo'q) — faqat server (service key) /api/portfolio orqali.
--
-- Ishonch: mashq ballari `sessions` + `scores` dan serverda hisoblanadi
-- (tasdiqlangan). `sales_stats` va `course_levels` — sotuvchi kiritgani,
-- sahifada "sotuvchi ma'lumoti" deb belgilanadi.

create table if not exists portfolios (
  user_id       uuid primary key references users (id) on delete cascade,
  slug          text not null unique,
  is_public     boolean not null default false,
  display_name  text,
  headline      text,
  city          text,
  course_levels text[] not null default '{}',
  sales_stats   jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now()
);

create index if not exists portfolios_public_slug_idx on portfolios (slug) where is_public;

alter table portfolios enable row level security;
revoke all on portfolios from anon, authenticated;
