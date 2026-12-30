/**
 * /api/session — authenticated session creation/finalization and trial status.
 * All writes use the service-role client, so ownership is checked server-side.
 */

import { NextRequest } from "next/server";
import { hasSupabase } from "@/lib/config";
import { llmChoice, loadCreds } from "@/lib/settings/runtime";
import { getAppConfig } from "@/lib/settings/store";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import {
  saveSession,
  completeSession,
  getActiveSessionMeta,
  SessionCreateError,
} from "@/lib/db/sessions";
import { takeScore } from "@/lib/scoreCache";
import { mockScore, scoreSession, TranscriptTooShortError } from "@/lib/scoring";
import { getTrialStatus, getWeakObjection, saveWeakObjection } from "@/lib/db/users";
import { TRIAL_LIMIT } from "@/lib/trial";
import { recommend } from "@/lib/coach";
import { SOHALAR, isPersonaKey, isSohaKey } from "@/lib/content";
import { readJsonBody, parseTurns } from "@/lib/http";
import { validateScoreResult } from "@/lib/scoring";
import { xpForScore } from "@/lib/gamification";
import { trackServer } from "@/lib/analytics/server";

export const runtime = "nodejs";

interface SessionBody {
  action?: "create" | "finish";
  sessionId?: unknown;
  soha?: unknown;
  persona?: unknown;
  level?: unknown;
  transcript?: unknown;
  score?: unknown;
  durationMs?: unknown;
  status?: unknown;
  niche?: unknown;
  lesson?: unknown;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function validLevel(value: unknown): value is number {
  return Number.isInteger(value) && typeof value === "number" && value >= 1 && value <= 6;
}

export async function GET() {
  if (!hasSupabase()) {
    return Response.json({
      trialUsed: 0,
      trialLimit: TRIAL_LIMIT,
      hasActiveSubscription: true,
      weakObjection: null,
      demo: true,
    });
  }

  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;

  const [trial, weakObjection] = await Promise.all([
    getTrialStatus(auth.userId),
    getWeakObjection(auth.userId),
  ]);
  return Response.json({ ...trial, weakObjection, demo: false });
}

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const parsedBody = await readJsonBody<SessionBody>(req, 256 * 1024);
  if (!parsedBody.ok) {
    return Response.json({ error: parsedBody.error }, { status: parsedBody.status });
  }
  const body = parsedBody.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "So'rov shakli noto'g'ri." }, { status: 400 });
  }

  const action = body.action ?? "create";
  if (action !== "create" && action !== "finish") {
    return Response.json({ error: "action noto'g'ri." }, { status: 400 });
  }

  // Kalitsiz demo: ma'lumot saqlanmasligini ochiq bildirib, real API kalitlarini
  // talab qilmaydigan mock oqimni buzmaymiz.
  if (!hasSupabase()) {
    return Response.json({ persisted: false, sessionId: null, demo: true });
  }

  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const userId = auth.userId;
  const limited = rateLimitResponse(
    req,
    `session-${action}`,
    { limit: 12, windowMs: 60_000 },
    userId,
  );
  if (limited) return limited;

  if (action === "create") {
    if (
      typeof body.soha !== "string" ||
      !isSohaKey(body.soha) ||
      typeof body.persona !== "string" ||
      !isPersonaKey(body.persona)
    ) {
      return Response.json({ error: "Soha yoki persona noto'g'ri." }, { status: 400 });
    }
    const level = body.level === undefined ? 1 : body.level;
    if (!validLevel(level)) {
      return Response.json({ error: "level 1..6 oralig'ida bo'lishi kerak." }, { status: 400 });
    }

    try {
      const sessionId = await saveSession({ userId, soha: body.soha, persona: body.persona, level });
      if (!sessionId) {
        return Response.json({ error: "session_create_failed" }, { status: 503 });
      }
      void trackServer("training_started", {
        userId,
        path: "/trener",
        props: { soha: body.soha, persona: body.persona, level, niche: body.niche, lesson: body.lesson },
      });
      return Response.json({ persisted: true, sessionId, demo: false });
    } catch (err) {
      if (err instanceof SessionCreateError && err.code === "trial_exhausted") {
        const trial = await getTrialStatus(userId);
        return Response.json({ error: "trial_exhausted", ...trial }, { status: 402 });
      }
      if (err instanceof SessionCreateError && err.code === "profile_missing") {
        return Response.json({ error: "profile_required" }, { status: 409 });
      }
      console.error("[api/session] create xato:", err instanceof Error ? err.message : err);
      return Response.json({ error: "session_create_failed" }, { status: 503 });
    }
  }

  if (typeof body.sessionId !== "string" || !UUID_RE.test(body.sessionId)) {
    return Response.json({ error: "sessionId noto'g'ri." }, { status: 400 });
  }
  const status = body.status === undefined ? "finished" : body.status;
  if (status !== "finished" && status !== "abandoned") {
    return Response.json({ error: "status noto'g'ri." }, { status: 400 });
  }
  const durationMs = body.durationMs ?? null;
  if (
    durationMs !== null &&
    (typeof durationMs !== "number" || !Number.isInteger(durationMs) || durationMs < 0 || durationMs > 4 * 60 * 60 * 1000)
  ) {
    return Response.json({ error: "durationMs noto'g'ri." }, { status: 400 });
  }

  if (status === "finished") {
    const parsedTurns = parseTurns(body.transcript);
    if (!parsedTurns.ok) {
      return Response.json({ error: parsedTurns.error }, { status: parsedTurns.status });
    }
    if (parsedTurns.turns.length === 0) {
      return Response.json({ error: "Bo'sh transkript." }, { status: 400 });
    }
    // Ball va daraja klientdan OLINMAYDI: daraja sessiya yaratilgandagi DB
    // qiymatidan, ball esa /api/score serverda eslab qolgan natijadan (yoki
    // bo'lmasa shu yerda qayta baholanadi). Avval istalgan foydalanuvchi
    // total=100 / level=6 yuborib, arxiv va jamoa statistikasini soxtalashtira olardi.
    const meta = await getActiveSessionMeta(body.sessionId, userId);
    if (!meta) {
      return Response.json({ error: "session_not_found_or_closed" }, { status: 404 });
    }
    let serverScore = takeScore(userId, body.sessionId);
    if (!serverScore) {
      try {
        const [creds, cfg] = await Promise.all([loadCreds(), getAppConfig()]);
        const llm = llmChoice(cfg, "score", creds);
        serverScore =
          llm && isSohaKey(meta.soha) && isPersonaKey(meta.persona)
            ? await scoreSession({
                llm,
                soha: meta.soha,
                persona: meta.persona,
                level: meta.level,
                usage: { userId, sessionId: body.sessionId },
                transcript: parsedTurns.turns,
                mahsulot: SOHALAR[meta.soha].mahsulot,
              })
            : mockScore(parsedTurns.turns);
      } catch (err) {
        if (err instanceof TranscriptTooShortError) {
          return Response.json({ error: "transcript_too_short" }, { status: 422 });
        }
        console.error("[api/session] qayta baholash xato:", err instanceof Error ? err.message : err);
        return Response.json({ error: "session_finish_failed" }, { status: 503 });
      }
    }
    const validatedScore = validateScoreResult(serverScore);
    if (!validatedScore) {
      return Response.json({ error: "session_finish_failed" }, { status: 503 });
    }

    const level = meta.level;
    const score = {
      ...validatedScore,
      xp_awarded: xpForScore(validatedScore.total, {
        closed: validatedScore.closed,
        personaLevel: level,
      }),
    };

    const completed = await completeSession({
      sessionId: body.sessionId,
      userId,
      status,
      durationMs,
      transcript: parsedTurns.turns,
      score,
    });
    if (completed === "not_found") {
      return Response.json({ error: "session_not_found_or_closed" }, { status: 404 });
    }
    if (completed !== "ok") {
      return Response.json({ error: "session_finish_failed" }, { status: 503 });
    }

    void trackServer("training_completed", {
      userId,
      path: "/trener",
      props: {
        soha: meta.soha,
        persona: meta.persona,
        score: score.total,
        closed: score.closed,
        durationSec: durationMs === null ? undefined : Math.round(durationMs / 1000),
      },
    });
    const { focusObjection } = recommend(parsedTurns.turns, score.breakdown);
    void saveWeakObjection(userId, focusObjection);
  } else {
    const completed = await completeSession({
      sessionId: body.sessionId,
      userId,
      status,
      durationMs,
      transcript: [],
      score: null,
    });
    if (completed === "not_found") {
      return Response.json({ error: "session_not_found_or_closed" }, { status: 404 });
    }
    if (completed !== "ok") {
      return Response.json({ error: "session_finish_failed" }, { status: 503 });
    }
  }

  return Response.json({ persisted: true, sessionId: body.sessionId, demo: false });
}
