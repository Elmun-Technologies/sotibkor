/**
 * /api/score natijasini server xotirasida sessiya bo'yicha saqlaydi, shunda
 * /api/session `finish` klient yuborgan ballga ishonmaydi (avval istalgan
 * foydalanuvchi total=100, closed=true yozib qo'ya olardi — arxiv, ROP
 * statistikasi va kelajakdagi reyting uchun xavfli).
 *
 * Bir nusxali (single-replica) Dokploy deploy uchun yetarli. Bir nechta
 * replica bo'lsa — Redis yoki DB jadvaliga ko'chirish kerak; cache topilmasa
 * finish baribir serverda qayta baholaydi (to'g'rilik saqlanadi).
 */

import type { ScoreResult } from "./scoring";

const TTL_MS = 60 * 60 * 1000;
const MAX_ENTRIES = 5000;

type Entry = { score: ScoreResult; at: number };

const g = globalThis as typeof globalThis & {
  __sotibkorScoreCache?: Map<string, Entry>;
};
const cache = g.__sotibkorScoreCache ?? (g.__sotibkorScoreCache = new Map());

function key(userId: string, sessionId: string): string {
  return `${userId}:${sessionId}`;
}

export function rememberScore(
  userId: string,
  sessionId: string,
  score: ScoreResult,
  now = Date.now(),
): void {
  if (cache.size >= MAX_ENTRIES) {
    for (const [k, v] of cache) {
      if (now - v.at > TTL_MS || cache.size >= MAX_ENTRIES) cache.delete(k);
      if (cache.size < MAX_ENTRIES * 0.9) break;
    }
  }
  cache.set(key(userId, sessionId), { score, at: now });
}

/** Saqlangan ballni bir marta oladi (va o'chiradi). Muddati o'tgan bo'lsa null. */
export function takeScore(
  userId: string,
  sessionId: string,
  now = Date.now(),
): ScoreResult | null {
  const k = key(userId, sessionId);
  const e = cache.get(k);
  if (!e) return null;
  cache.delete(k);
  return now - e.at > TTL_MS ? null : e.score;
}
