/**
 * Provayder kalitlarini shifrlash (AES-256-GCM).
 *
 * Asosiy sir faqat muhitda: SETTINGS_ENCRYPTION_KEY (kamida 32 belgi,
 * `openssl rand -hex 32`). Undan HKDF-SHA256 bilan maqsadga qarab alohida
 * kalitlar olinadi ("secrets" — bazadagi kalitlar, "realtime-stt" — jonli STT
 * tokeni imzosi). Shifrlangan qiymatga yozuv nomi AAD sifatida bog'lanadi:
 * bir qatordagi shifrni boshqa nomli qatorga ko'chirib bo'lmaydi.
 *
 * Format: "v1.<iv>.<ciphertext>.<tag>" (base64url). realtime/stt-proxy.mjs xuddi
 * shu formatni o'qiydi — o'zgartirsangiz ikkalasini birga o'zgartiring
 * (settingsCrypto.test.ts tekshiradi).
 */

import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

export const MASTER_ENV = "SETTINGS_ENCRYPTION_KEY";
export const MIN_MASTER_LENGTH = 32;
const SALT = "sotibkor-settings-v1";
const VERSION = "v1";

/** Muhitdagi asosiy sir (yetarlicha uzun bo'lmasa — null, bazadagi kalitlar o'chiq). */
export function masterSecret(raw: string | undefined = process.env[MASTER_ENV]): string | null {
  const v = (raw ?? "").trim();
  return v.length >= MIN_MASTER_LENGTH ? v : null;
}

export function deriveKey(master: string, purpose: string): Buffer {
  return Buffer.from(hkdfSync("sha256", master, SALT, purpose, 32));
}

export function encryptSecret(name: string, plaintext: string, master: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", deriveKey(master, "secrets"), iv);
  cipher.setAAD(Buffer.from(name, "utf8"));
  const ct = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64url"), ct.toString("base64url"), tag.toString("base64url")].join(".");
}

/** Noto'g'ri sir, buzilgan yoki boshqa nomdagi shifr — null (xato tashlamaydi). */
export function decryptSecret(name: string, payload: string, master: string): string | null {
  try {
    const [version, ivB64, ctB64, tagB64] = payload.split(".");
    if (version !== VERSION || !ivB64 || !ctB64 || !tagB64) return null;
    const iv = Buffer.from(ivB64, "base64url");
    const tag = Buffer.from(tagB64, "base64url");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const decipher = createDecipheriv("aes-256-gcm", deriveKey(master, "secrets"), iv);
    decipher.setAAD(Buffer.from(name, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(Buffer.from(ctB64, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** Jonli STT token imzosi uchun sir: alohida env berilmasa asosiy sirdan olinadi. */
export function realtimeSecretFrom(master: string): string {
  return deriveKey(master, "realtime-stt").toString("hex");
}

/** Admin panelda ko'rsatiladigan qism — faqat oxirgi 4 belgi. */
export function lastFour(value: string): string {
  return value.length > 8 ? value.slice(-4) : "";
}
