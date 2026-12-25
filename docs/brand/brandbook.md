# Sotibkor — brendbuk v1.0 (16.12.2026)

Manba: brendbuk dekasi (claude.ai artifact "Sotibkor — brendbuk va brend identika qoʻllanmasi"). Bu fayl — uning matn nusxasi.

## Platforma
- Mohiyat: sotuvchining sparring-sherigi. Ovozli AI trenajor — AI mijoz jaydari oʻzbekchada eʼtiroz bildiradi, oxirida 100 ballik baho.
- Pozitsiya: Oʻzbekistondagi sotuvchilar va sotuv boʻlimlari uchun Sotibkor — real mijozdan oldin ovozli mashq qilinadigan AI trenajor.
- Shior (B2C): "Mijozdan oldin mashq qil." · B2B: "Jamoangiz har kuni mashq qiladi. Siz natijani raqamda koʻrasiz."
- Nom: sotib + -kor (ijodkor, tadbirkor kabi).
- Auditoriya: A) yakka sotuvchi 20–35; B) ROP; C) biznes egasi / HR (bank, telekom, taʼlim, mebel, koʻchmas mulk, bozor, FMCG).
- Qadriyatlar: halollik, amaliyot, jaydari, oʻlchanadigan. Xarakter: talabchan, lekin doʻstona murabbiy.

## Ovoz
- B2C va ilova: "sen"; B2B va rasmiy: "siz" (tavsiya, egasi tasdiqlashi kerak).
- Gapda ≤12 soʻz, raqam bilan, emoji yoʻq, undov kam.
- Xato haqida: iqtibos → nega → qanday desang yaxshi.
- Imlo: oʻ gʻ — U+02BB (ʻ), tutuq — U+02BC (ʼ).
- Lugʻat: suhbat, eʼtiroz (UI) / otkaz (mijoz nutqi), mijoz turi, ball, mashq / trening (B2B), ROP paneli.

## Logo
- Tasdiqlangan (16.12.2026): A · Dialog (yuqorida qora pufak — mijoz, pastda yashil pufak — sotuvchi, 3 ovoz chizigʻi). Arxiv: B · Ovoz zinasi, C · Ball halqasi (concepts/), ishlatilmaydi.
- Geometriya: 96 setka, radius 17, oʻtkir burchak 3, oraliq 4. Yozuv: "sotibkor", Onest 700, −3,5%, konturga aylantirilgan.
- Boʻsh joy: belgi balandligining ¼. Eng kichik: belgi 24 px, favicon 16 px (chiziqsiz), logo 120 px / 25 mm.
- Yoʻq: ranglarni almashtirish, choʻzish, aylantirish, gradient/soya, pufaklarni ajratish, begona fon.

## Rang (tokens/tokens.json, tokens.css)
Fon #ECECEF · Sirt #FFFFFF · Ink #0B0B0D · Bitim yashili #2EE27F (ustida faqat qora matn) · Yashil matn #0A7A43 · Yashil fon #DDF9E9 · Izoh #5F5F68 · Chiziq #D9D9DE · Qora sirt #1A1A1E · Fokus #2F7BFF.
Ball: 0–49 #E5484D, 50–74 #F2B23A, 75–100 #2EE27F (rang yonida doim soʻz). Qizil — yana faqat REC nuqtasi.

## Shrift
Onest (sarlavha, 500–700), Inter (matn), IBM Plex Mono (raqam). Hammasi OFL, lotin + kirill, ʻ ʼ ў ғ қ ҳ bor.
Geist (hozirgi ilova) va Manrope'da ʻ yoʻq.

## Grafika, foto, harakat
- Pufak-konteyner, ovoz chiziqlari, ball halqasi, pill chiplar. Ikonka: 24 setka, 1,8 chiziq, yumaloq uch.
- Foto: real sotuvchi ish joyida, gapirayotgan payt, tabiiy yorugʻlik; kreativda odam fondan qirqiladi. AI bilan yaratilgan odam real mijoz fikri sifatida ishlatilmaydi.
- Harakat: 160/240/420 ms, cubic-bezier(.2,.7,.2,1); mikrofon pulsi faqat tinglayotganda; reduced motion hurmat qilinadi.

## Keyingi qadamlar (kod, draft PR — egasining roziligidan keyin, #35–#38 birlashgach)
1. Nom "Sotuvchi Trainer" → "Sotibkor" (src/i18n, metadata, landing).
2. Geist → Onest + Inter (next/font/google).
3. public/: favicon, icon-192/512, apple-touch, maskable.
4. globals.css: --accent #2EE27F + qora matn; tokens.css bilan moslash.
5. manifest theme_color, OG rasm (templates/og-image-1200x630.png).

## Animatsiya (motion/) — v2, 16.12.2026
- Logo filmi 4 s (MP4 1920×1080 va 1080×1080, SFX bilan): ovoz toʻlqini → 3 chiziq → yashil pufak + halqa → oq pufak aylanib keladi → kamera chapga, harflar ketma-ket → shior → yorugʻlik chizigʻi. Motion blur, yashil yorugʻlik, grain.
- Reels intro 2,6 s: "Qimmat-ku?" zarba bilan → "Javobing tayyormi?" pufagi → ikkalasi belgiga yigʻiladi → nom → yashil pufakka zoom (kontentga oʻtish).
- Reels outro 3,8 s: chuqurlikdagi pufaklar, glass panel, logo, ball 0→82, marker bilan shior, "Bepul 5 suhbat", "Havola profilda".
- SFX sintez qilingan (whoosh, zarba, pop, tik, shimmer), videolar ichida.
- logo-reveal.svg, loader-*.svg/gif, motion.css — veb UI uchun sodda, yengil versiyalar. kadrlar/ — oldindan koʻrish kadrlari.

## Qoʻllanmalar (qollanmalar/)
Avatar 1080, 5 highlight (Mashq, Natija, Jamoa, Tariflar, Savollar), LinkedIn 1584×396, YouTube 2560×1440, sertifikat A4, one-pager A4, roll-up 85×200, beyj 54×86, 4 stiker, email-imzo.html. Bosmada yashil uchun yaqin muqobil Pantone 7479 C (taxminiy, namuna bilan tekshirish).
