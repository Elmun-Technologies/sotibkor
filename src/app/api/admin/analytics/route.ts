/** /api/admin/analytics?range=30d&model=first — umumiy hisobot (trafik, voronka, talab, daromad). */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { parseModel, parseRange } from "@/lib/analytics/report";
import { sampleReport } from "@/lib/analytics/sample";
import { getAnalyticsReport } from "@/lib/db/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const { from, to } = parseRange(req.nextUrl.searchParams);
  const model = parseModel(req.nextUrl.searchParams.get("model"));
  if (access.mode === "sample") {
    return Response.json({ sample: true, report: sampleReport(from, to, model) });
  }
  try {
    const report = await getAnalyticsReport(from, to, model);
    return Response.json({ sample: false, report }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/admin/analytics]", err instanceof Error ? err.message : err);
    return Response.json({ error: "report_failed" }, { status: 502 });
  }
}
