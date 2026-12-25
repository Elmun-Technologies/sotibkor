/** GET /api/org/preview?code= — taklif sahifasi uchun kompaniya nomi (kirmasdan ham). */

import { NextRequest } from "next/server";
import { hasSupabase } from "@/lib/config";
import { rateLimitResponse } from "@/lib/apiSecurity";
import { INVITE_CODE_RE } from "@/lib/org";
import { orgFailure } from "@/lib/orgApi";
import { previewInvite } from "@/lib/db/org";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const limited = rateLimitResponse(req, "org-preview", { limit: 30, windowMs: 60_000 });
  if (limited) return limited;
  if (!hasSupabase()) return Response.json({ error: "db_not_configured" }, { status: 503 });
  const code = req.nextUrl.searchParams.get("code") ?? "";
  if (!INVITE_CODE_RE.test(code)) return Response.json({ error: "invite_invalid" }, { status: 404 });
  try {
    const invite = await previewInvite(code);
    if (!invite) return Response.json({ error: "invite_invalid" }, { status: 404 });
    return Response.json({ invite }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return orgFailure("preview", err);
  }
}
