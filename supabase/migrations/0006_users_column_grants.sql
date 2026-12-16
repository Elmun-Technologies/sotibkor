-- 0006_users_column_grants.sql — users jadvalida brauzer yozishi mumkin bo'lgan
-- ustunlarni cheklash.
--
-- Muammo: 0002 dagi users_insert_own / users_update_own RLS siyosatlari butun
-- qatorni qamraydi, Supabase esa `authenticated` roliga jadval darajasida
-- INSERT/UPDATE beradi. Natijada har qanday foydalanuvchi brauzerdan
--   supabase.from('users').update({ trial_used: 0, xp: 99999, org_id: ... })
-- qila olardi — bepul trial cheklovi (create_training_session) chetlab o'tilardi.
--
-- Yechim: jadval darajasidagi INSERT/UPDATE olib tashlanadi va faqat profil
-- ustunlariga (src/lib/auth.ts yozadiganlari) ustun darajasida ruxsat beriladi.
-- trial_used, xp, level, streak_days, org_id, weak_objection_* faqat server
-- (service_role / SECURITY DEFINER RPC) orqali o'zgaradi.
--
-- Eslatma: `role` hozircha ro'yxatdan o'tishda foydalanuvchi tanlaydi
-- (menejer | rop) — bu mahsulot qarori, shuning uchun ruxsat qoldirildi.
-- `id` upsert (ON CONFLICT DO UPDATE) uchun kerak; RLS `auth.uid() = id`
-- boshqa qiymatga o'zgartirishga yo'l qo'ymaydi.

revoke insert, update on public.users from anon, authenticated;

grant insert (id, email, avatar_url, full_name, role, company, team_name)
  on public.users to authenticated;

grant update (
  id, email, avatar_url, full_name, role, company, team_name,
  product, usp, audience, spheres, onboarded, last_active
) on public.users to authenticated;

-- Manfiy hisoblagich bilan "qo'shimcha trial" olishning oldini olish.
update public.users set trial_used = 0 where trial_used < 0;
alter table public.users drop constraint if exists users_trial_used_nonneg;
alter table public.users
  add constraint users_trial_used_nonneg check (trial_used >= 0);
