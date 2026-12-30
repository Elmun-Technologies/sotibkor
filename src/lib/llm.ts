/**
 * OpenAI klienti — mijoz personasi va baholovchi uchun.
 *
 * Qat'iy qoidalar (CLAUDE.md):
 *  - OPENAI_API_KEY faqat process.env dan (server-only).
 *  - Promptlar FAQAT /prompts papkadan yuklanadi — bu yerda string prompt YO'Q.
 *  - LLM chaqiruvlar STREAMING: birinchi to'liq gap tayyor bo'lishi bilan TTS'ga.
 *  - Latency: first-token ~400ms byudjeti.
 */

import OpenAI from "openai";
import { promises as fs } from "node:fs";
import path from "node:path";
import { PERSONALAR, type PersonaKey } from "./content";
import { tokenCostMicros } from "./aiCost";
import { recordAiUsage, type AiKind, type AiUsageMeta } from "./db/aiUsage";

/** Latency byudjeti uchun kichik/tez model; sifat kerak bo'lsa OPENAI_MODEL=gpt-4o. */
const DEFAULT_MODEL = process.env.OPENAI_MODEL || "gpt-4o-mini";
/** Baholovchi alohida model ishlatishi mumkin (sifat > tezlik): OPENAI_SCORE_MODEL=gpt-4o. */
export const SCORE_MODEL = process.env.OPENAI_SCORE_MODEL || DEFAULT_MODEL;
const COMPLETE_TIMEOUT_MS = Number(process.env.OPENAI_SCORE_TIMEOUT_MS) || 45000;
/**
 * Persona javobi ovozga aylanadi: uzun javob = sekin TTS + ortiqcha xarajat.
 * 1–3 qisqa gap uchun ~180 token yetadi (o'zbekcha matn tokenlarga ko'p bo'linadi).
 */
const PERSONA_MAX_TOKENS = Number(process.env.OPENAI_PERSONA_MAX_TOKENS) || 180;
const PERSONA_TEMPERATURE = numberOr(process.env.OPENAI_PERSONA_TEMPERATURE, 0.8);

function numberOr(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) ? n : fallback;
}

// Kalit admin paneldan almashtirilishi mumkin — klient kalit bo'yicha keshlanadi.
const clients = new Map<string, OpenAI>();

function getClient(apiKeyOverride?: string): OpenAI {
  const apiKey = apiKeyOverride || process.env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("OpenAI kaliti sozlanmagan (admin → Sozlamalar yoki OPENAI_API_KEY).");
  }
  let client = clients.get(apiKey);
  if (!client) {
    if (clients.size >= 4) clients.clear();
    client = new OpenAI({
      apiKey,
      // Osilgan ulanish (VPN) kritik yo'lni ushlab qolmasin: butun so'rovga
      // qat'iy deadline. Streaming persona chaqiruvida qayta-urinishlar (retry)
      // latency qo'shadi — u yerda alohida maxRetries:0 beriladi.
      timeout: Number(process.env.OPENAI_TIMEOUT_MS) || 15000,
    });
    clients.set(apiKey, client);
  }
  return client;
}

/**
 * Prompt faylini /prompts papkadan yuklaydi va {{o'zgaruvchi}}larni almashtiradi.
 * Masalan: loadPrompt("personas/qimmatchi.md", { soha, mahsulot, level }).
 */
const promptCache = new Map<string, string>();

export async function loadPrompt(
  relativePath: string,
  vars: Record<string, string | number> = {},
): Promise<string> {
  // Prodda fayllar o'zgarmaydi — har replikada diskdan o'qimaymiz (kritik yo'l).
  // Dev'da promptni tahrirlab darrov sinash uchun keshlamaymiz.
  const cacheable = process.env.NODE_ENV === "production";
  let text = cacheable ? promptCache.get(relativePath) : undefined;
  if (text === undefined) {
    const full = path.join(process.cwd(), "prompts", relativePath);
    text = await fs.readFile(full, "utf8");
    if (cacheable) promptCache.set(relativePath, text);
  }
  // Bitta o'tishda almashtiramiz: qiymat ichidagi "{{...}}" (masalan foydalanuvchi
  // yozgan mahsulot tavsifi) ikkinchi marta o'zgaruvchi sifatida ochilmaydi.
  return text.replace(/\{\{(\w+)\}\}/g, (whole, key: string) =>
    Object.hasOwn(vars, key) ? String(vars[key]) : whole,
  );
}

/** Token sarfi va tezlikni serverda loglash (xarajat va latency monitoringi). */
function logUsage(
  label: string,
  model: string,
  startedAt: number,
  firstTokenAt: number | null,
  usage:
    | {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number } | null;
      }
    | null
    | undefined,
  meta?: AiUsageMeta,
): void {
  if (meta && usage) {
    const input = usage.prompt_tokens ?? 0;
    const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
    const output = usage.completion_tokens ?? 0;
    recordAiUsage({
      ...meta,
      kind: (["persona", "score"].includes(label) ? label : "complete") as AiKind,
      provider: "openai",
      model,
      inputTokens: input,
      cachedTokens: cached,
      outputTokens: output,
      costMicros: tokenCostMicros(model, { input, cached, output }),
      latencyMs: Date.now() - startedAt,
    });
  }
  const parts = [
    `[llm] ${label}`,
    `model=${model}`,
    firstTokenAt !== null ? `first_token_ms=${firstTokenAt - startedAt}` : null,
    `total_ms=${Date.now() - startedAt}`,
    usage ? `in=${usage.prompt_tokens ?? "?"}` : null,
    usage?.prompt_tokens_details?.cached_tokens
      ? `cached=${usage.prompt_tokens_details.cached_tokens}`
      : null,
    usage ? `out=${usage.completion_tokens ?? "?"}` : null,
  ];
  console.info(parts.filter(Boolean).join(" "));
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/**
 * Persona javobini STREAMING oqim qilib qaytaradi. Chaqiruvchi tomon oqimdan
 * gap-gap (`.`/`?`/`!`) ajratib, birinchi to'liq gapni darrov TTS'ga yuboradi.
 *
 * Foydalanish:
 *   for await (const chunk of streamPersona({ systemPrompt, history })) { ... }
 *
 */
export async function* streamPersona(opts: {
  systemPrompt: string;
  history: ChatTurn[];
  model?: string;
  maxTokens?: number;
  /** Klient uzilsa (barge-in, sahifadan chiqish) OpenAI generatsiyasi ham to'xtaydi. */
  signal?: AbortSignal;
  /** Xarajatni kimga yozish (ai_usage). */
  usage?: AiUsageMeta;
  /** Admin paneldagi kalit (bo'lmasa env). */
  apiKey?: string;
}): AsyncGenerator<string, void, unknown> {
  const openai = getClient(opts.apiKey);
  const model = opts.model ?? DEFAULT_MODEL;
  const startedAt = Date.now();
  const stream = await openai.chat.completions.create(
    {
      model,
      max_tokens: opts.maxTokens ?? PERSONA_MAX_TOKENS,
      temperature: PERSONA_TEMPERATURE,
      // Bir xil e'tirozni so'zma-so'z qaytarishni kamaytiradi.
      presence_penalty: 0.3,
      stream: true,
      // Oxirgi chunk'da token sarfi keladi — xarajatni kuzatish uchun.
      stream_options: { include_usage: true },
      messages: [
        { role: "system", content: opts.systemPrompt },
        ...opts.history.map((t) => ({ role: t.role, content: t.content })),
      ],
    },
    // Kritik yo'l: qayta-urinish latency qo'shadi — birinchi tokenni tez
    // olishimiz kerak. Xato bo'lsa klient darrov fallback'ga o'tadi.
    { maxRetries: 0, signal: opts.signal },
  );

  let firstTokenAt: number | null = null;
  let usage: Parameters<typeof logUsage>[4] = null;
  try {
    for await (const chunk of stream) {
      if (chunk.usage) usage = chunk.usage;
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) {
        if (firstTokenAt === null) firstTokenAt = Date.now();
        yield delta;
      }
    }
  } finally {
    logUsage("persona", model, startedAt, firstTokenAt, usage, opts.usage);
  }
}

/**
 * MOCK rejim: OPENAI_API_KEY bo'lmasa, persona demo javoblarini (content.ts
 * `mockLines`) so'zma-so'z oqim qilib qaytaradi — real LLM emas, faqat kalitsiz
 * loyihani ishlatib ko'rish uchun. Har chaqiruvda oldingi mijoz replikalari
 * soniga qarab keyingi qatorni tanlaydi.
 */
export async function* mockStreamPersona(opts: {
  personaKey: PersonaKey;
  assistantTurns: number;
}): AsyncGenerator<string, void, unknown> {
  const lines = PERSONALAR[opts.personaKey].mockLines;
  const idx = Math.min(opts.assistantTurns, lines.length - 1);
  const text = lines[idx];
  // So'zma-so'z "oqim" — real streaming his qilinishi uchun.
  for (const word of text.split(" ")) {
    yield word + " ";
  }
}

/**
 * Oddiy retry helper: fn'ni bir marta qayta uradi (jami 2 urinish).
 * Birinchi urinish xato bersa — xato loglanadi va qayta urinadi. Ikkinchi ham
 * xato bersa — xato tashlanadi. Tarmoq/oniy nosozliklar uchun (latency kritik
 * yo'lda EMAS — baholovchi kabi streaming bo'lmagan chaqiruvlar uchun).
 */
async function withRetry<T>(fn: () => Promise<T>, label: string): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    console.warn(
      `[llm] ${label} birinchi urinish xato, qayta urinilyapti:`,
      err instanceof Error ? err.message : err,
    );
    return await fn();
  }
}

/**
 * Streaming bo'lmagan bir martalik chaqiruv (masalan baholovchi — butun JSON kerak).
 * Tarmoq xatosida bir marta qayta uriladi (withRetry).
 */
export async function completeOnce(opts: {
  systemPrompt: string;
  userContent: string;
  model?: string;
  maxTokens?: number;
  /** JSON rejimi: model faqat yaroqli JSON obyekt qaytaradi (parse xatolari keskin kamayadi). */
  json?: boolean;
  temperature?: number;
  label?: string;
  usage?: AiUsageMeta;
  /** Admin paneldagi kalit (bo'lmasa env). */
  apiKey?: string;
}): Promise<string> {
  const openai = getClient(opts.apiKey);
  const model = opts.model ?? DEFAULT_MODEL;
  const startedAt = Date.now();
  const res = await withRetry(
    () =>
      openai.chat.completions.create(
      {
        model,
        max_tokens: opts.maxTokens ?? 1024,
        ...(opts.temperature !== undefined
          ? { temperature: opts.temperature }
          : {}),
        ...(opts.json ? { response_format: { type: "json_object" as const } } : {}),
        messages: [
          { role: "system", content: opts.systemPrompt },
          { role: "user", content: opts.userContent },
        ],
      },
      // Qayta urinishni withRetry boshqaradi; SDK'ning o'z 2 ta retry'i bilan
      // birga baholash bir necha daqiqa osilib qolardi. Baholovchi uzun JSON
      // yozadi — persona oqimidagi 15s timeout unga kam.
      { maxRetries: 0, timeout: COMPLETE_TIMEOUT_MS }),
    "completeOnce",
  );
  logUsage(opts.label ?? "complete", model, startedAt, null, res.usage, opts.usage);
  return res.choices[0]?.message?.content ?? "";
}
