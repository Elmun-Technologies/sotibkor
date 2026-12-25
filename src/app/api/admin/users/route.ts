/** /api/admin/users?q=&page=1 — foydalanuvchilar ro'yxati. */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { sampleUsers } from "@/lib/analytics/sample";
import { getAdminUsers } from "@/lib/db/admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PAGE_SIZE = 50;

export async function GET(req: NextRequest) {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 80);
  const page = Math.max(1, Math.min(1000, Number(req.nextUrl.searchParams.get("page")) || 1));
  const offset = (page - 1) * PAGE_SIZE;
  if (access.mode === "sample") {
    return Response.json({ sample: true, pageSize: PAGE_SIZE, ...sampleUsers(q, PAGE_SIZE, offset) });
  }
  try {
    const data = await getAdminUsers(q, PAGE_SIZE, offset);
    return Response.json({ sample: false, pageSize: PAGE_SIZE, ...data }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/admin/users]", err instanceof Error ? err.message : err);
    return Response.json({ error: "report_failed" }, { status: 502 });
  }
}
