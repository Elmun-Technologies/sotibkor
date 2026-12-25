/**
 * /api/portfolio — sotuvchining o'z portfoliosi.
 * GET: profil + tasdiqlangan statistika. PUT: saqlash (ochiq/yopiq, havolani yangilash).
 * Ochiq sahifa: /p/<slug> (server component, faqat is_public).
 */

import { NextRequest } from "next/server";
import { hasSupabase } from "@/lib/config";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { buildPortfolioInput } from "@/lib/portfolio";
import { getOwnPortfolio, saveOwnPortfolio } from "@/lib/db/portfolio";
import { trackServer } from "@/lib/analytics/server";

export const runtime = "nodejs";

function dbMissing() {
  return Response.json({ error: "db_not_configured" }, { status: 503 });
}

export async function GET() {
  if (!hasSupabase()) return dbMissing();
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const portfolio = await getOwnPortfolio(auth.userId);
  return portfolio ? Response.json(portfolio) : dbMissing();
}

export async function PUT(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  if (!hasSupabase()) return dbMissing();
  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const limited = rateLimitResponse(req, "portfolio", { limit: 20, windowMs: 60_000 }, auth.userId);
  if (limited) return limited;

  const parsed = await readJsonBody<Record<string, unknown>>(req, 16 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  try {
    const saved = await saveOwnPortfolio(auth.userId, buildPortfolioInput(parsed.data), {
      regenerateSlug: parsed.data?.regenerateSlug === true,
    });
    if (saved?.isPublic) void trackServer("portfolio_published", { userId: auth.userId, path: "/portfolio" });
    return saved ? Response.json(saved) : dbMissing();
  } catch (err) {
    console.error("[api/portfolio] xato:", err instanceof Error ? err.message : err);
    return Response.json({ error: "portfolio_save_failed" }, { status: 502 });
  }
}
