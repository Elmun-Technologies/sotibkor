/**
 * ElevenLabs TTS/STT — rasmiy API (elevenlabs.io/docs/api-reference, 2026-12):
 *  - TTS: POST https://api.elevenlabs.io/v1/text-to-speech/{voice_id}?output_format=mp3_44100_128
 *    JSON { text, model_id, language_code } → audio (mp3). Auth: `xi-api-key`.
 *    O'zbekcha: eleven_v4, eleven_v4_turbo, eleven_v3, eleven_v3_conversational
 *    (multilingual_v2 va flash_v2.5'da o'zbek yo'q).
 *  - STT: POST /v1/speech-to-text multipart { model_id, file, language_code } → { text }.
 * Kalit faqat serverda (src/lib/settings), brauzerga chiqmaydi.
 */

import { fetchWithTimeout } from "@/lib/fetchDeadline";

const BASE = "https://api.elevenlabs.io";
const TTS_TIMEOUT_MS = 5000;
const STT_TIMEOUT_MS = 10_000;

export interface ElevenCreds {
  apiKey: string;
}

export class ProviderHttpError extends Error {
  constructor(
    public provider: string,
    public status: number,
  ) {
    super(`${provider} xatosi (${status})`);
  }
}

export function elevenTtsRequest(
  text: string,
  opts: { apiKey: string; voiceId: string; model: string },
): { url: string; init: RequestInit } {
  return {
    url: `${BASE}/v1/text-to-speech/${encodeURIComponent(opts.voiceId)}?output_format=mp3_44100_128`,
    init: {
      method: "POST",
      headers: { "xi-api-key": opts.apiKey, "Content-Type": "application/json", Accept: "audio/mpeg" },
      body: JSON.stringify({ text, model_id: opts.model, language_code: "uz" }),
    },
  };
}

export async function elevenTextToSpeech(
  text: string,
  opts: { apiKey: string; voiceId: string; model: string; fetchImpl?: typeof fetch },
): Promise<{ audio: ArrayBuffer; mimeType: string; latencyMs: number }> {
  const started = Date.now();
  const req = elevenTtsRequest(text, opts);
  const res = await fetchWithTimeout(req.url, req.init, TTS_TIMEOUT_MS, opts.fetchImpl);
  if (!res.ok) {
    await res.arrayBuffer().catch(() => null);
    throw new ProviderHttpError("ElevenLabs TTS", res.status);
  }
  const audio = await res.arrayBuffer();
  const ct = res.headers.get("Content-Type") || "";
  return { audio, mimeType: ct.startsWith("audio/") ? ct : "audio/mpeg", latencyMs: Date.now() - started };
}

export async function elevenSpeechToText(
  audio: ArrayBuffer,
  mimeType: string,
  opts: { apiKey: string; model: string; fetchImpl?: typeof fetch },
): Promise<{ text: string; latencyMs: number }> {
  const started = Date.now();
  const form = new FormData();
  form.append("model_id", opts.model);
  form.append("language_code", "uz");
  form.append("file", new Blob([audio], { type: mimeType }), `audio.${mimeType.includes("wav") ? "wav" : "webm"}`);
  const res = await fetchWithTimeout(
    `${BASE}/v1/speech-to-text`,
    { method: "POST", headers: { "xi-api-key": opts.apiKey }, body: form },
    STT_TIMEOUT_MS,
    opts.fetchImpl,
  );
  if (!res.ok) {
    await res.arrayBuffer().catch(() => null);
    throw new ProviderHttpError("ElevenLabs STT", res.status);
  }
  const data = (await res.json()) as { text?: unknown };
  return { text: typeof data.text === "string" ? data.text : "", latencyMs: Date.now() - started };
}

/** Akkauntdagi ovozlar (admin panelda tanlash uchun). GET /v1/voices → { voices: [{ voice_id, name }] }. */
export async function elevenVoices(apiKey: string, fetchImpl?: typeof fetch): Promise<{ id: string; name: string }[]> {
  const res = await fetchWithTimeout(`${BASE}/v1/voices`, { headers: { "xi-api-key": apiKey } }, 8000, fetchImpl);
  if (!res.ok) throw new ProviderHttpError("ElevenLabs voices", res.status);
  const data = (await res.json()) as { voices?: { voice_id?: unknown; name?: unknown }[] };
  return (data.voices ?? [])
    .filter((v) => typeof v.voice_id === "string")
    .map((v) => ({ id: String(v.voice_id), name: typeof v.name === "string" ? v.name : String(v.voice_id) }))
    .slice(0, 200);
}
