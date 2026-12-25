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
  /** Daraja imtihoni: nazariya va test yo'q, faqat qiyinroq qo'ng'iroq. */
  kind?: "exam";
  /** Maxsus dars vaziyati (kotib, norozi mijoz...) — prompts/vaziyatlar/<key>.md. */
  situation?: SituationKey;
}

/** Dars vaziyatlari: persona promptiga va baholovchiga qo'shiladi (allowlist). */
export const SITUATIONS = ["kotib", "qayta_qongiroq", "sovuq_rad", "shikoyat", "qoshimcha_sotuv", "tavsiya"] as const;
export type SituationKey = (typeof SITUATIONS)[number];

/** Dars id'sidan vaziyat (server: so'rovdagi `lesson` faqat shu orqali ishlatiladi). */
export function lessonSituation(lessonId: unknown): SituationKey | null {
  if (typeof lessonId !== "string") return null;
  return findLesson(lessonId)?.situation ?? null;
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
  /** Testdagi eng yaxshi to'g'ri javoblar soni (imtihonda null). */
  quiz: number | null;
  passed: boolean;
}

const L = (
  id: string,
  soha: SohaKey,
  persona: PersonaKey,
  level: number,
  rejim: RejimKey,
  focus?: ObjectionType,
): Lesson => ({ id, soha, persona, level, rejim, ...(focus ? { focus } : {}) });

const EXAM = (id: string, soha: SohaKey, persona: PersonaKey, level: number, rejim: RejimKey, focus?: ObjectionType): Lesson => ({
  ...L(id, soha, persona, level, rejim, focus),
  kind: "exam",
});

/** Vaziyatli dars (yoki imtihon). */
const S = (lesson: Lesson, situation: SituationKey): Lesson => ({ ...lesson, situation });

/**
 * 7 daraja × (darslar + daraja imtihoni) — typing.com kabi ketma-ketlik.
 * Eski dars id'lari saqlangan (localStorage progressi yo'qolmasin); o'tilgan
 * dars yangi bo'lim qo'shilsa ham ochiq qoladi (isLessonUnlocked).
 * Nazariya, misol va test matnlari i18n'da: dars.json → lessons.<id>.
 */
export const CURRICULUM: Unit[] = [
  {
    id: "asoslar",
    lessons: [
      L("ochilish", "mebel", "yumshoq-lekin-olmaydi", 1, "qongiroq"),
      L("ehtiyoj", "telekom", "bandman", 2, "qongiroq"),
      L("birinchi_otkaz", "mebel", "qimmatchi", 2, "qongiroq", "narx"),
      EXAM("imtihon_asoslar", "mebel", "qimmatchi", 3, "qongiroq"),
    ],
  },
  {
    id: "prezentatsiya",
    lessons: [
      L("xususiyat_foyda", "telekom", "shubhali", 2, "qongiroq", "ehtiyoj"),
      L("savol_bilan_taqdimot", "mebel", "bilagon", 3, "yuzma_yuz", "ehtiyoj"),
      L("raqobatchi_solishtirish", "bank", "bilagon", 3, "qongiroq", "raqobat"),
      EXAM("imtihon_prezentatsiya", "fmcg", "shubhali", 3, "qongiroq", "ehtiyoj"),
    ],
  },
  {
    id: "etirozlar",
    lessons: [
      L("narx_etirozi", "bozor", "qimmatchi", 3, "yuzma_yuz", "narx"),
      L("ishonch_etirozi", "bank", "shubhali", 3, "qongiroq", "ishonch"),
      L("vaqt_etirozi", "fmcg", "bandman", 3, "qongiroq", "vaqt"),
      L("qaror_etirozi", "mebel", "yumshoq-lekin-olmaydi", 3, "yuzma_yuz", "qaror"),
      EXAM("imtihon_etirozlar", "bank", "shubhali", 4, "qongiroq"),
    ],
  },
  {
    id: "yopish",
    lessons: [
      L("keyingi_qadam", "kochmas", "bandman", 4, "qongiroq"),
      L("yopish", "kochmas", "yumshoq-lekin-olmaydi", 5, "yuzma_yuz", "qaror"),
      EXAM("imtihon_yopish", "talim", "yumshoq-lekin-olmaydi", 5, "qongiroq", "qaror"),
    ],
  },
  {
    id: "telefon",
    lessons: [
      S(L("kotibdan_otish", "bozor", "bandman", 3, "qongiroq"), "kotib"),
      S(L("sovuq_rad", "telekom", "bandman", 4, "qongiroq", "ehtiyoj"), "sovuq_rad"),
      S(L("qayta_qongiroq", "mebel", "yumshoq-lekin-olmaydi", 3, "qongiroq", "vaqt"), "qayta_qongiroq"),
      S(EXAM("imtihon_telefon", "fmcg", "bandman", 4, "qongiroq"), "kotib"),
    ],
  },
  {
    id: "mijoz",
    lessons: [
      S(L("norozi_mijoz", "mebel", "shubhali", 3, "yuzma_yuz", "ishonch"), "shikoyat"),
      S(L("qoshimcha_sotuv", "bozor", "qimmatchi", 3, "yuzma_yuz", "narx"), "qoshimcha_sotuv"),
      S(L("tavsiya_sorash", "talim", "yumshoq-lekin-olmaydi", 2, "qongiroq"), "tavsiya"),
      S(EXAM("imtihon_mijoz", "kochmas", "qimmatchi", 5, "yuzma_yuz", "ishonch"), "shikoyat"),
    ],
  },
  {
    id: "ustalik",
    lessons: [
      L("bilagon_mijoz", "talim", "bilagon", 4, "qongiroq"),
      L("aralash_savdo", "kochmas", "qimmatchi", 5, "yuzma_yuz", "qaror"),
      L("b2b_qaror", "bozor", "bilagon", 5, "qongiroq", "raqobat"),
      EXAM("imtihon_ustalik", "bozor", "bilagon", 6, "qongiroq"),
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
  /** Testdagi eng yaxshi to'g'ri javoblar soni. */
  quiz?: number;
}
export type LessonStore = Record<string, LessonRecord>;

const LESSON_KEY = "sotibkor_lessons";
/** Mashq "o'tilgan" hisoblanadigan minimal ball (reja: 75). */
export const LESSON_PASS_SCORE = 75;
/** Testdagi savollar soni va o'tish uchun kerakli to'g'ri javoblar. */
export const QUIZ_SIZE = 3;
export const QUIZ_PASS = 2;

export function starsForScore(score: number): number {
  if (score >= 93) return 3;
  if (score >= 85) return 2;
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
    ...prev,
    best: Math.max(prev?.best ?? 0, total),
    last: total,
    timeSec: (prev?.timeSec ?? 0) + Math.max(0, Math.round(durationSec)),
  };
  writeStore(store);
}

function writeStore(store: LessonStore): void {
  try {
    window.localStorage.setItem(LESSON_KEY, JSON.stringify(store));
  } catch {
    /* localStorage to'la yoki yo'q — e'tiborsiz */
  }
}

/** Dars sahifasidagi test natijasi (eng yaxshisi saqlanadi). */
export function recordQuizResult(lessonId: string, correct: number): void {
  const lesson = findLesson(lessonId);
  if (typeof window === "undefined" || !lesson || lesson.kind === "exam") return;
  const store = readLessonStore();
  const prev = store[lessonId];
  const c = Math.max(0, Math.min(QUIZ_SIZE, Math.round(correct)));
  store[lessonId] = {
    best: prev?.best ?? 0,
    last: prev?.last ?? 0,
    timeSec: prev?.timeSec ?? 0,
    quiz: Math.max(prev?.quiz ?? 0, c),
  };
  writeStore(store);
}

/** Dars o'tildimi: mashqda ≥ 75 va (imtihon bo'lmasa) testda ≥ 2/3. */
export function isLessonPassed(id: string, store: LessonStore = readLessonStore()): boolean {
  const lesson = findLesson(id);
  const rec = store[id];
  if (!lesson || !rec) return false;
  const practiceOk = typeof rec.best === "number" && rec.best >= LESSON_PASS_SCORE;
  if (lesson.kind === "exam") return practiceOk;
  return practiceOk && (rec.quiz ?? 0) >= QUIZ_PASS;
}

export function lessonProgress(
  id: string,
  store: LessonStore = readLessonStore(),
): LessonProgress {
  const rec = store[id];
  const exam = findLesson(id)?.kind === "exam";
  const quiz = exam ? null : (rec?.quiz ?? 0);
  if (!rec) {
    return { completion: 0, stars: 0, maxStars: 3, score: null, timeSec: 0, quiz: exam ? null : 0, passed: false };
  }
  const best = typeof rec.best === "number" ? rec.best : 0;
  const passed = isLessonPassed(id, store);
  // Imtihon: faqat ball. Dars: test 30% + mashq 70% (o'tmaguncha 100 ga yetmaydi).
  const practicePart = Math.min(1, best / LESSON_PASS_SCORE);
  const quizPart = quiz === null ? 0 : Math.min(1, quiz / QUIZ_PASS);
  const raw = exam ? practicePart : quizPart * 0.3 + practicePart * 0.7;
  return {
    completion: passed ? 100 : Math.min(99, Math.round(raw * 100)),
    stars: starsForScore(best),
    maxStars: 3,
    score: rec.last > 0 ? rec.last : best > 0 ? best : null,
    timeSec: typeof rec.timeSec === "number" ? rec.timeSec : 0,
    quiz,
    passed,
  };
}

/** Dars ochiqmi (oldingi dars tugagan bo'lsa) — typing.com ketma-ketligi. */
export function isLessonUnlocked(
  lessonId: string,
  store: LessonStore = readLessonStore(),
): boolean {
  const idx = ALL_LESSONS.findIndex((l) => l.id === lessonId);
  if (idx <= 0) return true;
  if (isLessonPassed(lessonId, store)) return true;
  const prev = ALL_LESSONS[idx - 1];
  return isLessonPassed(prev.id, store);
}

/** Keyingi dars (kurs tartibida) yoki oxirgisi bo'lsa null. */
export function nextLesson(id: string): Lesson | null {
  const idx = ALL_LESSONS.findIndex((l) => l.id === id);
  return idx >= 0 && idx < ALL_LESSONS.length - 1 ? ALL_LESSONS[idx + 1] : null;
}

export function unitOf(id: string): Unit | undefined {
  return CURRICULUM.find((u) => u.lessons.some((l) => l.id === id));
}

/** O'tilgan darajalar (imtihoni o'tilgan unit'lar) — sertifikat va portfolio uchun. */
export function passedUnits(store: LessonStore = readLessonStore()): string[] {
  return CURRICULUM.filter((u) =>
    u.lessons.some((l) => l.kind === "exam" && isLessonPassed(l.id, store)),
  ).map((u) => u.id);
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

/** Trener havolasi: dars parametrlari + natija shu darsga yoziladi. */
/**
 * Dars mashqiga havola. `nicheKey` berilsa, mashq foydalanuvchi tanlagan sohada
 * (kutubxona ssenariysi) o'tadi — har soha uchun alohida dars yo'li.
 */
export function lessonTrainerHref(l: Lesson, nicheKey?: string | null): string {
  const q = new URLSearchParams({
    soha: l.soha,
    persona: l.persona,
    level: String(l.level),
    rejim: l.rejim,
    lesson: l.id,
  });
  if (l.focus) q.set("focus", l.focus);
  if (nicheKey) q.set("ssenariy", `niche:${nicheKey}`);
  return `/trener?${q.toString()}`;
}
