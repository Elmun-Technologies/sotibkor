/** /api/admin/costs?range=30d — AI xarajati (persona, baholash, STT, TTS) va kurs. */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { parseRange } from "@/lib/analytics/report";
import { sampleAiCosts } from "@/lib/analytics/sample";
import { getAiCosts } from "@/lib/db/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function usdRate(): number {
  const v = Number(process.env.USD_UZS_RATE);
  return Number.isFinite(v) && v > 0 ? v : 12_800;
}

export async function GET(req: NextRequest) {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const { from, to } = parseRange(req.nextUrl.searchParams);
  if (access.mode === "sample") return Response.json({ sample: true, usdRate: usdRate(), costs: sampleAiCosts(from, to) });
  try {
    const costs = await getAiCosts(from, to);
    return Response.json({ sample: false, usdRate: usdRate(), costs }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/admin/costs]", err instanceof Error ? err.message : err);
    return Response.json({ error: "report_failed" }, { status: 502 });
  }
}
