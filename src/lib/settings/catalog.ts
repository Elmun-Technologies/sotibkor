/**
 * Admin paneldan kiritiladigan provayder kalitlari ro'yxati.
 * Brauzerda ham import qilinadi — bu yerda hech qanday qiymat yo'q, faqat tavsif.
 *
 * Yangi provayder kaliti = shu ro'yxatga bitta yozuv + i18n `admin.settings.secrets.<nom>`.
 * Muhit o'zgaruvchisi (env) zaxira sifatida qoladi: bazada bo'lmasa env o'qiladi.
 */

export const SECRET_KEYS = [
  "aisha_api_key",
  "voicelab_api_key",
  "elevenlabs_api_key",
  "anthropic_api_key",
  "openai_api_key",
] as const;

export type SecretKey = (typeof SECRET_KEYS)[number];

export type ProviderId = "aisha" | "voicelab" | "elevenlabs" | "anthropic" | "openai";

export interface SecretDef {
  env: string;
  provider: ProviderId;
  /** Kalit olinadigan rasmiy sahifa. */
  consoleUrl: string;
}

export const SECRET_DEFS: Record<SecretKey, SecretDef> = {
  aisha_api_key: { env: "AISHA_API_KEY", provider: "aisha", consoleUrl: "https://voicelab.uz/app" },
  voicelab_api_key: { env: "VOICELAB_API_KEY", provider: "voicelab", consoleUrl: "https://voicelab.uz/app" },
  elevenlabs_api_key: {
    env: "ELEVENLABS_API_KEY",
    provider: "elevenlabs",
    consoleUrl: "https://elevenlabs.io/app/settings/api-keys",
  },
  anthropic_api_key: {
    env: "ANTHROPIC_API_KEY",
    provider: "anthropic",
    consoleUrl: "https://platform.claude.com/settings/keys",
  },
  openai_api_key: { env: "OPENAI_API_KEY", provider: "openai", consoleUrl: "https://platform.openai.com/api-keys" },
};

export function isSecretKey(v: unknown): v is SecretKey {
  return typeof v === "string" && (SECRET_KEYS as readonly string[]).includes(v);
}

export type SecretValueError = "secret_empty" | "secret_too_short" | "secret_too_long" | "secret_bad_chars";

/** Kiritilgan qiymatni tozalaydi va tekshiradi (bo'shliq, boshqaruv belgilari, uzunlik). */
export function validateSecretValue(raw: unknown): { ok: true; value: string } | { ok: false; error: SecretValueError } {
  if (typeof raw !== "string") return { ok: false, error: "secret_empty" };
  const value = raw.trim();
  if (!value) return { ok: false, error: "secret_empty" };
  if (value.length < 8) return { ok: false, error: "secret_too_short" };
  if (value.length > 512) return { ok: false, error: "secret_too_long" };
  // Kalitlarda bo'shliq yoki boshqaruv belgisi bo'lmaydi (nusxalashda qo'shilib qolgan bo'lishi mumkin).
  if (!/^[\x21-\x7e]+$/.test(value)) return { ok: false, error: "secret_bad_chars" };
  return { ok: true, value };
}

export type SecretSource = "db" | "env" | "none";

/** Admin panelga qaytadigan holat — qiymatning o'zi emas. */
export interface SecretStatus {
  key: SecretKey;
  provider: ProviderId;
  env: string;
  source: SecretSource;
  last4: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface AuditEntry {
  id: number;
  createdAt: string;
  actorEmail: string | null;
  action: "secret_set" | "secret_remove" | "config_set" | "test";
  target: string;
  detail: Record<string, unknown>;
}
