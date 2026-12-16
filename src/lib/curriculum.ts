/**
 * O'quv dasturi (curriculum) — typing.com uslubidagi strukturali ta'lim yo'li.
 * Unit'lar → ketma-ket darslar; har dars sotuv ko'nikmasiga qaratilgan
 * (soha/persona/level/rejim + fokus e'tiroz turi). Progress shu qurilmada
 * (localStorage) saqlanadi; Supabase sinxronizatsiyasi keyingi bosqich.
 */

import type { PersonaKey, RejimKey, SohaKey } from "./content";
import type { ObjectionType } from "./coach";

export interface Lesson {
  id: string;
  soha: SohaKey;
  persona: PersonaKey;
  level: number;
  rejim: RejimKey;
  /** Fokus e'tiroz turi (targetlangan mashq). */
  focus?: ObjectionType;
}

export interface Unit {
  id: string;
  lessons: Lesson[];
}

export interface LessonProgress {
  completion: number; // 0..100
  stars: number;
  maxStars: number;
  score: number | null; // oxirgi ball 0..100
  timeSec: number;
}

/** 3 unit × 3 dars — asoslardan ustalikkacha. */
export const CURRICULUM: Unit[] = [
  {
    id: "asoslar",
    lessons: [
      {
        id: "ochilish",
        soha: "mebel",
        persona: "yumshoq-lekin-olmaydi",
        level: 1,
        rejim: "qongiroq",
      },
      {
        id: "ehtiyoj",
        soha: "telekom",
        persona: "bandman",
        level: 2,
        rejim: "qongiroq",
      },
      {
        id: "birinchi_otkaz",
        soha: "mebel",
        persona: "qimmatchi",
        level: 2,
        rejim: "qongiroq",
        focus: "narx",
      },
    ],
  },
  {
    id: "etirozlar",
    lessons: [
      {
        id: "narx_etirozi",
        soha: "bozor",
        persona: "qimmatchi",
        level: 3,
        rejim: "yuzma_yuz",
        focus: "narx",
      },
      {
        id: "ishonch_etirozi",
        soha: "bank",
        persona: "shubhali",
        level: 3,
        rejim: "qongiroq",
        focus: "ishonch",
      },
      {
        id: "vaqt_etirozi",
        soha: "fmcg",
        persona: "bandman",
        level: 3,
        rejim: "qongiroq",
        focus: "vaqt",
      },
    ],
  },
  {
    id: "ustalik",
    lessons: [
      {
        id: "bilagon_mijoz",
        soha: "talim",
        persona: "bilagon",
        level: 4,
        rejim: "qongiroq",
      },
      {
        id: "aralash_savdo",
        soha: "kochmas",
        persona: "qimmatchi",
        level: 5,
        rejim: "yuzma_yuz",
        focus: "qaror",
      },
      {
        id: "yopish",
        soha: "kochmas",
        persona: "yumshoq-lekin-olmaydi",
        level: 6,
        rejim: "yuzma_yuz",
        focus: "qaror",
      },
    ],
  },
];

export const ALL_LESSONS: Lesson[] = CURRICULUM.flatMap((u) => u.lessons);

export function findLesson(id: string): Lesson | undefined {
  return ALL_LESSONS.find((l) => l.id === id);
}

/**
 * Dars progressi — shu qurilmada (localStorage) saqlanadi. Avval bu yerda
 * qattiq kodlangan MOCK progress bor edi: har yangi foydalanuvchi 1–3 darsni
 * "tugatgan" bo'lib ko'rinar, 5–9 darslar esa hech qachon ochilmasdi (hech
 * narsa progress yozmasdi). Endi trener dars natijasini `recordLessonResult`
 * orqali yozadi.
 */
export interface LessonRecord {
  /** Eng yaxshi ball 0..100. */
  best: number;
  /** Oxirgi ball 0..100. */
  last: number;
  /** Jami mashq vaqti (soniya). */
  timeSec: number;
}
export type LessonStore = Record<string, LessonRecord>;

const LESSON_KEY = "sotibkor_lessons";
/** Dars "o'tilgan" hisoblanadigan minimal ball. */
export const LESSON_PASS_SCORE = 50;

export function starsForScore(score: number): number {
  if (score >= 85) return 3;
  if (score >= 70) return 2;
  if (score >= LESSON_PASS_SCORE) return 1;
  return 0;
}

export function readLessonStore(): LessonStore {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(LESSON_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as LessonStore)
      : {};
  } catch {
    return {};
  }
}

/** Trener yakunida chaqiriladi: dars natijasini saqlaydi. */
export function recordLessonResult(
  lessonId: string,
  score: number,
  durationSec: number,
): void {
  if (typeof window === "undefined" || !findLesson(lessonId)) return;
  const store = readLessonStore();
  const prev = store[lessonId];
  const total = Math.max(0, Math.min(100, Math.round(score)));
  store[lessonId] = {
    best: Math.max(prev?.best ?? 0, total),
    last: total,
    timeSec: (prev?.timeSec ?? 0) + Math.max(0, Math.round(durationSec)),
  };
  try {
    window.localStorage.setItem(LESSON_KEY, JSON.stringify(store));
  } catch {
    /* localStorage to'la yoki yo'q — e'tiborsiz */
  }
}

export function lessonProgress(
  id: string,
  store: LessonStore = readLessonStore(),
): LessonProgress {
  const rec = store[id];
  if (!rec || typeof rec.best !== "number") {
    return { completion: 0, stars: 0, maxStars: 3, score: null, timeSec: 0 };
  }
  const passed = rec.best >= LESSON_PASS_SCORE;
  return {
    // O'tilmagan urinish: progress ball bo'yicha (100 ga yetmaydi).
    completion: passed ? 100 : Math.min(99, Math.max(1, rec.best)),
    stars: starsForScore(rec.best),
    maxStars: 3,
    score: typeof rec.last === "number" ? rec.last : rec.best,
    timeSec: typeof rec.timeSec === "number" ? rec.timeSec : 0,
  };
}

/** Dars ochiqmi (oldingi dars tugagan bo'lsa) — typing.com ketma-ketligi. */
export function isLessonUnlocked(
  lessonId: string,
  store: LessonStore = readLessonStore(),
): boolean {
  const idx = ALL_LESSONS.findIndex((l) => l.id === lessonId);
  if (idx <= 0) return true;
  const prev = ALL_LESSONS[idx - 1];
  return lessonProgress(prev.id, store).completion >= 100;
}

export function curriculumStars(store: LessonStore = readLessonStore()): {
  earned: number;
  total: number;
} {
  let earned = 0;
  let total = 0;
  for (const l of ALL_LESSONS) {
    const p = lessonProgress(l.id, store);
    earned += p.stars;
    total += p.maxStars;
  }
  return { earned, total };
}
