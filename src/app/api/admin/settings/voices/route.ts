/**
 * GET /api/admin/settings/voices?provider=elevenlabs|voicelab|aisha — tanlash uchun
 * ovozlar ro'yxati (amaldagi kalit bilan). Aisha'da ro'yxat API'si yo'q: o'rnatilgan
 * "Gulnoza" va o'z ovozingiz raqami (voice_id).
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse } from "@/lib/apiSecurity";
import { getSecret } from "@/lib/settings/store";
import { elevenVoices, ProviderHttpError } from "@/lib/voice/elevenlabs";
import { voicelabVoices } from "@/lib/voice/voicelab";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const limited = rateLimitResponse(
    req,
    "admin-settings-voices",
    { limit: 20, windowMs: 60_000 },
    access.mode === "live" ? access.userId : null,
  );
  if (limited) return limited;
  const provider = req.nextUrl.searchParams.get("provider");
  try {
    if (provider === "aisha") return Response.json({ voices: [{ id: "Gulnoza", name: "Gulnoza" }] });
    if (provider === "elevenlabs") {
      const key = await getSecret("elevenlabs_api_key");
      if (!key) return Response.json({ error: "missing_key" }, { status: 409 });
      return Response.json({ voices: await elevenVoices(key) });
    }
    if (provider === "voicelab") {
      const key = await getSecret("voicelab_api_key");
      if (!key) return Response.json({ error: "missing_key" }, { status: 409 });
      return Response.json({ voices: await voicelabVoices(key) });
    }
    return Response.json({ error: "unknown_provider" }, { status: 400 });
  } catch (err) {
    const status = err instanceof ProviderHttpError ? err.status : 0;
    console.error("[api/admin/settings/voices]", err instanceof Error ? err.message : err);
    return Response.json({ error: status ? `http_${status}` : "network" }, { status: 502 });
  }
}
