/**
 * So'rov vaqtidagi provayder holati: kalitlar admin paneldan (baza) yoki env'dan.
 * config.ts dagi sinxron `has*` funksiyalar faqat env'ga qaraydi (build/test);
 * API route'lar shu modul orqali bazadagi kalitlarni ham ko'radi.
 */

import { hasSupabaseAuth } from "@/lib/config";
import { AISHA_DEFAULT_BASE_URL, type AishaCreds } from "@/lib/aisha";
import { getSecrets } from "./store";
import { masterSecret, realtimeSecretFrom } from "./crypto";
import type { SecretKey } from "./catalog";

export type Creds = Partial<Record<SecretKey, string>>;

export async function loadCreds(): Promise<Creds> {
  return getSecrets();
}

/** Aisha manzili: env (eski o'rnatishlar) yoki rasmiy standart. Faqat HTTPS (dev'da http ham). */
export function aishaBaseUrl(raw = process.env.AISHA_BASE_URL): string | null {
  const value = raw || AISHA_DEFAULT_BASE_URL;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || (url.protocol === "http:" && process.env.NODE_ENV !== "production")) {
      return value.replace(/\/$/, "");
    }
  } catch {
    /* noto'g'ri manzil */
  }
  return null;
}

/** Aisha chaqiruvi uchun kalit + manzil; birortasi yo'q bo'lsa null. */
export function aishaCreds(creds: Creds): Required<AishaCreds> | null {
  const baseUrl = aishaBaseUrl();
  if (!creds.aisha_api_key || !baseUrl) return null;
  return { apiKey: creds.aisha_api_key, baseUrl };
}

/**
 * Mijoz personasi qaysi LLM'da: LLM_PROVIDER=anthropic va kalit bo'lsa Claude,
 * aks holda OpenAI (kalit bo'lsa), bo'lmasa Claude (kalit bo'lsa), bo'lmasa mock.
 */
export function personaProviderFor(
  creds: Creds,
  preferred = process.env.LLM_PROVIDER,
): "anthropic" | "openai" | "mock" {
  const anthropic = !!creds.anthropic_api_key;
  const openai = !!creds.openai_api_key;
  if (preferred === "anthropic" && anthropic) return "anthropic";
  if (openai) return "openai";
  if (anthropic && preferred !== "openai") return "anthropic";
  return "mock";
}

/** Jonli STT token imzosi: alohida REALTIME_STT_SECRET yoki asosiy sirdan olingan. */
export function realtimeSecret(): string | null {
  const explicit = process.env.REALTIME_STT_SECRET || "";
  if (explicit.length >= 32) return explicit;
  const master = masterSecret();
  return master ? realtimeSecretFrom(master) : null;
}

/** Ommaviy holat (health, readiness) — qiymatlar emas, faqat "bor/yo'q". */
export async function providerReadiness(): Promise<{
  openai: boolean;
  anthropic: boolean;
  aisha: boolean;
  elevenlabs: boolean;
  voicelab: boolean;
  voice: boolean;
}> {
  const creds = await loadCreds();
  const llm = personaProviderFor(creds) !== "mock";
  const aisha = !!aishaCreds(creds);
  return {
    openai: !!creds.openai_api_key,
    anthropic: !!creds.anthropic_api_key,
    aisha,
    elevenlabs: !!creds.elevenlabs_api_key,
    voicelab: !!creds.voicelab_api_key,
    voice: llm && aisha && hasSupabaseAuth(),
  };
}
