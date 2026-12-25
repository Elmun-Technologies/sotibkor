/** /api/admin/companies — kompaniyalar, jamoalar va ma'lumot to'liqligi. */

import { requireAdmin } from "@/lib/adminAuth";
import { sampleCompanies } from "@/lib/analytics/sample";
import { getCompaniesReport } from "@/lib/db/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  if (access.mode === "sample") return Response.json({ sample: true, ...sampleCompanies() });
  try {
    const data = await getCompaniesReport();
    return Response.json({ sample: false, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/admin/companies]", err instanceof Error ? err.message : err);
    return Response.json({ error: "report_failed" }, { status: 502 });
  }
}
