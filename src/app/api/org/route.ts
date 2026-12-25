/**
 * /api/org — ish beruvchi paneli.
 * GET ?days=7|30|90: o'z kompaniyam va (boshqaruvchi bo'lsam) xodimlar natijalari.
 * POST {name, industry, size}: kompaniya yaratish (yaratgan — egasi).
 * DELETE: kompaniyadan chiqish.
 */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { parsePeriod, withSales } from "@/lib/org";
import { clean, orgFailure, orgGuard } from "@/lib/orgApi";
import { createOrg, getMemberSales, getOrgReport, leaveOrg } from "@/lib/db/org";
import { trackServer } from "@/lib/analytics/server";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const g = await orgGuard(req, false);
  if (g.response) return g.response;
  const days = parsePeriod(req.nextUrl.searchParams.get("days"));
  try {
    const report = await getOrgReport(g.userId, new Date(Date.now() - days * 86_400_000));
    if (report?.manager && report.members) {
      // 0012 qo'llanmagan bo'lsa savdo ustuni bo'sh qoladi, panel ishlayveradi.
      const sales = await getMemberSales(g.userId).catch(() => null);
      if (sales) report.members = withSales(report.members, sales);
    }
    return Response.json({ report, days }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return orgFailure("GET", err);
  }
}

export async function POST(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 4 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const name = clean(parsed.data?.name, 120);
  if (name.length < 2) return Response.json({ error: "invalid_name" }, { status: 400 });
  try {
    const id = await createOrg(g.userId, name, clean(parsed.data?.industry, 80), clean(parsed.data?.size, 20));
    void trackServer("feature_used", { userId: g.userId, props: { feature: "org_created" } });
    return Response.json({ id });
  } catch (err) {
    return orgFailure("POST", err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  try {
    return Response.json({ ok: await leaveOrg(g.userId) });
  } catch (err) {
    return orgFailure("DELETE", err);
  }
}
