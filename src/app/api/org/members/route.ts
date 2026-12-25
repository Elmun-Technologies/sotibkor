/**
 * /api/org/members — boshqaruvchi uchun.
 * PATCH {memberId, teamId?|role?}: jamoaga o'tkazish yoki (faqat egasi) menejer qilish.
 * DELETE ?id=: xodimni kompaniyadan chiqarish.
 */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { UUID_RE, orgFailure, orgGuard } from "@/lib/orgApi";
import { removeMember, setMemberRole, setMemberTeam } from "@/lib/db/org";

export const runtime = "nodejs";

export async function PATCH(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const d = parsed.data ?? {};
  const memberId = typeof d.memberId === "string" && UUID_RE.test(d.memberId) ? d.memberId : "";
  if (!memberId) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    if (d.role === "manager" || d.role === "member") {
      return Response.json({ ok: await setMemberRole(g.userId, memberId, d.role) });
    }
    if ("teamId" in d) {
      const teamId = typeof d.teamId === "string" && UUID_RE.test(d.teamId) ? d.teamId : null;
      return Response.json({ ok: await setMemberTeam(g.userId, memberId, teamId) });
    }
    return Response.json({ error: "nothing_to_change" }, { status: 400 });
  } catch (err) {
    return orgFailure("members PATCH", err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    return Response.json({ ok: await removeMember(g.userId, id) });
  } catch (err) {
    return orgFailure("members DELETE", err);
  }
}
