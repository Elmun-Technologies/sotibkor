/**
 * POST /api/admin/settings/ab { provider, text, voice? } — admin A/B sinovi:
 * bir xil o'zbekcha gapni tanlangan TTS'da ovozga aylantiradi. Kechikish va
 * belgilar sarlavhada qaytadi; xarajat ai_usage'ga, natija auditga yoziladi.
 */

import { NextRequest } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { rateLimitResponse, rejectCrossOrigin } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";
import { VOICE_PROVIDERS, voiceFor, type VoiceProvider } from "@/lib/settings/config";
import { loadCreds } from "@/lib/settings/runtime";
import { getAppConfig, writeAudit } from "@/lib/settings/store";
import { prepareForTts } from "@/lib/uzText";
import { synthesize, ttsCostMicros, ttsReady } from "@/lib/voice";
import { ProviderHttpError } from "@/lib/voice/elevenlabs";
import { recordAiUsage } from "@/lib/db/aiUsage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_TEXT = 300;
const VOICE_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  const actorId = access.mode === "live" ? access.userId : null;
  const limited = rateLimitResponse(req, "admin-settings-ab", { limit: 20, windowMs: 60_000 }, actorId);
  if (limited) return limited;

  const parsed = await readJsonBody<{ provider?: unknown; text?: unknown; voice?: unknown }>(req, 4 * 1024);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: parsed.status });
  const { provider, text, voice } = parsed.data ?? {};
  if (typeof provider !== "string" || !(VOICE_PROVIDERS as readonly string[]).includes(provider)) {
    return Response.json({ error: "unknown_provider" }, { status: 400 });
  }
  if (typeof text !== "string" || !text.trim() || text.length > MAX_TEXT) {
    return Response.json({ error: "text" }, { status: 400 });
  }
  if (voice !== undefined && voice !== "" && (typeof voice !== "string" || !VOICE_RE.test(voice))) {
    return Response.json({ error: "voice_missing" }, { status: 400 });
  }
  const vp = provider as VoiceProvider;
  const [creds, cfg] = await Promise.all([loadCreds(), getAppConfig()]);
  const chosenVoice = (typeof voice === "string" && voice) || voiceFor(cfg, vp, "default");
  const keyed =
    vp === "aisha"
      ? ttsReady("aisha", cfg, creds)
      : vp === "elevenlabs"
        ? !!creds.elevenlabs_api_key
        : !!creds.voicelab_api_key;
  if (!keyed) return Response.json({ error: "missing_key" }, { status: 409 });
  if (!chosenVoice) return Response.json({ error: "voice_missing" }, { status: 409 });

  const ttsText = prepareForTts(text.trim());
  try {
    const r = await synthesize({ provider: vp, text: ttsText, voice: chosenVoice, cfg, creds });
    const cost = ttsCostMicros(cfg, vp, ttsText.length);
    recordAiUsage({
      userId: actorId,
      kind: "tts",
      provider: vp,
      model: r.model,
      chars: ttsText.length,
      costMicros: cost,
      latencyMs: r.latencyMs,
    });
    if (access.mode === "live") {
      await writeAudit({ id: access.userId, email: access.email }, "test", `tts:${vp}`, {
        ok: true,
        latencyMs: r.latencyMs,
        summary: `A/B ${chosenVoice}`,
      });
    }
    return new Response(r.audio, {
      headers: {
        "Content-Type": r.mimeType,
        "Cache-Control": "no-store",
        "X-Latency-Ms": String(r.latencyMs),
        "X-Chars": String(ttsText.length),
        "X-Cost-Micros": String(cost),
      },
    });
  } catch (err) {
    const status = err instanceof ProviderHttpError ? err.status : 0;
    console.error("[api/admin/settings/ab]", err instanceof Error ? err.message : err);
    if (access.mode === "live") {
      await writeAudit({ id: access.userId, email: access.email }, "test", `tts:${vp}`, {
        ok: false,
        error: status ? `http_${status}` : "network",
      });
    }
    return Response.json({ error: status ? `http_${status}` : "network" }, { status: 502 });
  }
}
