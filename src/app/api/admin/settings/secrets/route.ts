/**
 * PUT /api/admin/settings/secrets — kalitni kiritish/almashtirish { key, value }.
 * DELETE /api/admin/settings/secrets?key=… — bazadagi kalitni o'chirish.
 * Qiymat shifrlanib saqlanadi; javobda faqat oxirgi 4 belgi.
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { isSecretKey, validateSecretValue } from "@/lib/settings/catalog";
import { lastFour } from "@/lib/settings/crypto";
import { SettingsStorageUnavailable, deleteSecret, saveSecret } from "@/lib/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function guard(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return { response: crossOrigin } as const;
  const access = await requireAdmin();
  if (!access.ok) return { response: access.response } as const;
  if (access.mode === "sample") {
    return { response: Response.json({ error: "sample_mode" }, { status: 409 }) } as const;
  }
  const limited = rateLimitResponse(req, "admin-settings", { limit: 30, windowMs: 60_000 }, access.userId);
  if (limited) return { response: limited } as const;
  return { actor: { id: access.userId, email: access.email } } as const;
}

export async function PUT(req: NextRequest) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const parsed = await readJsonBody<{ key?: unknown; value?: unknown }>(req, 4 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const key = parsed.data?.key;
  if (!isSecretKey(key)) return Response.json({ error: "unknown_key" }, { status: 400 });
  const checked = validateSecretValue(parsed.data?.value);
  if (!checked.ok) return Response.json({ error: checked.error }, { status: 400 });
  try {
    await saveSecret(key, checked.value, g.actor);
    return Response.json({ key, last4: lastFour(checked.value) });
  } catch (err) {
    if (err instanceof SettingsStorageUnavailable) {
      return Response.json({ error: "storage_unavailable" }, { status: 503 });
    }
    console.error("[api/admin/settings/secrets] PUT", err instanceof Error ? err.message : err);
    return Response.json({ error: "save_failed" }, { status: 502 });
  }
}

export async function DELETE(req: NextRequest) {
  const g = await guard(req);
  if ("response" in g) return g.response;
  const key = req.nextUrl.searchParams.get("key");
  if (!isSecretKey(key)) return Response.json({ error: "unknown_key" }, { status: 400 });
  try {
    await deleteSecret(key, g.actor);
    return Response.json({ key, removed: true });
  } catch (err) {
    if (err instanceof SettingsStorageUnavailable) {
      return Response.json({ error: "storage_unavailable" }, { status: 503 });
    }
    console.error("[api/admin/settings/secrets] DELETE", err instanceof Error ? err.message : err);
    return Response.json({ error: "delete_failed" }, { status: 502 });
  }
}
