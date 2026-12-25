/**
 * /api/admin/payments — to'lovlar ro'yxati (GET) va qo'lda kiritish (POST).
 * Payme/Click webhook ulanganda shu jadvalga avtomatik yoziladi.
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { buildPaymentInput } from "@/lib/analytics/report";
import { samplePayments } from "@/lib/analytics/sample";
import { createPayment, listPayments, PaymentUserNotFound } from "@/lib/db/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  if (access.mode === "sample") return Response.json({ sample: true, payments: samplePayments() });
  try {
    return Response.json({ sample: false, payments: await listPayments() }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/admin/payments]", err instanceof Error ? err.message : err);
    return Response.json({ error: "report_failed" }, { status: 502 });
  }
}

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  if (access.mode === "sample") return Response.json({ error: "sample_mode" }, { status: 409 });
  const limited = rateLimitResponse(req, "admin-payments", { limit: 30, windowMs: 60_000 }, access.userId);
  if (limited) return limited;
  const parsed = await readJsonBody<unknown>(req, 8 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const input = buildPaymentInput(parsed.data);
  if (!input.ok) return Response.json({ error: input.error }, { status: 400 });
  try {
    const id = await createPayment(input.value, access.userId);
    return Response.json({ id }, { status: 201 });
  } catch (err) {
    if (err instanceof PaymentUserNotFound) return Response.json({ error: "user_not_found" }, { status: 404 });
    console.error("[api/admin/payments] POST", err instanceof Error ? err.message : err);
    return Response.json({ error: "payment_save_failed" }, { status: 502 });
  }
}
