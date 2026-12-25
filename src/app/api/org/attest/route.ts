/** /api/org/attest — rahbar xodimning portfoliodagi savdo raqamlarini tasdiqlaydi (POST) yoki tasdiqni oladi (DELETE ?id=). */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { UUID_RE, orgFailure, orgGuard } from "@/lib/orgApi";
import { attestSales, revokeAttestation } from "@/lib/db/org";
import { trackServer } from "@/lib/analytics/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const memberId = typeof parsed.data?.memberId === "string" && UUID_RE.test(parsed.data.memberId) ? parsed.data.memberId : "";
  if (!memberId) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    await attestSales(g.userId, memberId);
    void trackServer("feature_used", { userId: g.userId, props: { feature: "sales_attested" } });
    return Response.json({ ok: true });
  } catch (err) {
    return orgFailure("attest POST", err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    return Response.json({ ok: await revokeAttestation(g.userId, id) });
  } catch (err) {
    return orgFailure("attest DELETE", err);
  }
}
