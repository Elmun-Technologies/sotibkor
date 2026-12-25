# SERVER — Hetzner uchun quvvat hisobi

Maqsad: Hetzner serveri Sotibkor'ni ko'tara oladimi, shuni oldindan baholash.
Serverga hech narsa o'rnatilmagan; bu faqat hisob. Raqamlar taxminiy — real
yuklama bilan (k6 yoki `npm run bench:voice`) tekshirilishi kerak.

## Nima serverda ishlaydi, nima tashqarida

| Qism | Qayerda | Server resursiga ta'siri |
|---|---|---|
| Next.js (sahifalar + API) | Serverda, 1 ta Node jarayon | CPU kam, RAM 300 MB–1 GB |
| Postgres + Auth (Supabase) | Serverda (self-hosted) **yoki** Supabase cloud | Self-hosted: eng katta RAM iste'molchisi |
| Audio arxiv (Storage) | Supabase Storage (shu server diski yoki cloud) | Disk — eng tez o'sadigan qism |
| AI mijoz (OpenAI / Claude) | Tashqi API | Serverga deyarli yuk yo'q, faqat pul |
| STT / TTS (Aisha) | Tashqi API | Serverga yuk yo'q, faqat trafik |

Og'ir hisob-kitob (nutqni matnga, matnni ovozga, AI javob) serverda emas.
Server asosan audio va matnni tashqi API'larga uzatadi.

## Bitta ovozli suhbat qancha yuk beradi

Taxminlar: sotuvchi bir replikasi ~5 s, har 10–15 s da bitta "turn".

- Kiruvchi audio: 16 kHz mono WAV, ~160 KB/turn.
- Chiquvchi TTS audio: ~150–300 KB/turn.
- Server CPU: ~10–30 ms/turn (JSON, stream, audio uzatish).
- RAM: so'rov paytida bir necha MB bufer.
- Bitta faol suhbat ≈ 0,1 turn/s, ≈ 40 KB/s trafik.

| Bir vaqtda faol suhbat | CPU (Next.js) | Trafik | Izoh |
|---|---|---|---|
| 20 | ~0,1 yadro | ~0,8 MB/s (≈7 Mbit/s) | Pilot |
| 100 | ~0,3–0,5 yadro | ~4 MB/s (≈32 Mbit/s) | O'sish |
| 300 | ~1–1,5 yadro | ~12 MB/s (≈100 Mbit/s) | Bitta Node jarayon chegarasiga yaqin |

300 dan ortiq bir vaqtdagi suhbatda Next.js'ni 2+ nusxada ishga tushirish
kerak bo'ladi (rate limiter'ni Redis'ga ko'chirish bilan, `apiSecurity.ts`).

## Ma'lumotlar bazasi va disk

| Ma'lumot | Hajm | 10 000 suhbat/oyda |
|---|---|---|
| Transkript (20 turn) | ~40 KB/suhbat | ~0,4 GB/oy |
| Analitika eventlari | ~0,5 KB/event (indeks bilan) | ~0,3 GB/oy (≈500 ming event) |
| Audio arxiv (5 daqiqa) | ~2–5 MB/suhbat | **20–50 GB/oy** |

Audio arxiv diskni eng tez to'ldiradi. Variantlar: audio saqlash muddatini
cheklash (masalan 90 kun), yoki Hetzner Storage Box / Object Storage'ga chiqarish.

## Ikki variant

**A. Supabase cloud + Hetzner faqat ilova uchun**
- Server: **2 vCPU, 4 GB RAM, 40 GB disk** — 100 tagacha bir vaqtdagi suhbat.
- Baza, auth, backup, audio Supabase'da. Serverda faqat Next.js (Dokploy).
- Eng oddiy va xavfsiz yo'l; Supabase Pro tarifi alohida pul.

**B. Hammasi Hetznerda (self-hosted Supabase)**
- Supabase'ning o'zi (Postgres, Auth, PostgREST, Storage, Kong, Studio)
  kamida **2 yadro va 4 GB RAM** talab qiladi, qulay ishlashi uchun 8 GB.
- Tavsiya: **4 vCPU, 8 GB RAM, 160 GB disk** — pilot va 100 tagacha suhbat.
- O'sishda: **8 vCPU, 16 GB RAM**, audio alohida storage'da.
- Backup, yangilash va monitoringni o'zimiz qilamiz.

## Serverni tekshirish uchun kerak bo'ladigan ma'lumot

Serverda quyidagilarni ishga tushirib, natijani yuboring (maxfiy ma'lumot yo'q):

```
nproc            # yadrolar soni
free -h          # RAM
df -h /          # disk
cat /etc/os-release | head -3
```

Shu raqamlar bilan qaysi variant sig'ishini aniq aytib beraman.
