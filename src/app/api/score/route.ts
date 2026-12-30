/**
 * POST /api/score — tugagan suhbat transkriptini rubrika bo'yicha baholaydi.
 * Kirish: { soha, persona, level, transcript:[{role,content}] }.
 *
 * OPENAI_API_KEY bo'lsa — real baholovchi (prompts/scoring/baholovchi.md).
 * Bo'lmasa — mock baho (kalitsiz demo).
 */

import { NextRequest } from "next/server";
import {
  scoreSession,
  mockScore,
  isTooShortToScore,
  TranscriptTooShortError,
} from "@/lib/scoring";
import type { ChatTurn } from "@/lib/llm";
import { llmChoice, loadCreds } from "@/lib/settings/runtime";
import { getAppConfig } from "@/lib/settings/store";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { SOHALAR, isPersonaKey, isSohaKey } from "@/lib/content";
import { OBJECTION_TYPES } from "@/lib/coach";
import { lessonSituation } from "@/lib/curriculum";
import { buildOwnProduct, describeOwnProduct } from "@/lib/ownProduct";
import { buildScenario, describeScenario } from "@/lib/scenario";
import { parseTurns, readJsonBody } from "@/lib/http";
import { rememberScore } from "@/lib/scoreCache";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const runtime = "nodejs";

interface ScoreBody {
  soha: string;
  persona: string;
  level: number;
  transcript: ChatTurn[];
  /** Bo'lsa — natija shu sessiya uchun serverda eslab qolinadi (finish ishonadi). */
  sessionId?: string;
  rejim?: string;
  fokus?: string;
  ownProduct?: unknown;
  scenario?: unknown;
  lesson?: string;
}

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const [creds, cfg] = await Promise.all([loadCreds(), getAppConfig()]);
  const llm = llmChoice(cfg, "score", creds);
  const live = !!llm;
  const auth = live ? await requireAuthenticatedUser() : { userId: null, response: null };
  if (auth.response) return auth.response;
  const limited = rateLimitResponse(
    req,
    "score",
    { limit: live ? 5 : 60, windowMs: 60_000 },
    auth.userId,
  );
  if (limited) return limited;

  const parsedBody = await readJsonBody<ScoreBody>(req, 256 * 1024);
  if (!parsedBody.ok) {
    return Response.json({ error: parsedBody.error }, { status: parsedBody.status });
  }
  const body = parsedBody.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "So'rov shakli noto'g'ri." }, { status: 400 });
  }
  if (!isSohaKey(body.soha) || !isPersonaKey(body.persona)) {
    return Response.json(
      { error: "Noma'lum soha yoki persona." },
      { status: 400 },
    );
  }
  if (!Number.isInteger(body.level) || body.level < 1 || body.level > 6) {
    return Response.json({ error: "level 1..6 oralig'ida bo'lishi kerak." }, { status: 400 });
  }

  const parsed = parseTurns(body.transcript);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  const transcript = parsed.turns;
  if (transcript.length === 0) {
    return Response.json({ error: "Bo'sh transkript." }, { status: 400 });
  }

  // Juda qisqa suhbatni baholash ma'nosiz (va pul sarfi) — klient tushuntiradi.
  if (isTooShortToScore(transcript)) {
    return Response.json({ error: "transcript_too_short" }, { status: 422 });
  }

  if (!live) {
    return Response.json({ ...mockScore(transcript), provider: "mock" });
  }

  const scenario = buildScenario(body.scenario);
  const own = scenario ? null : buildOwnProduct(body.ownProduct);
  try {
    const result = await scoreSession({
      llm: llm ?? undefined,
      soha: body.soha,
      persona: body.persona,
      level: body.level,
      transcript,
      mahsulot: scenario
        ? describeScenario(scenario)
        : own
          ? describeOwnProduct(own)
          : SOHALAR[body.soha].mahsulot,
      fokus:
        typeof body.fokus === "string" &&
        (OBJECTION_TYPES as string[]).includes(body.fokus)
          ? body.fokus
          : null,
      rejim: body.rejim === "yuzma_yuz" ? "yuzma_yuz" : "qongiroq",
      usage: {
        userId: auth.userId,
        sessionId: typeof body.sessionId === "string" && UUID_RE.test(body.sessionId) ? body.sessionId : null,
      },
      situation: lessonSituation(body.lesson),
    });
    if (
      auth.userId &&
      typeof body.sessionId === "string" &&
      UUID_RE.test(body.sessionId)
    ) {
      rememberScore(auth.userId, body.sessionId, result);
    }
    return Response.json({ ...result, provider: "openai" });
  } catch (err) {
    if (err instanceof TranscriptTooShortError) {
      return Response.json({ error: "transcript_too_short" }, { status: 422 });
    }
    // Xom xato matnini klientga chiqarmaymiz (info-leak) — faqat serverda loglaymiz.
    console.error(
      "[api/score] xato:",
      err instanceof Error ? err.message : err,
    );
    return Response.json({ error: "score_failed" }, { status: 502 });
  }
}
