/**
 * Aisha.ai STT/TTS klienti — o'zbek tili uchun.
 *
 * Format Aisha'ning rasmiy API hujjatiga moslangan (aisha.group/llms-api.txt,
 * api-documentation/{speech-to-text,text-to-speech}, 2026-12 holati):
 *  - Base URL: https://back.aisha.group (AISHA_BASE_URL — owner tasdiqlaydi)
 *  - Auth: `X-Api-Key: <key>` sarlavhasi
 *  - STT: POST /api/v1/stt/post/ multipart { audio, language } → { transcript }
 *    (v1 sinxron; formatlar: mp3, wav, ogg, m4a — Chrome webm'i klientda wav'ga o'giriladi)
 *  - TTS: POST /api/v1/tts/post/ multipart { transcript, language, model, mood, speed }
 *    → 201 { audio_path } (.wav); voice_id (son) bo'lsa model/mood yuborilmaydi.
 *    Matn chegarasi: 1000 belgi.
 * Eski taxminiy shakllar (Authorization, JSON TTS, `file` maydoni) env orqali
 * hali ham tanlanadi, lekin standart — hujjatdagi shakl.
 *
 * Qat'iy qoidalar (CLAUDE.md):
 *  - AISHA_API_KEY faqat process.env dan (server-only, NEXT_PUBLIC_ EMAS).
 *  - Bu modul faqat server tomonda ishlatiladi (API route'lar).
 *  - Latency kritik: STT ~500ms, TTS birinchi chunk ~500ms byudjeti.
 */

/** Rasmiy hujjatdagi manzil (aisha.group/llms-api.txt): admin panel yoki env almashtiradi. */
export const AISHA_DEFAULT_BASE_URL = "https://back.aisha.group";

/**
 * Kalit va manzil: admin paneldan (src/lib/settings) keladi, bo'lmasa env.
 * Chaqiruvchi bermasa eski xatti-harakat — env'dan o'qiladi.
 */
export interface AishaCreds {
  apiKey?: string;
  baseUrl?: string;
}

function getBaseUrl(creds?: AishaCreds): string {
  return creds?.baseUrl || process.env.AISHA_BASE_URL || AISHA_DEFAULT_BASE_URL;
}
const STT_PATH = process.env.AISHA_STT_PATH || "/api/v1/stt/post/";
const TTS_PATH = process.env.AISHA_TTS_PATH || "/api/v1/tts/post/";
/**
 * Auth sxemasi: "x-api-key" (standart, hujjatdagi), "raw" (Authorization: <key>)
 * yoki "bearer" (Authorization: Bearer <key>).
 */
const AUTH_SCHEME = (process.env.AISHA_AUTH_SCHEME || "x-api-key").toLowerCase();
/** TTS ovozi: o'rnatilgan model nomi ("Gulnoza") yoki o'z ovozingiz voice_id (son). */
const DEFAULT_VOICE = process.env.AISHA_TTS_VOICE || "Gulnoza";
/** Gulnoza kayfiyati: Neutral | Cheerful | Happy | Sad. */
const TTS_MOOD = process.env.AISHA_TTS_MOOD || "Neutral";
/** Tezlik 0.5–2.0; bo'sh/0 — standart. */
const TTS_SPEED = process.env.AISHA_TTS_SPEED || "";
/** Aisha TTS bir so'rovda 1000 belgidan ko'p qabul qilmaydi. */
const TTS_MAX_CHARS = 1000;

// Server tomonidagi deadline'lar: sekin/osilgan ulanish (VPN) route'ni ushlab
// qolmasin — belgilangan vaqtda javob kelmasa uzamiz, route 502 qaytaradi va
// klient darrov zaxira (Web Speech / matn) rejimiga o'tadi. Latency kritik yo'l.
const STT_TIMEOUT_MS = Number(process.env.AISHA_STT_TIMEOUT_MS) || 8000;
const TTS_TIMEOUT_MS = Number(process.env.AISHA_TTS_TIMEOUT_MS) || 4000;

/** `fetch`, lekin `timeoutMs` ichida javob kelmasa AbortController bilan uziladi. */
async function fetchDeadline(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  label: string,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new Error(`Aisha ${label} deadline (${timeoutMs}ms) oshib ketdi`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export interface SttRequest {
  audio: ArrayBuffer | Blob;
  mimeType: string;
  language?: string;
}

export interface SttResult {
  text: string;
  confidence?: number;
  latencyMs?: number;
}

export interface TtsRequest {
  text: string;
  voice?: string;
  format?: string;
  /** Gulnoza kayfiyati (admin paneldan); bo'lmasa env/Neutral. */
  mood?: string;
  /** 0.5–2.0; bo'lmasa env/standart. */
  speed?: number | null;
}

export interface TtsResult {
  audio: ArrayBuffer;
  mimeType: string;
  latencyMs?: number;
}

function getApiKey(creds?: AishaCreds): string {
  const key = creds?.apiKey || process.env.AISHA_API_KEY;
  if (!key) {
    throw new Error("Aisha kaliti sozlanmagan (admin → Sozlamalar yoki AISHA_API_KEY).");
  }
  return key;
}

function authHeader(creds?: AishaCreds): Record<string, string> {
  const key = getApiKey(creds);
  if (AUTH_SCHEME === "bearer") return { Authorization: `Bearer ${key}` };
  if (AUTH_SCHEME === "raw") return { Authorization: key };
  return { "X-Api-Key": key, "Accept-Language": "uz" };
}

/** MIME turidan fayl kengaytmasini taxminlaydi (STT multipart uchun). */
function extFor(mime: string): string {
  if (mime.includes("webm")) return "webm";
  if (mime.includes("ogg")) return "ogg";
  if (mime.includes("wav")) return "wav";
  if (mime.includes("mp4") || mime.includes("m4a")) return "m4a";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "mp3";
  return "webm";
}

/**
 * Nutqni matnga (STT). O'zbek tili.
 * POST {base}/api/v1/stt/post/ (multipart `audio`, `language`) → { transcript }.
 */
export async function speechToText(req: SttRequest, creds?: AishaCreds): Promise<SttResult> {
  const started = Date.now();
  const blob =
    req.audio instanceof Blob
      ? req.audio
      : new Blob([req.audio], { type: req.mimeType });

  const form = new FormData();
  form.append(process.env.AISHA_STT_FIELD || "audio", blob, `audio.${extFor(req.mimeType)}`);
  form.append("language", req.language || "uz");
  form.append("has_diarization", "false");
  form.append("has_offset", "false");

  const res = await fetchDeadline(
    `${getBaseUrl(creds)}${STT_PATH}`,
    {
      method: "POST",
      headers: authHeader(creds), // multipart Content-Type'ni fetch o'zi qo'yadi
      body: form,
    },
    STT_TIMEOUT_MS,
    "STT",
  );

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Aisha STT xatosi (${res.status}): ${detail.slice(0, 300)}`,
    );
  }

  const data = (await res.json()) as {
    transcript?: string;
    result?: { text?: string; conf?: number };
    text?: string;
  };
  // Hujjatdagi shakl: { transcript }. Eski taxminiy shakllar ham qabul qilinadi.
  const text = data.transcript ?? data.result?.text ?? data.text ?? "";
  return {
    text,
    confidence: data.result?.conf,
    latencyMs: Date.now() - started,
  };
}

/**
 * Matnni nutqqa (TTS). Streaming pipeline'da bir gap/bo'lak uzatiladi.
 * POST {base}/api/v1/tts/post/ (multipart) → { audio_path } → .wav yuklab olinadi.
 */
export async function textToSpeech(req: TtsRequest, creds?: AishaCreds): Promise<TtsResult> {
  const started = Date.now();
  const voice = req.voice ?? DEFAULT_VOICE;

  const res = await fetchDeadline(
    `${getBaseUrl(creds)}${TTS_PATH}`,
    {
      method: "POST",
      headers: authHeader(creds), // multipart Content-Type'ni fetch o'zi qo'yadi
      body: buildTtsForm(clampTts(req.text), voice, { mood: req.mood, speed: req.speed }),
    },
    TTS_TIMEOUT_MS,
    "TTS",
  );

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(
      `Aisha TTS xatosi (${res.status}): ${detail.slice(0, 300)}`,
    );
  }

  const mimeType = res.headers.get("Content-Type") || "audio/mpeg";

  // Agar javob JSON bo'lsa (audio URL yoki base64), uni yuklab olamiz/dekodlaymiz.
  if (mimeType.includes("application/json")) {
    const data = (await res.json()) as {
      audio_path?: string;
      url?: string;
      audio?: string; // base64 bo'lishi mumkin
      result?: { url?: string; audio?: string };
    };
    const rawUrl = data.audio_path ?? data.url ?? data.result?.url;
    if (rawUrl) {
      const url = resolveMediaUrl(rawUrl, getBaseUrl(creds));
      const audioRes = await fetchDeadline(
        url,
        { headers: authHeader(creds) },
        TTS_TIMEOUT_MS,
        "TTS-audio",
      );
      if (!audioRes.ok) {
        throw new Error(`Aisha TTS audio yuklab bo'lmadi: ${audioRes.status}`);
      }
      const buf = await audioRes.arrayBuffer();
      return {
        audio: buf,
        mimeType: audioMime(audioRes.headers.get("Content-Type"), url),
        latencyMs: Date.now() - started,
      };
    }
    const b64 = data.audio ?? data.result?.audio;
    if (b64) {
      const buf = Buffer.from(b64, "base64");
      return {
        audio: buf.buffer.slice(
          buf.byteOffset,
          buf.byteOffset + buf.byteLength,
        ) as ArrayBuffer,
        mimeType: "audio/mpeg",
        latencyMs: Date.now() - started,
      };
    }
    throw new Error("Aisha TTS: javobda audio (url/base64) topilmadi.");
  }

  // To'g'ridan-to'g'ri audio baytlari.
  const audio = await res.arrayBuffer();
  return { audio, mimeType: audioMime(mimeType), latencyMs: Date.now() - started };
}

/** Brauzerga faqat audio/* turini uzatamiz; boshqa (masalan text/html) — audio/mpeg. */
function audioMime(raw: string | null, url = ""): string {
  if (raw && raw.toLowerCase().startsWith("audio/")) return raw;
  // Aisha .wav qaytaradi; server ba'zan application/octet-stream deydi.
  if (/\.wav(\?|$)/i.test(url)) return "audio/wav";
  return "audio/mpeg";
}

/** Aisha TTS form: o'rnatilgan model (Gulnoza + mood) yoki o'z ovozi (voice_id). */
export function buildTtsForm(
  text: string,
  voice: string,
  opts: { mood?: string; speed?: number | null } = {},
): FormData {
  const form = new FormData();
  form.append("transcript", text);
  form.append("language", "uz");
  if (/^\d+$/.test(voice)) {
    form.append("voice_id", voice);
  } else {
    form.append("model", voice || "Gulnoza");
    form.append("mood", opts.mood || TTS_MOOD);
  }
  const speed = opts.speed ? String(opts.speed) : TTS_SPEED;
  if (speed) form.append("speed", speed);
  return form;
}

/** 1000 belgidan uzun matnni oxirgi bo'shliqda kesadi (gap-gap yuborilgani uchun kamdan-kam). */
export function clampTts(text: string): string {
  if (text.length <= TTS_MAX_CHARS) return text;
  const cut = text.slice(0, TTS_MAX_CHARS);
  const space = cut.lastIndexOf(" ");
  return space > TTS_MAX_CHARS * 0.6 ? cut.slice(0, space) : cut;
}

/**
 * `audio_path` (masalan "/media/tts_audios/x.wav") ni to'liq URL'ga aylantiradi.
 * SSRF himoyasi: faqat Aisha xostidan (yoki AISHA_MEDIA_HOSTS ro'yxatidan) yuklaymiz —
 * javobdagi begona manzilga server so'rov yubormaydi.
 */
export function resolveMediaUrl(path: string, base = getBaseUrl()): string {
  const baseUrl = new URL(base);
  const url = new URL(path, baseUrl);
  const allowed = new Set(
    [baseUrl.host, ...(process.env.AISHA_MEDIA_HOSTS || "").split(",")]
      .map((h) => h.trim().toLowerCase())
      .filter(Boolean),
  );
  if (url.protocol !== "https:" && url.protocol !== baseUrl.protocol) {
    throw new Error("Aisha TTS: audio manzili xavfsiz emas.");
  }
  if (!allowed.has(url.host.toLowerCase())) {
    throw new Error("Aisha TTS: audio boshqa xostda — AISHA_MEDIA_HOSTS'ga qo'shing.");
  }
  return url.toString();
}
