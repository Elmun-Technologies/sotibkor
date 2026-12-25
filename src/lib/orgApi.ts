/** /api/org/* uchun umumiy tekshiruvlar (server). */

import type { NextRequest } from "next/server";
import { hasSupabase } from "@/lib/config";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { orgError } from "@/lib/org";

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Guard = { userId: string; response: null } | { userId: null; response: Response };

export async function orgGuard(req: NextRequest, mutate: boolean): Promise<Guard> {
  if (mutate) {
    const crossOrigin = rejectCrossOrigin(req);
    if (crossOrigin) return { userId: null, response: crossOrigin };
  }
  if (!hasSupabase()) return { userId: null, response: Response.json({ error: "db_not_configured" }, { status: 503 }) };
  const auth = await requireAuthenticatedUser();
  if (auth.response) return { userId: null, response: auth.response };
  if (mutate) {
    const limited = rateLimitResponse(req, "org", { limit: 30, windowMs: 60_000 }, auth.userId);
    if (limited) return { userId: null, response: limited };
  }
  return { userId: auth.userId, response: null };
}

export function orgFailure(where: string, err: unknown): Response {
  const message = err instanceof Error ? err.message : String(err);
  const { code, status } = orgError(message);
  if (status >= 500) console.error(`[api/org] ${where}`, message);
  return Response.json({ error: code }, { status });
}

export function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.replace(/[<>{}`\u0000-\u001f]/g, "").trim().slice(0, max) : "";
}
