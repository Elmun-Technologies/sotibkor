/**
 * AI xarajati: model narxlari (USD / 1 mln token) va bitta so'rov narxi.
 * Narxlar provayderlarning ochiq narx sahifalaridan (2026-12); o'zgarsa shu
 * jadvalni yangilang. Aisha (STT/TTS) narxi ochiq emas — env orqali beriladi.
 */

export interface ModelPrice {
  input: number;
  output: number;
  cachedInput: number;
}

export const MODEL_PRICES: Record<string, ModelPrice> = {
  "gpt-4o-mini": { input: 0.15, output: 0.6, cachedInput: 0.075 },
  "gpt-4o": { input: 2.5, output: 10, cachedInput: 1.25 },
  "gpt-4.1-mini": { input: 0.4, output: 1.6, cachedInput: 0.1 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5, cachedInput: 0.01 },
  "claude-sonnet-5-6": { input: 2, output: 10, cachedInput: 0.1 },
  "claude-opus-5-6": { input: 4, output: 20, cachedInput: 0.2 },
  "claude-opus-5-5": { input: 4, output: 20, cachedInput: 0.2 },
};

/** Model nomi sanali/variantli bo'lsa ham (gpt-4o-mini-2024-07-18) mos narxni topadi. */
export function priceFor(model: string): ModelPrice | null {
  if (MODEL_PRICES[model]) return MODEL_PRICES[model];
  const key = Object.keys(MODEL_PRICES)
    .sort((a, b) => b.length - a.length)
    .find((k) => model.startsWith(k));
  return key ? MODEL_PRICES[key] : null;
}

export interface TokenUsage {
  input: number;
  cached: number;
  output: number;
}

/** Narx mikro-dollarda (1 USD = 1 000 000). `input` keshlangan tokenlarni ham o'z ichiga oladi. */
export function tokenCostMicros(model: string, u: TokenUsage): number {
  const p = priceFor(model);
  if (!p) return 0;
  const fresh = Math.max(0, u.input - u.cached);
  return Math.round(fresh * p.input + u.cached * p.cachedInput + u.output * p.output);
}

function envNumber(name: string): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : 0;
}

/** Aisha STT: `AISHA_STT_USD_PER_MIN` (bo'sh bo'lsa 0 — faqat soniyalar yoziladi). */
export function sttCostMicros(seconds: number): number {
  return Math.round((seconds / 60) * envNumber("AISHA_STT_USD_PER_MIN") * 1e6);
}

/** Aisha TTS: `AISHA_TTS_USD_PER_1K_CHARS`. */
export function ttsCostMicros(chars: number): number {
  return Math.round((chars / 1000) * envNumber("AISHA_TTS_USD_PER_1K_CHARS") * 1e6);
}

/** Audio davomiyligini fayl hajmidan taxmin qiladi (16 kHz mono WAV ≈ 32 KB/s, Opus ≈ 2 KB/s). */
export function estimateAudioSeconds(bytes: number, mime: string): number {
  const m = mime.toLowerCase();
  if (m.includes("wav")) return Math.max(0, (bytes - 44) / 32000);
  if (m.includes("mpeg") || m.includes("mp3")) return bytes / 16000;
  return bytes / 4000;
}
