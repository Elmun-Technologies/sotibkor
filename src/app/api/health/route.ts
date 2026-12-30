/**
 * GET /api/health — process liveness va konfiguratsiya holati.
 * Maxfiy qiymatlarni qaytarmaydi; `ok` faqat server tirikligini bildiradi.
 * Provayder kalitlari admin paneldan (baza) yoki env'dan bo'lishi mumkin.
 */

import { hasSupabase, hasSupabaseAuth } from "@/lib/config";
import { providerReadiness } from "@/lib/settings/runtime";
import { secretsStorageReady } from "@/lib/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const p = await providerReadiness();
  return Response.json(
    {
      ok: true,
      mode: p.voice ? "live" : "mock",
      providers: {
        openai: p.openai,
        anthropic: p.anthropic,
        aisha: p.aisha,
        elevenlabs: p.elevenlabs,
        voicelab: p.voicelab,
        supabase: hasSupabase(),
        supabaseAuth: hasSupabaseAuth(),
      },
      readiness: {
        voice: p.voice,
        database: hasSupabase(),
        auth: hasSupabaseAuth(),
        adminSecrets: secretsStorageReady(),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
