# ANALYTICS — o'z analitikamiz va admin panel

Maqsad: PostHog, Google Analytics yoki Yandex Metrika'ga kirmasdan, hamma
narsani `/admin` ichida ko'rish: trafik qayerdan va nima uchun kelyapti,
qaysi bosqichda odam yo'qolyapti, nimaga talab bor, kim to'layapti va
qaysi kanal/tarif/sohadan qancha pul kelyapti.

## Qanday ishlaydi

```
brauzer ──(sendBeacon /api/t)──▶ Next.js ──(rpc analytics_ingest)──▶ Postgres
server route (mashq, portfolio) ──(trackServer)──────────────────────▶ Postgres
/admin ──(/api/admin/*)──▶ Next.js ──(rpc admin_analytics / admin_users / admin_companies)──▶ Postgres
```

- **Anonim id** — cookie `sk_aid` (1 yil, first-party). Foydalanuvchi kirgach
  shu id'ga bog'lanadi va ro'yxatdan o'tish paytidagi manba `user_attribution`ga
  suratga olinadi.
- **Manba** — `src/lib/analytics/events.ts` → `normalizeTouch`: UTM bo'lsa UTM;
  bo'lmasa click id (gclid, yclid, fbclid, ttclid); bo'lmasa tashqi referrer
  (google → organic, t.me → telegram/social, chatgpt.com → ai-chat/referral ...);
  hech biri bo'lmasa birinchi tashrifda `direct`.
- **Birinchi va oxirgi tashrif** — birinchi manba hech qachon o'zgarmaydi;
  oxirgisi yangi UTM yoki tashqi referrer kelganda yangilanadi. Admin'da
  "Manba modeli" tugmasi bilan almashtiriladi.

## Voronka

Davrda birinchi marta kelgan tashrifchilar kogortasi:
`Tashrif → Ro'yxatdan o'tdi → Birinchi mashq → Dars topshirdi → To'lov qildi`.
Har bosqichda oldingisidan va umumiy o'tish foizi, to'xtaganlar soni va eng
katta yo'qotish bosqichi ko'rsatiladi.

## Hodisalar lug'ati

| Hodisa | Qayerda | Maydonlar |
|---|---|---|
| `page_view` | har sahifa | — |
| `signup_started` | /boshlash, Google tugmasi | method |
| `signup_completed` | /boshlash, rol tanlangach | role |
| `onboarding_completed` | /onboarding | spheres |
| `training_started` | server, /api/session create | soha, persona, level, niche, lesson |
| `training_completed` | server, /api/session finish | soha, persona, score, closed, durationSec |
| `lesson_opened` | /dars/[id] | lesson, unit |
| `quiz_passed` | /dars/[id] | lesson, correct |
| `lesson_passed` | /trener, dars mashqidan keyin | lesson, unit, score |
| `scenario_created` | /ssenariy | niche, category |
| `niche_selected` | /ssenariy, tayyor soha | niche, category |
| `portfolio_published` | server, /api/portfolio | — |
| `pricing_viewed` | /tariflar | — |
| `plan_selected` | /tariflar | plan |
| `cta_clicked`, `feature_used` | zaxira | cta, place / feature |

Yangi hodisa: `EVENTS`ga qo'shing, `src/i18n/admin.json` → `demand.events`ga nomini yozing.

## To'lovlar

`payments` jadvali. Payme/Click ulanguncha admin `/admin/daromad` formasidan
qo'lda kiritadi (B2B hisob-faktura, bank o'tkazma). MRR har to'lov davrini
oylarga teng bo'lib hisoblanadi. Webhook ulanganda shu jadvalga
`provider = payme|click`, `external_id` bilan yoziladi.

## AI xarajati va yalpi marja

Har AI so'rovi `ai_usage` jadvaliga yoziladi (migratsiya 0009): AI mijoz va
baholash — token soni va model narxi (`src/lib/aiCost.ts`), STT — audio
soniyalari, TTS — belgilar soni. Admin → Daromad: jami xarajat, 1 mashq va
1 faol foydalanuvchi narxi, yalpi marja (tushum − AI xarajati), kunlik grafik,
tur va model kesimi. So'mga `USD_UZS_RATE` bilan o'giriladi. Aisha narxi
ochiq emas: `AISHA_STT_USD_PER_MIN`, `AISHA_TTS_USD_PER_1K_CHARS` kiritilmaguncha
STT/TTS 0 deb hisoblanadi (soniya va belgilar baribir yoziladi).

## Maxfiylik

- IP saqlanmaydi; to'liq User-Agent saqlanmaydi (faqat qurilma, brauzer, OS).
- Hodisa maydonlari ruxsat ro'yxati bo'yicha; matndan email/telefon kesiladi.
- Jadvallar RLS bilan yopiq, brauzerdan kirish yo'q; faqat service key.
- Botlar (User-Agent bo'yicha) hisoblanmaydi; admin sahifalari hisoblanmaydi.
- Saqlash muddati: `select analytics_purge(interval '13 months');` (oyda bir marta).

## Kirish

`ADMIN_EMAILS=siz@example.com,hamkor@example.com` (server env). Ro'yxatdagi
Google akkaunt bilan kirgan odam `/admin`ni ko'radi, boshqalar 403 oladi.
Dev rejimda baza ulanmagan bo'lsa panel namuna ma'lumot bilan ochiladi.

## Masshtab

Hisobot `admin_analytics` SQL funksiyasida bitta so'rovda yig'iladi. Taxminan
1 mln hodisa/oygacha shu yetadi. Undan keyin kunlik yig'ma jadval
(`analytics_daily`) va tunda yangilanadigan materialized view qo'shiladi.
