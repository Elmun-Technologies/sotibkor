/**
 * /api/t — o'z analitikamiz uchun hodisa qabul qilish (sendBeacon).
 * Anonim id cookie'dan yoki tanadan; foydalanuvchi id faqat server sessiyasidan.
 * IP saqlanmaydi; botlar va noma'lum hodisalar e'tiborsiz qoldiriladi.
 */

import { NextRequest } from "next/server";
import { hasSupabase, hasSupabaseAuth } from "@/lib/config";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { currentUserId } from "@/lib/supabase/user";
import { cleanPath, isAnonId, isBot, isEventName, normalizeTouch, type Touch } from "@/lib/analytics/events";
import { ingestEvent } from "@/lib/analytics/server";

export const runtime = "nodejs";

const NO_CONTENT = () => new Response(null, { status: 204 });

interface Body {
  aid?: unknown;
  name?: unknown;
  path?: unknown;
  props?: unknown;
  touch?: unknown;
  lang?: unknown;
}

function parseTouch(raw: unknown): Touch | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const t = raw as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : null);
  if (!str(t.source)) return null;
  // Brauzer allaqachon normallashtirgan, lekin server qayta tekshiradi.
  return normalizeTouch(
    {
      utm_source: str(t.source),
      utm_medium: str(t.medium),
      utm_campaign: str(t.campaign),
      utm_content: str(t.content),
      utm_term: str(t.term),
      landing: str(t.landing),
      click: str(t.click),
      referrer: str(t.referrer) ? `https://${str(t.referrer)}` : null,
    },
    true,
  );
}

export async function POST(req: NextRequest) {
  if (rejectCrossOrigin(req)) return NO_CONTENT();
  if (!hasSupabase()) return NO_CONTENT();
  const ua = req.headers.get("user-agent");
  if (isBot(ua)) return NO_CONTENT();
  const limited = rateLimitResponse(req, "track", { limit: 120, windowMs: 60_000 });
  if (limited) return limited;

  const parsed = await readJsonBody<Body>(req, 8 * 1024);
  if (!parsed.ok || !parsed.data || typeof parsed.data !== "object") return NO_CONTENT();
  const body = parsed.data;
  const cookieId = req.cookies.get("sk_aid")?.value;
  const anonId = isAnonId(cookieId) ? cookieId : isAnonId(body.aid) ? body.aid : null;
  if (!anonId || !isEventName(body.name)) return NO_CONTENT();

  const userId = hasSupabaseAuth() ? await currentUserId() : null;
  await ingestEvent({
    anonId,
    userId,
    name: body.name,
    path: cleanPath(body.path),
    props: (body.props as Record<string, unknown>) ?? {},
    touch: parseTouch(body.touch),
    userAgent: ua,
    lang: typeof body.lang === "string" ? body.lang.slice(0, 5) : null,
  });
  return NO_CONTENT();
}
