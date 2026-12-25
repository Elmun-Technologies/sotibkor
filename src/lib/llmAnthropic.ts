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

/** Standart model; ovoz aylanasi tezligi uchun boshqasini env'da tanlash mumkin. */
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-6";
/** Qisqa replikalar uchun past "effort" — birinchi token tezroq keladi. */
const EFFORT = (process.env.ANTHROPIC_EFFORT || "low") as "low" | "medium" | "high";
/**
 * Fikrlash tokenlari ham shu chegaraga kiradi, shuning uchun OpenAI'dagi 180 dan
 * kattaroq. Javob qisqaligini prompt (_ovoz.md) boshqaradi.
 */
const MAX_TOKENS = Number(process.env.ANTHROPIC_PERSONA_MAX_TOKENS) || 1024;

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY sozlanmagan (muhit faylini tekshiring).");
  }
  if (!client) {
    client = new Anthropic({
      timeout: Number(process.env.ANTHROPIC_TIMEOUT_MS) || 15000,
      // Kritik yo'l: qayta urinish latency qo'shadi, xatoda klient zaxiraga o'tadi.
      maxRetries: 0,
    });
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
}): AsyncGenerator<string, void, unknown> {
  const anthropic = getClient();
  const startedAt = Date.now();
  let firstTokenAt: number | null = null;

  const stream = anthropic.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: MAX_TOKENS,
      output_config: { effort: EFFORT },
      // Model biror sababga ko'ra rad etsa, server shu so'rovni zaxira modelda
      // qayta ishlaydi — suhbat uzilib qolmaydi.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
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
