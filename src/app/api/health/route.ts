/**
 * GET /api/health — process liveness va konfiguratsiya holati.
 * Maxfiy qiymatlarni qaytarmaydi; `ok` faqat server tirikligini bildiradi.
 * Provayder kalitlari va tanlovi admin paneldan (baza) yoki env'dan.
 */

import { hasSupabase, hasSupabaseAuth } from "@/lib/config";
import { aishaCreds, llmChoice, loadCreds } from "@/lib/settings/runtime";
import { getAppConfig, secretsStorageReady } from "@/lib/settings/store";
import { sttReady, ttsReady } from "@/lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const [creds, cfg] = await Promise.all([loadCreds(), getAppConfig()]);
  const persona = llmChoice(cfg, "persona", creds);
  const stt = sttReady(cfg.stt.provider, creds);
  const tts = ttsReady(cfg.tts.provider, cfg, creds);
  const voice = !!persona && stt && hasSupabaseAuth();
  return Response.json(
    {
      ok: true,
      mode: voice ? "live" : "mock",
      providers: {
        openai: !!creds.openai_api_key,
        anthropic: !!creds.anthropic_api_key,
        aisha: !!aishaCreds(creds),
        elevenlabs: !!creds.elevenlabs_api_key,
        voicelab: !!creds.voicelab_api_key,
        supabase: hasSupabase(),
        supabaseAuth: hasSupabaseAuth(),
      },
      selected: {
        persona: persona ? persona.provider : "mock",
        stt: stt ? cfg.stt.provider : "browser",
        tts: tts ? cfg.tts.provider : "browser",
        realtime: cfg.realtime.provider,
      },
      readiness: {
        voice,
        database: hasSupabase(),
        auth: hasSupabaseAuth(),
        adminSecrets: secretsStorageReady(),
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
