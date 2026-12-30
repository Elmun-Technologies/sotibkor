/** AI so'rovlari xarajatini `ai_usage` jadvaliga yozish (fon rejimida, xato ilovani to'xtatmaydi). */

import { getSupabase } from "./client";

export type AiKind = "persona" | "score" | "stt" | "tts" | "complete";

export interface AiUsageMeta {
  userId: string | null;
  sessionId?: string | null;
}

export interface AiUsageRow extends AiUsageMeta {
  kind: AiKind;
  provider: "openai" | "anthropic" | "aisha" | "elevenlabs" | "voicelab";
  model: string;
  inputTokens?: number;
  cachedTokens?: number;
  outputTokens?: number;
  audioSeconds?: number;
  chars?: number;
  costMicros: number;
  latencyMs?: number;
}

export function recordAiUsage(row: AiUsageRow): void {
  const db = getSupabase();
  if (!db) return;
  void db
    .from("ai_usage")
    .insert({
      user_id: row.userId,
      session_id: row.sessionId ?? null,
      kind: row.kind,
      provider: row.provider,
      model: row.model.slice(0, 60),
      input_tokens: row.inputTokens ?? 0,
      cached_tokens: row.cachedTokens ?? 0,
      output_tokens: row.outputTokens ?? 0,
      audio_seconds: row.audioSeconds ? Math.round(row.audioSeconds * 10) / 10 : 0,
      chars: row.chars ?? 0,
      cost_micros: Math.max(0, Math.round(row.costMicros)),
      latency_ms: row.latencyMs ?? null,
    })
    .then(({ error }) => {
      if (error) console.error("[ai_usage] yozib bo'lmadi:", error.message);
    });
}
