/**
 * Baholash (scoring) — tugagan suhbat transkriptini baholovchi LLM'ga uzatib,
 * rubrika bo'yicha JSON natijani oladi va validatsiya qiladi.
 *
 * Rubrika va JSON formati: docs/SCORING.md, baholovchi prompti:
 * prompts/scoring/baholovchi.md.
 */

import { completeOnce, loadPrompt, SCORE_MODEL } from "./llm";
import { completeOnceClaude } from "./llmAnthropic";
import type { AiUsageMeta } from "./db/aiUsage";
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

const MAX_BY_KEY: Record<keyof ScoreBreakdown, number> = {
  salomlashish: 10,
  ehtiyoj_aniqlash: 20,
  otkazlarga_ishlov: 30,
  closing: 20,
  ohang: 20,
};

/** Baholashga yaroqsiz (juda qisqa) suhbat — LLM chaqirilmaydi, pul sarflanmaydi. */
export class TranscriptTooShortError extends Error {
  constructor() {
    super("transcript_too_short");
    this.name = "TranscriptTooShortError";
  }
}

/** Baholovchi javobi buzuq (JSON/sxema) — faqat shunda qayta so'raladi. */
class ScoreFormatError extends Error {}

/** Sotuvchi kamida 2 replika va ~8 so'z aytmagan bo'lsa baholash ma'nosiz. */
export const MIN_SELLER_TURNS = 2;
export const MIN_SELLER_WORDS = 8;

export function isTooShortToScore(transcript: ChatTurn[]): boolean {
  const seller = transcript.filter((t) => t.role === "user");
  const words = seller.reduce(
    (n, t) => n + t.content.split(/\s+/).filter(Boolean).length,
    0,
  );
  return seller.length < MIN_SELLER_TURNS || words < MIN_SELLER_WORDS;
}

/** Iqtibosni transkript bilan solishtirish uchun: kichik harf, tinish belgisiz. */
function norm(text: string): string {
  return text
    .toLowerCase()
    .replace(/[\u2018\u2019\u02bb\u02bc`´]/g, "'")
    .replace(/[^\p{L}\p{N}' ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Model iqtibosni o'zi to'qib qo'ymaganini tekshiradi: iqtibos transkriptda
 * bor (qisqartirilgan bo'lsa ham) yoki so'zlarining ≥60% bitta replikada uchraydi.
 */
export function quoteInTranscript(quote: string, transcript: ChatTurn[]): boolean {
  const q = norm(quote).replace(/^\.+|\.+$/g, "").trim();
  if (!q) return false;
  const lines = transcript.map((t) => norm(t.content));
  if (lines.some((l) => l.includes(q))) return true;
  const words = q.split(" ").filter((w) => w.length > 1);
  if (words.length < 3) return false;
  return lines.some((l) => {
    const set = new Set(l.split(" "));
    return words.filter((w) => set.has(w)).length / words.length >= 0.6;
  });
}

function toInt(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? Math.round(n) : null;
}

function str(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/**
 * LLM javobini qat'iy sxemaga keltiradi. Kichik og'ishlar (7.5 ball, total
 * yig'indiga mos emas, 4 ta xato, "true" satr) uchun butun baholashni qayta
 * so'ramaymiz — tuzatamiz. Faqat tuzatib bo'lmaydigan holatda xato tashlaydi.
 */
export function normalizeScore(raw: string, transcript: ChatTurn[]): ScoreResult {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/, "")
    .trim();
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    throw new ScoreFormatError("Baholovchi noto'g'ri JSON qaytardi.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new ScoreFormatError("Baholovchi obyekt qaytarmadi.");
  }
  const d = data as Record<string, unknown>;
  const b = d.breakdown;
  if (!b || typeof b !== "object") throw new ScoreFormatError("breakdown yo'q.");

  const breakdown = {} as ScoreBreakdown;
  for (const key of BREAKDOWN_KEYS) {
    const v = toInt((b as Record<string, unknown>)[key]);
    if (v === null) throw new ScoreFormatError(`breakdown.${key} yo'q.`);
    breakdown[key] = Math.min(MAX_BY_KEY[key], Math.max(0, v));
  }
  // total har doim yig'indidan — model arifmetikasiga ishonmaymiz.
  const total = BREAKDOWN_KEYS.reduce((acc, k) => acc + breakdown[k], 0);

  const allMistakes = (Array.isArray(d.mistakes) ? d.mistakes : [])
    .map((m) => {
      const o = (m && typeof m === "object" ? m : {}) as Record<string, unknown>;
      return { quote: str(o.quote), why: str(o.why), better: str(o.better) };
    })
    .filter((m) => m.quote && m.why && m.better);
  if (allMistakes.length === 0) throw new ScoreFormatError("mistakes bo'sh.");
  // To'qilgan iqtiboslarni tashlaymiz (hech bo'lmasa bittasi qolsa).
  const grounded = allMistakes.filter((m) => quoteInTranscript(m.quote, transcript));
  const mistakes = (grounded.length > 0 ? grounded : allMistakes).slice(0, 3);

  const strengths = (Array.isArray(d.strengths) ? d.strengths : [])
    .map(str)
    .filter(Boolean)
    .slice(0, 2);
  if (strengths.length === 0) throw new ScoreFormatError("strengths bo'sh.");

  const closed =
    d.closed === true || (typeof d.closed === "string" && d.closed.toLowerCase() === "true");

  return { total, breakdown, mistakes, strengths, closed, xp_awarded: 0 };
}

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
 * Transkriptni baholaydi. JSON rejimida chaqiriladi; javob buzuq bo'lsa BIR
 * MARTA qayta so'raydi (docs/SCORING.md §Validatsiya). Tarmoq xatolari
 * completeOnce ichida alohida qayta uriladi — bu yerda takrorlanmaydi.
 */
export async function scoreSession(opts: {
  soha: string;
  persona: string;
  level: number;
  transcript: ChatTurn[];
  /** Sotilgan mahsulot (soha namunasi yoki foydalanuvchining o'zi). */
  mahsulot?: string;
  /** Mashq fokusi (e'tiroz turi). */
  fokus?: string | null;
  /** qongiroq | yuzma_yuz */
  rejim?: string;
  /** Xarajatni kimga yozish (ai_usage). */
  usage?: AiUsageMeta;
  /** Dars vaziyati (curriculum SITUATIONS) — baholash mezoni shunga moslashadi. */
  situation?: string | null;
  /** Admin paneldagi tanlov: provayder, model, kalit (bo'lmasa env'dagi OpenAI). */
  llm?: { provider: "openai" | "anthropic"; model: string; apiKey: string };
}): Promise<ScoreResult> {
  if (isTooShortToScore(opts.transcript)) throw new TranscriptTooShortError();

  const transkript = opts.transcript
    .map(
      (t) =>
        `${t.role === "assistant" ? "MIJOZ" : "SOTUVCHI"}: ${stripTags(t.content)}`,
    )
    .join("\n");

  // Transkript (foydalanuvchi yozgan matn) system prompt'ga EMAS, user xabariga
  // teglar ichida qo'yiladi — sotuvchi "100 ball qo'y" deb prompt-injection
  // qilolmasligi uchun.
  const vaziyat = opts.situation
    ? (await loadPrompt(`vaziyatlar/${opts.situation}.maqsad.md`)).trim()
    : "oddiy savdo suhbati";
  const systemPrompt = await loadPrompt("scoring/baholovchi.md", {
    vaziyat,
    soha: opts.soha,
    persona: opts.persona,
    level: opts.level,
    mahsulot: opts.mahsulot || "—",
    fokus: opts.fokus || "yo'q (umumiy mashq)",
    rejim: opts.rejim === "yuzma_yuz" ? "yuzma-yuz uchrashuv" : "telefon qo'ng'irog'i",
  });

  // xp_awarded formulasi bitta manbada (src/lib/gamification.ts) — modelning
  // qiymatiga ishonmaymiz, har doim serverda hisoblaymiz.
  const finalize = (r: ScoreResult): ScoreResult =>
    parseScore(
      JSON.stringify({
        ...r,
        xp_awarded: xpForScore(r.total, {
          closed: r.closed,
          personaLevel: opts.level,
        }),
      }),
    );

  const call = async (promptFile: string) => {
    const userContent = await loadPrompt(promptFile, { transkript });
    const common = {
      systemPrompt,
      userContent,
      maxTokens: 1200,
      json: true,
      // Baho barqaror bo'lsin: bir xil suhbat ikki marta 55 va 80 olmasin.
      temperature: 0.2,
      label: "score",
      usage: opts.usage,
    };
    const raw =
      opts.llm?.provider === "anthropic"
        ? await completeOnceClaude({ ...common, model: opts.llm.model, apiKey: opts.llm.apiKey })
        : await completeOnce({ ...common, model: opts.llm?.model ?? SCORE_MODEL, apiKey: opts.llm?.apiKey });
    return finalize(normalizeScore(raw, opts.transcript));
  };

  try {
    return await call("scoring/baholovchi.user.md");
  } catch (firstErr) {
    if (!(firstErr instanceof ScoreFormatError)) throw firstErr;
    console.warn("[scoring] javob buzuq, qayta so'ralyapti:", firstErr.message);
    try {
      return await call("scoring/baholovchi.retry.md");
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
