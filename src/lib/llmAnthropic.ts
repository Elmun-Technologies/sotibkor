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
const DEFAULT_MODEL = process.env.ANTHROPIC_MODEL || "claude-haiku-5-5";
/** Server tomoni zaxira (fallbacks) faqat shu oilalarda bor; Haiku'da yo'q. */
const supportsFallback = (model: string) => /^claude-(opus|sonnet|fable)-5/.test(model);
/** Haiku'da fikrlashni o'chiramiz: persona javobi qisqa, birinchi token tezroq keladi. */
const disableThinking = (model: string) => model.startsWith("claude-haiku") && process.env.ANTHROPIC_THINKING !== "on";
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
  /** Admin paneldagi model (bo'lmasa env/Haiku). */
  model?: string;
}): AsyncGenerator<string, void, unknown> {
  const anthropic = getAnthropicClient(opts.apiKey);
  const MODEL = opts.model || DEFAULT_MODEL;
  const SUPPORTS_FALLBACK = supportsFallback(MODEL);
  const DISABLE_THINKING = disableThinking(MODEL);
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

/**
 * Bir martalik (streaming emas) chaqiruv — baholovchi Claude'da ishlaganda.
 * JSON rejimi yo'q: prompt JSON talab qiladi, javobdan birinchi "{" dan oxirgi
 * "}" gacha olinadi (normalizeScore qolganini tuzatadi, buzuq bo'lsa qayta so'raladi).
 */
export async function completeOnceClaude(opts: {
  systemPrompt: string;
  userContent: string;
  model: string;
  maxTokens?: number;
  /** Qabul qilinadi, lekin yuborilmaydi (Claude 5.x'da qo'llab-quvvatlanmaydi). */
  temperature?: number;
  json?: boolean;
  label?: string;
  usage?: AiUsageMeta;
  apiKey?: string;
}): Promise<string> {
  const anthropic = getAnthropicClient(opts.apiKey);
  const startedAt = Date.now();
  const res = await anthropic.messages.create(
    {
      model: opts.model,
      // Haiku'da fikrlash o'chiq; Sonnet/Opus 5.6'da o'chirib bo'lmaydi va fikrlash
      // tokenlari ham max_tokens'ga kiradi — JSON kesilib qolmasin.
      max_tokens: disableThinking(opts.model) ? (opts.maxTokens ?? 1024) : Math.max(opts.maxTokens ?? 1024, 8000),
      ...(disableThinking(opts.model) ? { thinking: { type: "disabled" as const } } : {}),
      // temperature yuborilmaydi: joriy Claude modellari uni rad etadi (400).
      system: opts.systemPrompt,
      messages: [{ role: "user", content: opts.userContent }],
    },
    { timeout: Number(process.env.ANTHROPIC_SCORE_TIMEOUT_MS) || 45_000, maxRetries: 1 },
  );
  const text = res.content
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("")
    .trim();
  const u = res.usage;
  if (opts.usage) {
    const cached = u.cache_read_input_tokens ?? 0;
    const input = (u.input_tokens ?? 0) + cached + (u.cache_creation_input_tokens ?? 0);
    recordAiUsage({
      ...opts.usage,
      kind: opts.label === "score" ? "score" : "complete",
      provider: "anthropic",
      model: opts.model,
      inputTokens: input,
      cachedTokens: cached,
      outputTokens: u.output_tokens ?? 0,
      costMicros: tokenCostMicros(opts.model, { input, cached, output: u.output_tokens ?? 0 }),
      latencyMs: Date.now() - startedAt,
    });
  }
  if (!opts.json) return text;
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  return start >= 0 && end > start ? text.slice(start, end + 1) : text;
}
