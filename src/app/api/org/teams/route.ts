/** POST /api/org/teams {name} — kompaniya ichida jamoa (filial, bo'lim) yaratish. */

import { NextRequest } from "next/server";
import { readJsonBody } from "@/lib/http";
import { clean, orgFailure, orgGuard } from "@/lib/orgApi";
import { createTeam } from "@/lib/db/org";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  const g = await orgGuard(req, true);
  if (g.response) return g.response;
  const parsed = await readJsonBody<Record<string, unknown>>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const name = clean(parsed.data?.name, 80);
  if (name.length < 2) return Response.json({ error: "invalid_name" }, { status: 400 });
  try {
    return Response.json({ id: await createTeam(g.userId, name) });
  } catch (err) {
    return orgFailure("teams POST", err);
  }
}
