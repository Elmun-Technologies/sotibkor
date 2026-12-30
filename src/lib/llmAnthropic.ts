/**
 * Claude (Anthropic) — mijoz personasi uchun muqobil provider.
 *
 * Nega: o'zbekcha tabiiy og'zaki nutq va imloda (h/x, o'/g') kichik OpenAI
 * modellari ko'p xato qiladi. LLM_PROVIDER=anthropic + ANTHROPIC_API_KEY bo'lsa
 * persona shu yerdan streaming qilinadi; aks holda OpenAI (llm.ts) ishlaydi.
 * Baholovchi hozircha OpenAI'da qoladi.
 *
 * Qoidalar (CLAUDE.md): kalit faqat process.env dan, prompt matni bu yerda yo'q
 * (chaqiruvchi /prompts'dan yuklab beradi), javob streaming.
 */

import Anthropic from "@anthropic-ai/sdk";
import type { ChatTurn } from "./llm";
import { tokenCostMicros } from "./aiCost";
import { recordAiUsage, type AiUsageMeta } from "./db/aiUsage";

/**
 * Standart model — Claude Haiku 5.5: qisqa og'zaki replikalar uchun eng tez va
 * eng arzon ($0.10 / $0.50 har 1 mln token). Sifat kerak bo'lsa env'da
 * ANTHROPIC_MODEL=claude-sonnet-5-6 yoki claude-opus-5-6.
 */
const MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
/** Server tomoni zaxira (fallbacks) faqat shu oilalarda bor; Haiku'da yo'q. */
const SUPPORTS_FALLBACK = /^claude-(opus|sonnet|fable)-5/.test(MODEL);
/** Haiku'da fikrlashni o'chiramiz: persona javobi qisqa, birinchi token tezroq keladi. */
const DISABLE_THINKING = MODEL.startsWith("claude-haiku") && process.env.ANTHROPIC_THINKING !== "on";
/** Qisqa replikalar uchun past "effort" — birinchi token tezroq keladi. */
const EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
/**
 * Fikrlash tokenlari ham shu chegaraga kiradi, shuning uchun OpenAI'dagi 180 dan
 * kattaroq. Javob qisqaligini prompt (_ovoz.md) boshqaradi.
 */
const MAX_TOKENS = Number(process.env.ANTHROPIC_PERSONA_MAX_TOKENS) || 1024;

// Kalit admin paneldan almashtirilishi mumkin — klient kalit bo'yicha keshlanadi.
const clients = new Map<string, Anthropic>();

export function getAnthropicClient(apiKeyOverride?: string): Anthropic {
  const apiKey = apiKeyOverride || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    throw new Error("Claude kaliti sozlanmagan (admin → Sozlamalar yoki ANTHROPIC_API_KEY).");
  }
  let client = clients.get(apiKey);
  if (!client) {
    if (clients.size >= 4) clients.clear();
    client = new Anthropic({
      apiKey,
      timeout: Number(process.env.ANTHROPIC_TIMEOUT_MS) || 15000,
      // Kritik yo'l: qayta urinish latency qo'shadi, xatoda klient zaxiraga o'tadi.
      maxRetries: 0,
    });
    clients.set(apiKey, client);
  }
  return client;
}

/**
 * Persona javobini matn bo'laklari oqimi qilib beradi.
 * `stable` — har qo'ng'iroqda bir xil qism (persona + ovoz + til qoidalari),
 * keshlanadi; `dynamic` — shu qo'ng'iroq vaziyati (soha, mahsulot, daraja).
 */
export async function* streamPersonaClaude(opts: {
  stable: string;
  dynamic: string;
  history: ChatTurn[];
  signal?: AbortSignal;
  usage?: AiUsageMeta;
  /** Admin paneldagi kalit (bo'lmasa env). */
  apiKey?: string;
}): AsyncGenerator<string, void, unknown> {
  const anthropic = getAnthropicClient(opts.apiKey);
  const startedAt = Date.now();
  let firstTokenAt: number | null = null;

  const stream = anthropic.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT },
      ...(DISABLE_THINKING ? { thinking: { type: "disabled" as const } } : {}),
      // Model biror sababga ko'ra rad etsa, server shu so'rovni zaxira modelda
      // qayta ishlaydi — suhbat uzilib qolmaydi (Haiku'da bu imkoniyat yo'q).
      ...(SUPPORTS_FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      system: [
        { type: "text", text: opts.stable, cache_control: { type: "ephemeral" } },
        ...(opts.dynamic ? [{ type: "text" as const, text: opts.dynamic }] : []),
      ],
      messages: opts.history.map((t) => ({ role: t.role, content: t.content })),
    },
    { signal: opts.signal },
  );

  try {
    for await (const event of stream) {
      if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
        if (firstTokenAt === null) firstTokenAt = Date.now();
        yield event.delta.text;
      }
    }
  } finally {
    const final = await stream.finalMessage().catch(() => null);
    const u = final?.usage;
    if (u && opts.usage) {
      const cached = u.cache_read_input_tokens ?? 0;
      const input = (u.input_tokens ?? 0) + cached + (u.cache_creation_input_tokens ?? 0);
      recordAiUsage({
        ...opts.usage,
        kind: "persona",
        provider: "anthropic",
        model: MODEL,
        inputTokens: input,
        cachedTokens: cached,
        outputTokens: u.output_tokens ?? 0,
        costMicros: tokenCostMicros(MODEL, { input, cached, output: u.output_tokens ?? 0 }),
        latencyMs: Date.now() - startedAt,
      });
    }
    console.info(
      [
        "[llm] persona",
        `provider=anthropic model=${MODEL}`,
        firstTokenAt !== null ? `first_token_ms=${firstTokenAt - startedAt}` : null,
        `total_ms=${Date.now() - startedAt}`,
        u ? `in=${u.input_tokens} cached=${u.cache_read_input_tokens ?? 0} out=${u.output_tokens}` : null,
        final?.stop_reason ? `stop=${final.stop_reason}` : null,
      ]
        .filter(Boolean)
        .join(" "),
    );
  }
}
