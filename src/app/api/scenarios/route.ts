/**
 * /api/scenarios — sotuvchining o'z ssenariylari (qurilmalar orasida).
 * GET: ro'yxat (o'chirilganlar ham, sinxron uchun). PUT: saqlash. DELETE ?id=: o'chirish.
 */

import { NextRequest } from "next/server";
import { hasSupabase } from "@/lib/config";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { buildScenario } from "@/lib/scenario";
import { listScenarios, markScenarioDeleted, ScenarioLimitError, upsertScenario } from "@/lib/db/scenarios";

export const runtime = "nodejs";

const ID_RE = /^[A-Za-z0-9_-]{4,64}$/;
const dbMissing = () => Response.json({ error: "db_not_configured" }, { status: 503 });

export async function GET() {
  if (!hasSupabase()) return dbMissing();
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  try {
    const scenarios = await listScenarios(auth.userId);
    return Response.json({ scenarios }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/scenarios] GET", err instanceof Error ? err.message : err);
    return Response.json({ error: "scenarios_failed" }, { status: 502 });
  }
}

export async function PUT(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  if (!hasSupabase()) return dbMissing();
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const limited = rateLimitResponse(req, "scenarios", { limit: 60, windowMs: 60_000 }, auth.userId);
  if (limited) return limited;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 16 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const raw = parsed.data;
  const id = typeof raw?.id === "string" ? raw.id : "";
  if (!ID_RE.test(id)) return Response.json({ error: "invalid_id" }, { status: 400 });
  const s = buildScenario(raw);
  if (!s) return Response.json({ error: "invalid_scenario" }, { status: 400 });
  try {
    await upsertScenario(auth.userId, { ...s, id }, Number(raw?.updatedAt) || Date.now());
    return Response.json({ ok: true });
  } catch (err) {
    if (err instanceof ScenarioLimitError) return Response.json({ error: "limit_reached" }, { status: 409 });
    console.error("[api/scenarios] PUT", err instanceof Error ? err.message : err);
    return Response.json({ error: "scenarios_failed" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  if (!hasSupabase()) return dbMissing();
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!ID_RE.test(id)) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    await markScenarioDeleted(auth.userId, id);
    return Response.json({ ok: true });
  } catch (err) {
    console.error("[api/scenarios] DELETE", err instanceof Error ? err.message : err);
    return Response.json({ error: "scenarios_failed" }, { status: 502 });
  }
}
