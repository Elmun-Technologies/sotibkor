-- 0013_app_settings.sql — admin paneldan boshqariladigan sozlamalar.
--
-- app_secrets   — provayder kalitlari (Aisha, ElevenLabs, VoiceLab, Claude, OpenAI).
--                 Qiymat serverda AES-256-GCM bilan shifrlanadi (SETTINGS_ENCRYPTION_KEY,
--                 src/lib/settings/crypto.ts); bazada faqat shifrlangan matn va oxirgi
--                 4 belgi turadi. Ochiq kalit hech qachon bazaga yozilmaydi.
-- app_settings  — maxfiy bo'lmagan tanlovlar (qaysi STT/TTS/LLM, model, ovoz, narxlar).
-- settings_audit — kim, qachon, nimani o'zgartirdi (kalit qiymati yozilmaydi).
--
-- Hammasi faqat service_role orqali (admin API route'lari, requireAdmin tekshiruvidan
-- keyin). Brauzer (anon/authenticated) bu jadvallarni umuman ko'rmaydi.

create table if not exists app_secrets (
  name             text primary key check (name ~ '^[a-z0-9_]{2,60}$'),
  ciphertext       text not null check (length(ciphertext) between 20 and 4096),
  last4            text not null default '' check (length(last4) <= 4),
  updated_at       timestamptz not null default now(),
  updated_by       uuid references users (id) on delete set null,
  updated_by_email text
);

create table if not exists app_settings (
  key              text primary key check (key ~ '^[a-z0-9_.]{2,60}$'),
  value            jsonb not null,
  updated_at       timestamptz not null default now(),
  updated_by       uuid references users (id) on delete set null,
  updated_by_email text
);

create table if not exists settings_audit (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  actor_id    uuid references users (id) on delete set null,
  actor_email text,
  action      text not null check (action in ('secret_set', 'secret_remove', 'config_set', 'test')),
  target      text not null check (length(target) <= 80),
  detail      jsonb not null default '{}'::jsonb
);
create index if not exists settings_audit_time_idx on settings_audit (created_at desc);

alter table app_secrets enable row level security;
alter table app_settings enable row level security;
alter table settings_audit enable row level security;
revoke all on app_secrets, app_settings, settings_audit from anon, authenticated;
grant all on app_secrets, app_settings, settings_audit to service_role;
