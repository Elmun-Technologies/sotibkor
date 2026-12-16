/**
 * Baholash (scoring) — tugagan suhbat transkriptini baholovchi LLM'ga uzatib,
 * rubrika bo'yicha JSON natijani oladi va validatsiya qiladi.
 *
 * SKELETON: to'liq implementatsiya issue #4 da. Rubrika va JSON formati:
 * docs/SCORING.md, baholovchi prompti: prompts/scoring/baholovchi.md.
 */

import { completeOnce, loadPrompt } from "./llm";
import type { ChatTurn } from "./llm";
import { xpForScore } from "./gamification";

/** docs/SCORING.md rubrikasi bo'yicha bo'lim ballari. */
export interface ScoreBreakdown {
  salomlashish: number; // 0..10
  ehtiyoj_aniqlash: number; // 0..20
  otkazlarga_ishlov: number; // 0..30
  closing: number; // 0..20
  ohang: number; // 0..20
}

export interface ScoreMistake {
  quote: string; // transkriptdan aniq iqtibos
  why: string; // nega xato
  better: string; // "bunday desang yaxshi bo'lardi" namunasi
}

export interface ScoreResult {
  total: number; // 0..100
  breakdown: ScoreBreakdown;
  mistakes: ScoreMistake[]; // 2..3
  strengths: string[]; // 1..2
  closed: boolean; // mijoz sotib olishga rozi bo'ldimi
  xp_awarded: number;
}

const BREAKDOWN_KEYS: (keyof ScoreBreakdown)[] = [
  "salomlashish",
  "ehtiyoj_aniqlash",
  "otkazlarga_ishlov",
  "closing",
  "ohang",
];

/** Baholovchi JSON javobini parse va sxema bo'yicha tekshiradi. */
export function parseScore(raw: string): ScoreResult {
  // Ba'zan model ```json ... ``` bilan o'raydi — tozalaymiz.
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();

  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new Error("Baholovchi noto'g'ri JSON qaytardi.");
  }

  const d = data as Record<string, unknown>;
  const breakdown = d.breakdown as Record<string, unknown> | undefined;
  if (!breakdown) throw new Error("breakdown yo'q.");

  const MAX_BY_KEY: Record<keyof ScoreBreakdown, number> = {
    salomlashish: 10,
    ehtiyoj_aniqlash: 20,
    otkazlarga_ishlov: 30,
    closing: 20,
    ohang: 20,
  };
  for (const key of BREAKDOWN_KEYS) {
    const value = breakdown[key];
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > MAX_BY_KEY[key]
    ) {
      throw new Error(`breakdown.${key} diapazondan tashqarida.`);
    }
  }

  const total = d.total;
  if (
    typeof total !== "number" ||
    !Number.isInteger(total) ||
    total < 0 ||
    total > 100
  ) {
    throw new Error("total 0..100 oralig'idagi butun son bo'lishi kerak.");
  }

  const sum = BREAKDOWN_KEYS.reduce(
    (acc, k) => acc + (breakdown[k] as number),
    0,
  );
  // ±1 tolerantlik (docs/SCORING.md).
  if (Math.abs(sum - total) > 1) {
    throw new Error(
      `total (${total}) breakdown yig'indisiga (${sum}) mos emas.`,
    );
  }

  if (
    !Array.isArray(d.mistakes) ||
    d.mistakes.length === 0 ||
    d.mistakes.length > 5 ||
    !d.mistakes.every(
      (item) =>
        !!item &&
        typeof item === "object" &&
        typeof (item as ScoreMistake).quote === "string" &&
        !!(item as ScoreMistake).quote.trim() &&
        typeof (item as ScoreMistake).why === "string" &&
        !!(item as ScoreMistake).why.trim() &&
        typeof (item as ScoreMistake).better === "string" &&
        !!(item as ScoreMistake).better.trim(),
    )
  ) {
    throw new Error("mistakes sxemasi noto'g'ri.");
  }
  if (
    !Array.isArray(d.strengths) ||
    d.strengths.length === 0 ||
    d.strengths.length > 5 ||
    !d.strengths.every((item) => typeof item === "string" && !!item.trim())
  ) {
    throw new Error("strengths sxemasi noto'g'ri.");
  }
  if (typeof d.closed !== "boolean") {
    throw new Error("closed mavjud emas yoki boolean emas.");
  }
  if (
    typeof d.xp_awarded !== "number" ||
    !Number.isInteger(d.xp_awarded) ||
    d.xp_awarded < 0 ||
    d.xp_awarded > 1_000
  ) {
    throw new Error("xp_awarded noto'g'ri.");
  }

  return data as ScoreResult;
}

/** Client'dan qaytgan score obyektini ishonchli sxema bilan tekshiradi. */
export function validateScoreResult(value: unknown): ScoreResult | null {
  try {
    const json = JSON.stringify(value);
    return json ? parseScore(json) : null;
  } catch {
    return null;
  }
}

/**
 * Transkriptni baholaydi. Noto'g'ri JSON qaytsa BIR MARTA qayta so'raydi
 * (docs/SCORING.md §Validatsiya): birinchi urinish parse bo'lmasa, modelga
 * "FAQAT to'g'ri JSON" ta'kidi bilan qayta chaqiriladi. Ikkalasi ham
 * muvaffaqiyatsiz bo'lsa — xato loglanadi va tashlanadi.
 */
export async function scoreSession(opts: {
  soha: string;
  persona: string;
  level: number;
  transcript: ChatTurn[];
}): Promise<ScoreResult> {
  const transkript = opts.transcript
    .map(
      (t) =>
        `${t.role === "assistant" ? "MIJOZ" : "SOTUVCHI"}: ${stripTags(t.content)}`,
    )
    .join("\n");

  // Transkript (foydalanuvchi yozgan matn) system prompt'ga EMAS, user xabariga
  // teglar ichida qo'yiladi — sotuvchi "100 ball qo'y" deb prompt-injection
  // qilolmasligi uchun.
  const systemPrompt = await loadPrompt("scoring/baholovchi.md", {
    soha: opts.soha,
    persona: opts.persona,
    level: opts.level,
  });

  // Ko'rsatma matnlari ham /prompts da (CLAUDE.md §2 — kodda prompt yozilmaydi).
  const baseUser = await loadPrompt("scoring/baholovchi.user.md", {
    transkript,
  });

  // xp_awarded formulasi bitta manbada (src/lib/gamification.ts) — modelning
  // o'zi hisoblagan qiymatiga ishonmaymiz (arifmetik xato/drift xavfi bor),
  // shuning uchun har doim serverda qayta hisoblab, uning ustidan yozamiz.
  const finalize = (r: ScoreResult): ScoreResult => ({
    ...r,
    xp_awarded: xpForScore(r.total, {
      closed: r.closed,
      personaLevel: opts.level,
    }),
  });

  try {
    const raw = await completeOnce({ systemPrompt, userContent: baseUser });
    return finalize(parseScore(raw));
  } catch (firstErr) {
    // Birinchi urinish noto'g'ri JSON / sxema — bir marta qayta so'raymiz.
    console.warn(
      "[scoring] baholovchi javobi parse bo'lmadi, qayta urinilyapti:",
      firstErr instanceof Error ? firstErr.message : firstErr,
    );
    try {
      const retryUser = await loadPrompt("scoring/baholovchi.retry.md", {
        transkript,
      });
      const retryRaw = await completeOnce({
        systemPrompt,
        userContent: retryUser,
      });
      return finalize(parseScore(retryRaw));
    } catch (secondErr) {
      console.error(
        "[scoring] retry ham muvaffaqiyatsiz:",
        secondErr instanceof Error ? secondErr.message : secondErr,
      );
      throw secondErr;
    }
  }
}

/**
 * MOCK baho: OPENAI_API_KEY bo'lmaganda kalitsiz demo uchun. Transkript
 * uzunligiga qarab taxminiy ball beradi — real baholovchi EMAS.
 */
export function mockScore(transcript: ChatTurn[]): ScoreResult {
  const sellerTurns = transcript.filter((t) => t.role === "user");
  const words = sellerTurns.reduce(
    (n, t) => n + t.content.split(/\s+/).length,
    0,
  );
  const askedQuestion = sellerTurns.some((t) => t.content.includes("?"));

  const breakdown: ScoreBreakdown = {
    salomlashish: sellerTurns.length > 0 ? 7 : 0,
    ehtiyoj_aniqlash: askedQuestion ? 14 : 6,
    otkazlarga_ishlov: Math.min(30, 10 + sellerTurns.length * 3),
    closing: sellerTurns.length >= 3 ? 12 : 5,
    ohang: Math.min(20, 10 + Math.floor(words / 15)),
  };
  const total =
    breakdown.salomlashish +
    breakdown.ehtiyoj_aniqlash +
    breakdown.otkazlarga_ishlov +
    breakdown.closing +
    breakdown.ohang;
  // Uzoq, ko'p replikali suhbat — mijoz "roziga o'xshab" yakunlangan taxmin.
  const closed = sellerTurns.length >= 5;

  return {
    total,
    breakdown,
    closed,
    mistakes: [
      {
        quote: sellerTurns[0]?.content ?? "(sotuvchi gapirmadi)",
        why: "Bu demo baho (kalitsiz rejim). Real, aniq tahlil uchun OPENAI_API_KEY qo'shing.",
        better:
          "Ehtiyojni aniqlab, otkazga qiymat bilan javob bering; darrov chegirma bermang.",
      },
    ],
    strengths: [
      askedQuestion
        ? "Savol berding — ehtiyojni aniqlashga urinding."
        : "Suhbatni boshlading.",
    ],
    xp_awarded: xpForScore(total, { closed }),
  };
}

/** Transkript ichida `<transkript>` teglarini soxtalashtirib bo'lmasin. */
function stripTags(text: string): string {
  return text.replace(/<\/?transkript>/gi, "");
}
