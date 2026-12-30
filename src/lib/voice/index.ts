/**
 * Ovoz provayderlari bir joyda: admin panelda tanlangan STT/TTS shu yerdan
 * chaqiriladi. Route'lar provayder nomini bilmaydi — `synthesize`/`transcribe`.
 * "browser" — server ovoz bermaydi, klient Web Speech zaxirasiga o'tadi (501).
 */

import { speechToText as aishaStt, textToSpeech as aishaTts } from "@/lib/aisha";
import { aishaCreds, type Creds } from "@/lib/settings/runtime";
import { voiceFor, type AppConfig, type SttProvider, type TtsProvider, type VoiceProvider, type VoiceRole } from "@/lib/settings/config";
import { elevenSpeechToText, elevenTextToSpeech } from "./elevenlabs";
import { voicelabSpeechToText, voicelabTextToSpeech } from "./voicelab";

export interface TtsOutput {
  audio: ArrayBuffer;
  mimeType: string;
  latencyMs: number;
  provider: VoiceProvider;
  /** Xarajat yozuvi uchun: ovoz/model nomi. */
  model: string;
}

export interface SttOutput {
  text: string;
  latencyMs: number;
  provider: Exclude<SttProvider, "browser">;
  model: string;
}

/** Tanlangan provayder uchun kalit (va ovoz) bormi — yo'q bo'lsa route 501 qaytaradi. */
export function ttsReady(provider: TtsProvider, cfg: AppConfig, creds: Creds, role?: VoiceRole | null): boolean {
  if (provider === "browser") return false;
  if (provider === "aisha") return !!aishaCreds(creds);
  if (provider === "elevenlabs") return !!creds.elevenlabs_api_key && !!voiceFor(cfg, "elevenlabs", role);
  return !!creds.voicelab_api_key && !!voiceFor(cfg, "voicelab", role);
}

export function sttReady(provider: SttProvider, creds: Creds): boolean {
  if (provider === "browser") return false;
  if (provider === "aisha") return !!aishaCreds(creds);
  if (provider === "elevenlabs") return !!creds.elevenlabs_api_key;
  return !!creds.voicelab_api_key;
}

export async function synthesize(opts: {
  provider: VoiceProvider;
  text: string;
  role?: VoiceRole | null;
  /** Aniq ovoz (admin A/B sinovi uchun); bo'lmasa rol bo'yicha. */
  voice?: string | null;
  cfg: AppConfig;
  creds: Creds;
}): Promise<TtsOutput> {
  const { provider, text, cfg, creds } = opts;
  const voice = opts.voice || voiceFor(cfg, provider, opts.role);
  if (provider === "aisha") {
    const c = aishaCreds(creds);
    if (!c) throw new Error("aisha_not_configured");
    const r = await aishaTts({ text, voice: voice ?? undefined, mood: cfg.aisha.mood, speed: cfg.aisha.speed }, c);
    return { audio: r.audio, mimeType: r.mimeType, latencyMs: r.latencyMs ?? 0, provider, model: voice || "Gulnoza" };
  }
  if (!voice) throw new Error(`${provider}_voice_missing`);
  if (provider === "elevenlabs") {
    if (!creds.elevenlabs_api_key) throw new Error("elevenlabs_not_configured");
    const r = await elevenTextToSpeech(text, {
      apiKey: creds.elevenlabs_api_key,
      voiceId: voice,
      model: cfg.elevenlabs.ttsModel,
    });
    return { ...r, provider, model: cfg.elevenlabs.ttsModel };
  }
  if (!creds.voicelab_api_key) throw new Error("voicelab_not_configured");
  const r = await voicelabTextToSpeech(text, {
    apiKey: creds.voicelab_api_key,
    voiceId: voice,
    model: cfg.voicelab.ttsModel || undefined,
    speed: cfg.aisha.speed,
  });
  return { ...r, provider, model: cfg.voicelab.ttsModel || "voicelab" };
}

export async function transcribe(opts: {
  provider: Exclude<SttProvider, "browser">;
  audio: ArrayBuffer;
  mimeType: string;
  cfg: AppConfig;
  creds: Creds;
}): Promise<SttOutput> {
  const { provider, audio, mimeType, cfg, creds } = opts;
  if (provider === "aisha") {
    const c = aishaCreds(creds);
    if (!c) throw new Error("aisha_not_configured");
    const r = await aishaStt({ audio, mimeType, language: "uz" }, c);
    return { text: r.text, latencyMs: r.latencyMs ?? 0, provider, model: "stt-v1" };
  }
  if (provider === "elevenlabs") {
    if (!creds.elevenlabs_api_key) throw new Error("elevenlabs_not_configured");
    const r = await elevenSpeechToText(audio, mimeType, { apiKey: creds.elevenlabs_api_key, model: cfg.elevenlabs.sttModel });
    return { ...r, provider, model: cfg.elevenlabs.sttModel };
  }
  if (!creds.voicelab_api_key) throw new Error("voicelab_not_configured");
  const r = await voicelabSpeechToText(audio, mimeType, { apiKey: creds.voicelab_api_key });
  return { ...r, provider, model: "voicelab-stt" };
}

/** Narx (mikro-dollar): panelda kiritilgan provayder narxi bo'yicha. */
export function ttsCostMicros(cfg: AppConfig, provider: VoiceProvider, chars: number): number {
  const per1k =
    provider === "aisha"
      ? cfg.prices.aishaTtsUsdPer1k
      : provider === "elevenlabs"
        ? cfg.prices.elevenlabsTtsUsdPer1k
        : cfg.prices.voicelabTtsUsdPer1k;
  return Math.round((chars / 1000) * per1k * 1e6);
}

export function sttCostMicros(cfg: AppConfig, provider: Exclude<SttProvider, "browser">, seconds: number): number {
  const perMin =
    provider === "aisha"
      ? cfg.prices.aishaSttUsdPerMin
      : provider === "elevenlabs"
        ? cfg.prices.elevenlabsSttUsdPerMin
        : cfg.prices.voicelabSttUsdPerMin;
  return Math.round((seconds / 60) * perMin * 1e6);
}
