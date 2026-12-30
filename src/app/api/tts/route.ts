/**
 * POST /api/tts — matn → audio. Provayder (Aisha / ElevenLabs / VoiceLab) va har
 * persona ovozi admin paneldan tanlanadi.
 * Kirish: { text, persona? } — ovozni server persona bo'yicha tanlaydi
 * (klient ixtiyoriy ovoz nomi yubora olmaydi: xarajat va suiiste'mol himoyasi).
 *
 * AISHA_API_KEY bo'lsa — real Aisha (TODO #1), audio qaytaradi.
 * Bo'lmasa — 501, klient brauzer Web Speech API (SpeechSynthesis) fallback'iga o'tadi.
 */

import { NextRequest } from "next/server";
import { prepareForTts } from "@/lib/uzText";
import { loadCreds } from "@/lib/settings/runtime";
import { getAppConfig } from "@/lib/settings/store";
import { isPersonaKey } from "@/lib/content";
import { synthesize, ttsCostMicros, ttsReady } from "@/lib/voice";
import { rateLimitResponse, rejectCrossOrigin, requireAuthenticatedUser } from "@/lib/apiSecurity";
import { readJsonBody } from "@/lib/http";

import { recordAiUsage } from "@/lib/db/aiUsage";

export const runtime = "nodejs";

// Bitta gap bunchalik uzun bo'lmaydi (xarajat/DoS himoyasi).
const MAX_TEXT_LEN = 2000;

export async function POST(req: NextRequest) {
  const crossOrigin = rejectCrossOrigin(req);
  if (crossOrigin) return crossOrigin;
  const [creds, cfg] = await Promise.all([loadCreds(), getAppConfig()]);
  const provider = cfg.tts.provider;
  if (provider === "browser" || !ttsReady(provider, cfg, creds)) {
    return Response.json(
      {
        error: "tts_not_configured",
        message: "Server TTS sozlanmagan (admin → Sozlamalar). Web Speech fallback.",
      },
      { status: 501 },
    );
  }

  const auth = await requireAuthenticatedUser();
  if (auth.response) return auth.response;
  const limited = rateLimitResponse(
    req,
    "tts",
    // Har gap alohida so'rov: tez suhbatda 30/daq yetmay, ovoz brauzerga o'tib ketardi.
    { limit: 90, windowMs: 60_000 },
    auth.userId,
  );
  if (limited) return limited;

  const parsed = await readJsonBody<{ text?: unknown; persona?: unknown }>(req, 16 * 1024);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: parsed.status });
  }
  const body = parsed.data;
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "So'rov shakli noto'g'ri." }, { status: 400 });
  }
  if (typeof body.text !== "string" || !body.text.trim()) {
    return Response.json({ error: "text bo'sh." }, { status: 400 });
  }
  if (body.text.length > MAX_TEXT_LEN) {
    return Response.json({ error: "Matn juda uzun." }, { status: 413 });
  }
  const role = isPersonaKey(body.persona) ? body.persona : null;

  try {
    const ttsText = prepareForTts(body.text);
    const started = Date.now();
    const result = await synthesize({ provider, text: ttsText, role, cfg, creds });
    recordAiUsage({
      userId: auth.userId,
      kind: "tts",
      provider: result.provider,
      model: result.model,
      chars: ttsText.length,
      costMicros: ttsCostMicros(cfg, result.provider, ttsText.length),
      latencyMs: Date.now() - started,
    });
    return new Response(result.audio, {
      headers: { "Content-Type": result.mimeType, "Cache-Control": "no-store" },
    });
  } catch (err) {
    // Aisha'dan kelgan xom xato matnini klientga chiqarmaymiz (info-leak) —
    // faqat serverda loglaymiz.
    console.error("[api/tts] xato:", err instanceof Error ? err.message : err);
    return Response.json({ error: "tts_failed" }, { status: 502 });
  }
}
