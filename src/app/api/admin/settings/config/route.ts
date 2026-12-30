/**
 * PUT /api/admin/settings/config — ish sozlamalarini saqlash (provayderlar, modellar,
 * ovozlar, narxlar). Faqat yuborilgan maydonlar o'zgaradi; noto'g'ri qiymat — 400.
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { ConfigValidationError, SettingsStorageUnavailable, saveAppConfig } from "@/lib/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  if (access.mode === "sample") return Response.json({ error: "sample_mode" }, { status: 409 });
  const limited = rateLimitResponse(req, "admin-settings", { limit: 30, windowMs: 60_000 }, access.userId);
  if (limited) return limited;
  const parsed = await readJsonBody<unknown>(req, 16 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  try {
    const config = await saveAppConfig(parsed.data, { id: access.userId, email: access.email });
    return Response.json({ config });
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      return Response.json({ error: err.code, field: err.field }, { status: 400 });
    }
    if (err instanceof SettingsStorageUnavailable) {
      return Response.json({ error: "storage_unavailable" }, { status: 503 });
    }
    console.error("[api/admin/settings/config]", err instanceof Error ? err.message : err);
    return Response.json({ error: "save_failed" }, { status: 502 });
  }
}
