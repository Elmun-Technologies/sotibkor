/**
 * VoiceLab (voicelab.uz) TTS/STT — rasmiy hujjat (docs.voicelab.uz/api, 2026-12):
 *  - Auth: `Authorization: Bearer vlk_...`, manzil https://api.voicelab.uz
 *  - TTS: POST /v1/tts JSON { text, language, voice_id, model_id?, speed? } → 200 audio/wav
 *    (24 kHz mono). Uzoq generatsiyada 202 + status_url — bu yerda kritik yo'l bo'lgani
 *    uchun kutmaymiz, xato deb qaytaramiz (klient brauzer ovoziga o'tadi).
 *  - STT: POST /v1/stt multipart { audio, language } + Idempotency-Key → 202 { id };
 *    GET /v1/stt/transcriptions/{id} → { status, transcript }. Sinxron rejim yo'q,
 *    shuning uchun qisqa oraliqda so'rab turamiz (latency Aisha sinxron STT'dan ko'p).
 *  - Ovozlar: GET /v1/voices?language=uz — javob sxemasi hujjatda to'liq yo'q,
 *    ehtiyotkor o'qiymiz (tasdiqlanmagan).
 * Aisha (back.aisha.group) kalitlari ham voicelab.uz/app'da beriladi — bu ikki
 * xil API: Aisha v1 (Gulnoza) va VoiceLab v1 (Lison modellari).
 */

import { randomUUID } from "node:crypto";
import { fetchWithTimeout } from "@/lib/fetchDeadline";
import { ProviderHttpError } from "./elevenlabs";

const BASE = "https://api.voicelab.uz";
const TTS_TIMEOUT_MS = 5000;
const STT_TOTAL_MS = 10_000;
const STT_POLL_MS = 350;

export function voicelabTtsRequest(
  text: string,
  opts: { apiKey: string; voiceId: string; model?: string; speed?: number | null },
): { url: string; init: RequestInit } {
  const body: Record<string, unknown> = { text, language: "uz", voice_id: opts.voiceId };
  if (opts.model) body.model_id = opts.model;
  if (opts.speed) body.speed = opts.speed;
  return {
    url: `${BASE}/v1/tts`,
    init: {
      method: "POST",
      headers: { Authorization: `Bearer ${opts.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  };
}

export async function voicelabTextToSpeech(
  text: string,
  opts: { apiKey: string; voiceId: string; model?: string; speed?: number | null; fetchImpl?: typeof fetch },
): Promise<{ audio: ArrayBuffer; mimeType: string; latencyMs: number }> {
  const started = Date.now();
  const req = voicelabTtsRequest(text, opts);
  const res = await fetchWithTimeout(req.url, req.init, TTS_TIMEOUT_MS, opts.fetchImpl);
  if (res.status !== 200) {
    await res.arrayBuffer().catch(() => null);
    // 202 — fon rejimiga o'tdi (sekin): suhbatda kutib bo'lmaydi.
    throw new ProviderHttpError("VoiceLab TTS", res.status);
  }
  const audio = await res.arrayBuffer();
  const ct = res.headers.get("Content-Type") || "";
  return { audio, mimeType: ct.startsWith("audio/") ? ct : "audio/wav", latencyMs: Date.now() - started };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function voicelabSpeechToText(
  audio: ArrayBuffer,
  mimeType: string,
  opts: { apiKey: string; fetchImpl?: typeof fetch; pollMs?: number; totalMs?: number },
): Promise<{ text: string; latencyMs: number }> {
  const started = Date.now();
  const total = opts.totalMs ?? STT_TOTAL_MS;
  const form = new FormData();
  form.append("audio", new Blob([audio], { type: mimeType }), `audio.${mimeType.includes("wav") ? "wav" : "webm"}`);
  form.append("language", "uz");
  const auth = { Authorization: `Bearer ${opts.apiKey}` };
  const res = await fetchWithTimeout(
    `${BASE}/v1/stt`,
    { method: "POST", headers: { ...auth, "Idempotency-Key": randomUUID() }, body: form },
    total,
    opts.fetchImpl,
  );
  if (res.status !== 202 && res.status !== 200) {
    await res.arrayBuffer().catch(() => null);
    throw new ProviderHttpError("VoiceLab STT", res.status);
  }
  const job = (await res.json()) as { id?: unknown; status?: unknown; transcript?: unknown };
  if (typeof job.transcript === "string") return { text: job.transcript, latencyMs: Date.now() - started };
  if (typeof job.id !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(job.id)) {
    throw new ProviderHttpError("VoiceLab STT (id)", 502);
  }
  while (Date.now() - started < total) {
    await sleep(opts.pollMs ?? STT_POLL_MS);
    const left = Math.max(1000, total - (Date.now() - started));
    const poll = await fetchWithTimeout(
      `${BASE}/v1/stt/transcriptions/${job.id}`,
      { headers: auth },
      left,
      opts.fetchImpl,
    );
    if (!poll.ok) {
      await poll.arrayBuffer().catch(() => null);
      throw new ProviderHttpError("VoiceLab STT (poll)", poll.status);
    }
    const data = (await poll.json()) as { status?: unknown; transcript?: unknown };
    if (data.status === "completed") {
      return { text: typeof data.transcript === "string" ? data.transcript : "", latencyMs: Date.now() - started };
    }
    if (data.status === "failed") throw new ProviderHttpError("VoiceLab STT (failed)", 502);
  }
  throw new ProviderHttpError("VoiceLab STT (timeout)", 504);
}

/** Ovozlar ro'yxati — sxema hujjatda yo'q, shuning uchun bir nechta shaklni qabul qilamiz. */
export function parseVoicelabVoices(data: unknown): { id: string; name: string }[] {
  const list: unknown[] = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? (((data as Record<string, unknown>).data ??
          (data as Record<string, unknown>).voices ??
          (data as Record<string, unknown>).items ??
          []) as unknown[])
      : [];
  if (!Array.isArray(list)) return [];
  const out: { id: string; name: string }[] = [];
  for (const v of list) {
    if (!v || typeof v !== "object") continue;
    const r = v as Record<string, unknown>;
    const id = typeof r.voice_id === "string" ? r.voice_id : typeof r.id === "string" ? r.id : null;
    if (!id) continue;
    out.push({ id, name: typeof r.name === "string" ? r.name : id });
  }
  return out.slice(0, 200);
}

export async function voicelabVoices(apiKey: string, fetchImpl?: typeof fetch): Promise<{ id: string; name: string }[]> {
  const res = await fetchWithTimeout(
    `${BASE}/v1/voices?language=uz`,
    { headers: { Authorization: `Bearer ${apiKey}` } },
    8000,
    fetchImpl,
  );
  if (!res.ok) throw new ProviderHttpError("VoiceLab voices", res.status);
  return parseVoicelabVoices(await res.json());
}
