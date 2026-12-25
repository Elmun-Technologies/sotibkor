/** /api/org/invites — taklif havolasi: POST {teamId?, maxUses?, days?} yaratish, DELETE ?id= bekor qilish. */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { newInviteCode } from "@/lib/org";
import { UUID_RE, orgFailure, orgGuard } from "@/lib/orgApi";
import { createInvite, revokeInvite } from "@/lib/db/org";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 2 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const teamId = typeof parsed.data?.teamId === "string" && UUID_RE.test(parsed.data.teamId) ? parsed.data.teamId : null;
  const maxUses = Math.round(Number(parsed.data?.maxUses) || 50);
  const days = Math.round(Number(parsed.data?.days) || 30);
  try {
    return Response.json({ invite: await createInvite(g.userId, newInviteCode(), teamId, maxUses, days) });
  } catch (err) {
    return orgFailure("invites POST", err);
  }
}

export async function DELETE(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID_RE.test(id)) return Response.json({ error: "invalid_id" }, { status: 400 });
  try {
    return Response.json({ ok: await revokeInvite(g.userId, id) });
  } catch (err) {
    return orgFailure("invites DELETE", err);
  }
}
