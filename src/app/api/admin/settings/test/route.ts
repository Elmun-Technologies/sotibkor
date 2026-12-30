/**
 * POST /api/admin/settings/test { key } — amaldagi kalit bilan eng kichik haqiqiy
 * so'rov: ishlayaptimi va kechikish (ms). Natija auditga yoziladi.
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { isSecretKey } from "@/lib/settings/catalog";
import { runProbe } from "@/lib/settings/probes";
import { aishaBaseUrl } from "@/lib/settings/runtime";
import { getSecret, writeAudit } from "@/lib/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const limited = rateLimitResponse(
    req,
    "admin-settings-test",
    { limit: 20, windowMs: 60_000 },
    access.mode === "live" ? access.userId : null,
  );
  if (limited) return limited;
  const parsed = await readJsonBody<{ key?: unknown }>(req, 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const key = parsed.data?.key;
  if (!isSecretKey(key)) return Response.json({ error: "unknown_key" }, { status: 400 });

  const result = await runProbe(key, await getSecret(key), { aishaBaseUrl: aishaBaseUrl() ?? undefined });
  if (access.mode === "live") {
    await writeAudit({ id: access.userId, email: access.email }, "test", key, {
      ok: result.ok,
      latencyMs: result.latencyMs,
      ...(result.error ? { error: result.error } : {}),
    });
  }
  return Response.json(result, { headers: { "Cache-Control": "no-store" } });
}
