/**
 * /api/stt/realtime-token — jonli STT proksisi uchun 60 soniyalik bir martalik token.
 * Faqat kirgan foydalanuvchiga va uning faol mashq sessiyasiga beriladi
 * (trial/obuna tekshiruvi sessiya yaratishda bo'lgan).
 */

import { NextRequest } from "next/server";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { getActiveSessionMeta } from "@/lib/db/sessions";
import { realtimeSttConfig, signRealtimeToken } from "@/lib/realtimeToken";
import { getAppConfig } from "@/lib/settings/store";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const config = (await getAppConfig()).realtime.provider === "off" ? null : await realtimeSttConfig();
  if (!config) return Response.json({ error: "realtime_not_configured" }, { status: 501 });
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const limited = rateLimitResponse(req, "stt-realtime", { limit: 10, windowMs: 60_000 }, auth.userId);
  if (limited) return limited;

  const parsed = await readJsonBody<{ sessionId?: unknown }>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const sessionId = parsed.data?.sessionId;
  if (typeof sessionId !== "string" || !UUID_RE.test(sessionId)) {
    return Response.json({ error: "session_required" }, { status: 400 });
  }
  const meta = await getActiveSessionMeta(sessionId, auth.userId);
  if (!meta) return Response.json({ error: "session_not_active" }, { status: 404 });

  const token = signRealtimeToken({ u: auth.userId, s: sessionId }, config.secret);
  return Response.json(
    { url: `${config.url.replace(/\/$/, "")}/ws/stt`, token, expiresIn: 60 },
    { headers: { "Cache-Control": "no-store" } },
  );
}
