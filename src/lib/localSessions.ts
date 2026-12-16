/**
 * Mahalliy (mock rejim) suhbatlar tarixi — localStorage'ga saqlanadi.
 *
 * Haqiqiy Supabase yo'q bo'lganda ham foydalanuvchi o'z mashqlari tarixini
 * ko'radi ("Mening qo'ng'iroqlarim", /reyting, /arxiv kabi joylarda).
 * Supabase sozlanganida bu fonda yoziladi va haqiqiy sessiyalar bilan
 * birga ko'rsatilishi uchun mo'ljallangan (keyingi bosqich).
 */

export interface LocalSession {
  id: string;
  at: number; // epoch ms
  soha: string;
  persona: string;
  level: number;
  total: number;
  /** Eng zaif bo'lim (breakdown'dan hisoblangan) — maslahat uchun. */
  weak?: string | null;
}

import { xpForScore } from "./gamification";

const KEY = "sotibkor_sessions";

function read(): LocalSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as LocalSession[];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function write(list: LocalSession[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(list.slice(0, 100)));
  } catch {
    /* localStorage to'la yoki yo'q — e'tiborsiz */
  }
}

/** Oxirgi suhbatlar (yangidan eskiga), cheklangan soni. */
export function getSessions(limit?: number): LocalSession[] {
  const all = read().sort((a, b) => b.at - a.at);
  return typeof limit === "number" ? all.slice(0, limit) : all;
}

/** Suhbatni qo'shadi va saqlangan ro'yxatni qaytaradi. */
export function addSession(s: LocalSession): LocalSession[] {
  const next = [s, ...read()];
  write(next);
  return next;
}

/** Eng zaif bo'limni breakdown'dan topadi (eng past ball). */
export function weakestBreakdown(b: Record<string, number>): string | null {
  let minKey: string | null = null;
  let min = Infinity;
  for (const [k, v] of Object.entries(b)) {
    if (v < min) {
      min = v;
      minKey = k;
    }
  }
  return minKey;
}

/* ---- Mahalliy statistika (XP, streak) ---- */

export interface LocalStats {
  sessionsCount: number;
  xp: number;
  /** Joriy streak: bugun yoki kecha tugaydigan ketma-ket faol kunlar. */
  streakDays: number;
  /** Eng uzun streak (kun). */
  longestStreak: number;
  /** Oxirgi faol kun, foydalanuvchining mahalliy vaqtida "YYYY-MM-DD". */
  lastActive: string | null;
}

/** Epoch ms → foydalanuvchining mahalliy sanasi "YYYY-MM-DD" (UTC emas — Toshkent UTC+5). */
export function localDay(ms: number): string {
  const d = new Date(ms);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

function dayNumber(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Sof funksiya: sessiyalardan XP va streak hisoblaydi (test qilinadi). */
export function statsFromSessions(
  sessions: LocalSession[],
  todayISO: string,
  xpFor: (s: LocalSession) => number,
): LocalStats {
  const days = Array.from(new Set(sessions.map((s) => localDay(s.at))))
    .map(dayNumber)
    .sort((a, b) => a - b);
  let longest = 0;
  let run = 0;
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] - days[i - 1] === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const today = dayNumber(todayISO);
  const last = days.length ? days[days.length - 1] : null;
  // Oxirgi faol kun bugun yoki kecha bo'lsa — streak davom etmoqda.
  const current = last !== null && today - last <= 1 ? run : 0;
  return {
    sessionsCount: sessions.length,
    xp: sessions.reduce((sum, s) => sum + xpFor(s), 0),
    streakDays: current,
    longestStreak: longest,
    lastActive: sessions.length
      ? localDay(Math.max(...sessions.map((s) => s.at)))
      : null,
  };
}

/** Shu qurilmadagi suhbatlardan statistika. */
export function getLocalStats(now: number = Date.now()): LocalStats {
  return statsFromSessions(read(), localDay(now), (s) =>
    xpForScore(s.total, { personaLevel: s.level }),
  );
}
