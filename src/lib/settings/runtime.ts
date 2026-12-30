/**
 * So'rov vaqtidagi provayder holati: kalitlar admin paneldan (baza) yoki env'dan.
 * config.ts dagi sinxron `has*` funksiyalar faqat env'ga qaraydi (build/test);
 * API route'lar shu modul orqali bazadagi kalitlarni ham ko'radi.
 */

import { AISHA_DEFAULT_BASE_URL, type AishaCreds } from "@/lib/aisha";
import { getSecrets } from "./store";
import { masterSecret, realtimeSecretFrom } from "./crypto";
import type { SecretKey } from "./catalog";
import { MODEL_SUGGESTIONS, type AppConfig, type LlmProvider } from "./config";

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

export interface LlmChoice {
  provider: LlmProvider;
  model: string;
  apiKey: string;
}

function keyFor(provider: LlmProvider, creds: Creds): string | undefined {
  return provider === "anthropic" ? creds.anthropic_api_key : creds.openai_api_key;
}

/**
 * Paneldagi tanlov (persona yoki baholovchi). Tanlangan provayder kaliti bo'lmasa
 * ikkinchisi o'z standart modeli bilan (suhbat to'xtab qolmasin), ikkalasi ham
 * bo'lmasa null (mock rejim).
 */
export function llmChoice(cfg: AppConfig, role: "persona" | "score", creds: Creds): LlmChoice | null {
  const want = cfg[role];
  const key = keyFor(want.provider, creds);
  if (key) return { provider: want.provider, model: want.model, apiKey: key };
  const other: LlmProvider = want.provider === "anthropic" ? "openai" : "anthropic";
  const otherKey = keyFor(other, creds);
  if (otherKey) return { provider: other, model: MODEL_SUGGESTIONS[other][0], apiKey: otherKey };
  return null;
}

/** Jonli STT token imzosi: alohida REALTIME_STT_SECRET yoki asosiy sirdan olingan. */
export function realtimeSecret(): string | null {
  const explicit = process.env.REALTIME_STT_SECRET || "";
  if (explicit.length >= 32) return explicit;
  const master = masterSecret();
  return master ? realtimeSecretFrom(master) : null;
}
