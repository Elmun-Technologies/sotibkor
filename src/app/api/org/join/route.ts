/** POST /api/org/join {code} — xodim taklif bo'yicha kompaniyaga qo'shiladi (rozilik sahifasidan). */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { INVITE_CODE_RE } from "@/lib/org";
import { orgFailure, orgGuard } from "@/lib/orgApi";
import { joinOrg } from "@/lib/db/org";
import { trackServer } from "@/lib/analytics/server";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const code = typeof parsed.data?.code === "string" ? parsed.data.code : "";
  if (!INVITE_CODE_RE.test(code)) return Response.json({ error: "invite_invalid" }, { status: 404 });
  try {
    const res = await joinOrg(g.userId, code);
    if (res && !res.already) void trackServer("feature_used", { userId: g.userId, props: { feature: "org_joined" } });
    return Response.json({ ok: true, already: !!res?.already });
  } catch (err) {
    return orgFailure("join", err);
  }
}
