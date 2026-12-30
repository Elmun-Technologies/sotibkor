# Sotuvchi Trainer

Sotuvchilar uchun ovozli AI trenajor: sotuvchi soha tanlaydi, AI mijoz rolini o'ynab (jaydari o'zbekchada otkaz beradi, manipulyatsiya qiladi), suhbat oxirida alohida LLM transkriptni rubrika bo'yicha baholaydi va aniq feedback beradi.

## Stack

- **Next.js 16** App Router (`output: "standalone"`) + React 19 + **TypeScript strict**
- **Supabase** (Postgres + Auth)
- **Aisha.ai** (`mo.aisha.group`) — o'zbek STT/TTS
- **OpenAI API** (`gpt-4o-mini`, sifat kerak bo'lsa `gpt-4o`) — mijoz personasi + baholovchi
- **Tailwind + Framer Motion** — brendbuk v1.0 (`docs/brand/`): Inter matn, Onest sarlavha, IBM Plex Mono raqamlar; yashil `--accent` #2EE27F faqat fon/nuqta uchun, matnda `--accent-text`
- **Payme / Click** subscription (keyingi bosqichlarda)
- **Dokploy** (Contabo, self-hosted) — Docker orqali joylash. Batafsil: [docs/DEPLOY.md](docs/DEPLOY.md).

## Ovoz aylanasi (kritik yo'l)

```
mikrofon → Aisha.ai STT → OpenAI API (persona, streaming) → Aisha.ai TTS → dinamik
```

To'liq aylana **< 2 soniya** bo'lishi shart. Byudjet: STT ~500ms, LLM first-token ~400ms, TTS ~500ms. Batafsil: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Qat'iy qoidalar

1. **i18n** — barcha UI matnlari i18n fayllarda (`uz` asosiy, `ru` keyinroq). Komponentga matn hardcode qilish **taqiqlanadi**.
2. **Promptlar** — barcha LLM promptlar FAQAT `/prompts` papkada `.md` fayl sifatida turadi. Kod ichiga (string literal) prompt yozish **taqiqlanadi**; kod promptni fayldan o'qiydi.
3. **API keylar** — provayder kalitlari admin paneldan (`/admin/sozlamalar`, shifrlangan `app_secrets`), zaxira — `.env` (`process.env`). Kod kalitni faqat `src/lib/settings` orqali oladi (`getSecret`/`loadCreds`), to'g'ridan-to'g'ri `process.env.*_API_KEY` o'qimaydi. Serverda faqat Supabase, domen va `SETTINGS_ENCRYPTION_KEY` qoladi. Kodga, testga, commitga key yozish **taqiqlanadi**. `.env*` git'ga tushmaydi. `block-env-access.sh` hook `.env` o'qish/commitni bloklaydi.
4. **Latency** — STT+LLM+TTS aylanasi kritik metrika (< 2s). Har bir o'zgarish latency'ga ta'sirini hisobga oladi; og'ir sinxron ish kritik yo'lga qo'shilmaydi.
5. **Streaming** — LLM chaqiruvlar streaming ishlatadi. Birinchi to'liq gap tayyor bo'lishi bilan TTS'ga uzatiladi (butun javobni kutmaydi).
6. **Jaydari til** — persona promptlari kitobiy adabiy til ishlatmaydi. Qoidalar: [docs/PERSONAS.md](docs/PERSONAS.md#jaydari-til-qoidalari).
7. **Commit format** — `feat:` / `fix:` / `chore:` + qisqa tavsif (o'zbekcha yoki inglizcha).
8. **ROADMAP** — har katta feature'dan keyin [docs/ROADMAP.md](docs/ROADMAP.md) yangilanadi (holat belgilanadi).

## Ma'lum tuzoqlar (pitfalls)

- **`request.url` standalone'da ishonchsiz** — Docker'da u `http://0.0.0.0:3000` bo'ladi. Brauzer origin'i kerak bo'lsa `src/lib/publicOrigin.ts` dan foydalaning (CSRF, OAuth redirect).
- **Env default'lari `||` bilan** — `.env.example`dan nusxalangan bo'sh qiymat `""` bo'ladi, `??` uni o'tkazib yuboradi.
- **Kalit tekshiruvi `Object.hasOwn`** — `k in OBJ` prototip kalitlarini (`toString`, `__proto__`) ham qabul qiladi.
- **`users` jadvali** — brauzer faqat profil ustunlarini yozadi (0006 migratsiya). `trial_used`, `xp`, `level` faqat server/RPC orqali.
- **Persona fayllari o'zgarmas bo'lsin** — `prompts/personas/<nom>.md` ichida `{{...}}` yo'q; vaziyat (soha, mahsulot, daraja, ism, til) `_vaziyat.md`da va prompt oxirida turadi. Shunda OpenAI bir xil prefiksni keshlaydi (arzon + tez birinchi token). Tartib: persona → `_ovoz.md` → `_vaziyat.md` → `_mahsulot.md` → `_fokus.md`.
- **Baholovchi JSON rejimida** — `normalizeScore` kichik og'ishlarni tuzatadi (total yig'indidan, to'qilgan iqtiboslar tashlanadi); qayta so'rov faqat buzuq JSON'da. Juda qisqa suhbat LLM'siz 422 `transcript_too_short`.
- **O'zbek imlosi** — LLM/STT matni `src/lib/uzText.ts` orqali o'tadi (h/x, apostrof, kirill). Yangi so'z qo'shganda to'g'ri x-so'zlarni (xarid, xamir, xavotir, zaxira, taxminan) buzmasligini test bilan tekshiring.
- **Aisha v1 STT webm qabul qilmaydi** — Chrome yozuvi klientda `src/lib/wav.ts` bilan 16 kHz wav'ga o'giriladi.
- **Analitika hodisalari ruxsat ro'yxatidan** — yangi hodisa `src/lib/analytics/events.ts` dagi `EVENTS`ga qo'shiladi (nom + ruxsat etilgan maydonlar) va `admin.json` → `demand.events`ga nomi. Ro'yxatda yo'q hodisa jimgina tashlanadi. Hisobot SQL'da (`admin_analytics`, 0008); yangi bo'lim = SQL + `report.ts` turi + `sample.ts` demo.
- **Next.js page fayli faqat default export** — yordamchi funksiya yoki hook'ni `page.tsx`dan eksport qilib bo'lmaydi (build yiqiladi); ularni `src/components/...` yoki `src/lib/...`ga chiqaring.
- **Yangi soha = `niches.json`ga bitta yozuv** — kalit `a-z0-9-`, kamida 2 e'tiroz, matn `normalizeUzbek`dan o'zgarmasdan o'tishi kerak (`nichesSync.test.ts` tekshiradi).
- **Kompaniya huquqi faqat `users.org_role`** — `users.role` (menejer/rop) ni foydalanuvchi o'zi o'zgartira oladi (0006 grant), shuning uchun ruxsat tekshiruvida ishlatilmaydi. Hamma org amali `org_*` SQL funksiyalarida, actor sessiyadan olinadi.
- **Dars vaziyati faqat curriculum'dan** — so'rovda `lesson` id keladi, server `lessonSituation()` bilan `SITUATIONS` allowlistidan kalit oladi; yangi vaziyat = `prompts/vaziyatlar/<key>.md` + `<key>.maqsad.md` + `SITUATIONS`ga qo'shish (test tekshiradi).
- **Jonli STT tokeni ikki joyda** — `src/lib/realtimeToken.ts` (imzo) va `realtime/stt-proxy.mjs` (tekshiruv) bir xil formatda; birini o'zgartirsangiz ikkinchisini ham o'zgartiring (`realtime.test.ts` tekshiradi). Proksi Next'dan import qilinmaydi, shuning uchun Dockerfile `ws`ni aniq nusxalaydi.
- **Kalit shifri ikki joyda** — `src/lib/settings/crypto.ts` (Next) va `realtime/stt-proxy.mjs` (proksi Aisha kalitini bazadan o'qiydi) bir xil format (`v1.<iv>.<ct>.<tag>`, HKDF "secrets", AAD = kalit nomi). Birini o'zgartirsangiz ikkinchisini ham (`settings.test.ts` tekshiradi). `SETTINGS_ENCRYPTION_KEY` almashsa bazadagi kalitlar ochilmaydi — admin panelda qayta kiritiladi.
- **Ovoz provayderi `src/lib/voice` orqali** — route'lar `synthesize`/`transcribe` chaqiradi, provayder nomini bilmaydi; tanlov `getAppConfig()` (admin panel, `app_settings.runtime`). Yangi provayder = adapter fayli + `config.ts` ro'yxati + `voice/index.ts` tarmog'i + i18n nomi. TTS ovozini klient emas, server persona bo'yicha tanlaydi. VoiceLab STT sinxron emas (ish + so'rab turish) — latency Aisha'dan ko'p.
- **Claude baholovchida `temperature` yuborilmaydi** — joriy Claude modellari 400 qaytaradi; Sonnet/Opus 5.6'da fikrlash o'chmaydi, shuning uchun `max_tokens` ≥ 8000.
- **Sozlamalar keshi 30 soniya** — admin kalitni almashtirsa shu jarayonda darrov, boshqa nusxalarda ≤30 s'da kuchga kiradi. Kalit o'qish xatosi ilovani to'xtatmaydi: env zaxirasiga tushadi.
- **Async generator xatosi birinchi `next()`da chiqadi** — streaming route'da birinchi bo'lakni Response qaytarishdan oldin oling, aks holda xato "200 + bo'sh body" bo'ladi.

## Struktura

```
CLAUDE.md              — shu fayl
.claude/               — skills, agents, hooks, settings
docs/                  — ARCHITECTURE, PERSONAS, SCORING, ROADMAP
prompts/personas/      — har persona alohida .md
prompts/scoring/       — baholovchi.md
src/app/               — Next.js sahifalar (App Router)
src/lib/               — aisha.ts (STT/TTS), llm.ts (OpenAI streaming), llmAnthropic.ts (Claude persona), uzText.ts (o'zbek imlo/TTS), scenario.ts (ssenariy konstruktori), scoring.ts
src/data/niches.json   — tayyor nishalar kutubxonasi (yangi soha = bitta yozuv, kod emas)
src/lib/analytics/     — o'z analitikamiz: events (lug'at, tozalash), client (cookie sk_aid, /api/t), server (RPC), report (hisob), sample (demo)
src/app/admin/         — platforma admin paneli (ADMIN_EMAILS)
.github/workflows/     — CI
Dockerfile              — Dokploy/Docker production build (scripts/start.mjs: Next + jonli STT proksisi)
realtime/stt-proxy.mjs  — Aisha realtime STT WebSocket proksisi (3001)
```

## Hujjatlar

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — ovoz aylanasi, komponentlar, DB sxema, API route'lar, latency byudjeti
- [docs/PERSONAS.md](docs/PERSONAS.md) — 5 persona spetsifikatsiyasi + jaydari til qoidalari
- [docs/SCORING.md](docs/SCORING.md) — baholash rubrikasi + feedback JSON formati
- [docs/ROADMAP.md](docs/ROADMAP.md) — 6 bosqich reja
- [docs/DEPLOY.md](docs/DEPLOY.md) — Dokploy (Contabo) deploy qo'llanmasi, env checklist

## Skills (`.claude/skills/`)

- **persona-yaratish** — yangi persona qo'shish
- **soha-qoshish** — yangi soha (mahsulot, otkazlar, seed) qo'shish. Tayyor nisha (ssenariy shabloni) uchun `src/data/niches.json` ga bitta yozuv qo'shish kifoya.
- **voice-test** — Aisha.ai aylanasini test + latency o'lchash
- **release-check** — deploy oldi checklist

## Ishlab chiqish

```bash
npm run dev        # dev server
npm run typecheck  # tsc --noEmit (strict)
npm run lint       # eslint
npm run build      # prod build
```

Env sozlash: `cp .env.example .env.local` va qiymatlarni to'ldir. `.env.local` hech qachon commit qilinmaydi.
