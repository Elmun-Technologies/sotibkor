/**
 * Maxfiy bo'lmagan ish sozlamalari: qaysi LLM/STT/TTS/jonli STT, model, ovozlar
 * va narxlar. Admin panelda o'zgartiriladi (`app_settings`, kalit "runtime"),
 * kod o'zgarmaydi. Bu fayl brauzerda ham ishlatiladi — faqat turlar, standart
 * qiymatlar va tekshiruv.
 *
 * Standartlar eski env sozlamalaridan olinadi (LLM_PROVIDER, ANTHROPIC_MODEL,
 * OPENAI_MODEL, AISHA_TTS_VOICE...), shuning uchun panelda hech narsa
 * saqlanmagan bo'lsa ilova avvalgidek ishlaydi.
 */

import { PERSONA_KEYS, type PersonaKey } from "@/lib/content";

export const LLM_PROVIDERS = ["anthropic", "openai"] as const;
export const STT_PROVIDERS = ["aisha", "elevenlabs", "voicelab", "browser"] as const;
export const TTS_PROVIDERS = ["aisha", "elevenlabs", "voicelab", "browser"] as const;
export const REALTIME_PROVIDERS = ["aisha", "off"] as const;
export const VOICE_PROVIDERS = ["aisha", "elevenlabs", "voicelab"] as const;
export const AISHA_MOODS = ["Neutral", "Cheerful", "Happy", "Sad"] as const;

export type LlmProvider = (typeof LLM_PROVIDERS)[number];
export type SttProvider = (typeof STT_PROVIDERS)[number];
export type TtsProvider = (typeof TTS_PROVIDERS)[number];
export type RealtimeProvider = (typeof REALTIME_PROVIDERS)[number];
export type VoiceProvider = (typeof VOICE_PROVIDERS)[number];
export type AishaMood = (typeof AISHA_MOODS)[number];

/** Ovoz roli: umumiy ("default") yoki har persona alohida ovozda gapirishi mumkin. */
export type VoiceRole = "default" | PersonaKey;
export const VOICE_ROLES: VoiceRole[] = ["default", ...PERSONA_KEYS];

/** Panelda taklif qilinadigan modellar (boshqa nom ham yozish mumkin). */
export const MODEL_SUGGESTIONS: Record<LlmProvider, string[]> = {
  anthropic: ["claude-haiku-5-5", "claude-sonnet-5-6", "claude-opus-5-6"],
  openai: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4o"],
};
export const ELEVENLABS_TTS_MODELS = ["eleven_v4_turbo", "eleven_v4", "eleven_v3_conversational", "eleven_v3"];
export const ELEVENLABS_STT_MODELS = ["scribe_v2", "scribe_v3"];
export const VOICELAB_TTS_MODELS = ["", "lison-v2", "lison"];

export interface Prices {
  /** 1 $ necha so'm (admin hisobotlari). */
  usdUzs: number;
  aishaSttUsdPerMin: number;
  aishaTtsUsdPer1k: number;
  elevenlabsSttUsdPerMin: number;
  elevenlabsTtsUsdPer1k: number;
  voicelabSttUsdPerMin: number;
  voicelabTtsUsdPer1k: number;
}

export interface AppConfig {
  persona: { provider: LlmProvider; model: string };
  score: { provider: LlmProvider; model: string };
  stt: { provider: SttProvider };
  tts: { provider: TtsProvider; voices: Record<VoiceProvider, Partial<Record<VoiceRole, string>>> };
  realtime: { provider: RealtimeProvider };
  aisha: { mood: AishaMood; speed: number | null };
  elevenlabs: { ttsModel: string; sttModel: string };
  voicelab: { ttsModel: string };
  prices: Prices;
}

type Env = Record<string, string | undefined>;

function num(raw: string | undefined, fallback: number): number {
  const n = Number(raw);
  return raw && Number.isFinite(n) && n >= 0 ? n : fallback;
}

/**
 * Standart narxlar — rasmiy sahifalardan (2026-12):
 *  Aisha: STT 425 so'm/daqiqa, TTS 1 so'm/belgi (aisha.group/en/pricing).
 *  ElevenLabs: v4 Turbo TTS $0.04/1K belgi, Scribe $0.20/soat (elevenlabs.io/pricing/api).
 *  VoiceLab: Pro tarif $90 = 1.2M kredit, 1 kredit = 1 belgi → ~$0.075/1K;
 *  STT daqiqa narxi ochiq emas — taxmin, panelda tuzating.
 */
export function defaultConfig(env: Env = process.env): AppConfig {
  const usdUzs = num(env.USD_UZS_RATE, 12_800);
  const preferAnthropic = env.LLM_PROVIDER === "anthropic" || (!env.OPENAI_API_KEY && !!env.ANTHROPIC_API_KEY);
  const openaiModel = env.OPENAI_MODEL || "gpt-4o-mini";
  const aishaVoice = env.AISHA_TTS_VOICE || "Gulnoza";
  const mood = (AISHA_MOODS as readonly string[]).includes(env.AISHA_TTS_MOOD ?? "")
    ? (env.AISHA_TTS_MOOD as AishaMood)
    : "Neutral";
  const speed = Number(env.AISHA_TTS_SPEED);
  return {
    persona: preferAnthropic
      ? { provider: "anthropic", model: env.ANTHROPIC_MODEL || "claude-haiku-5-5" }
      : { provider: "openai", model: openaiModel },
    score: { provider: "openai", model: env.OPENAI_SCORE_MODEL || openaiModel },
    stt: { provider: "aisha" },
    tts: { provider: "aisha", voices: { aisha: { default: aishaVoice }, elevenlabs: {}, voicelab: {} } },
    realtime: { provider: "aisha" },
    aisha: { mood, speed: speed >= 0.5 && speed <= 2 ? speed : null },
    elevenlabs: { ttsModel: "eleven_v4_turbo", sttModel: "scribe_v2" },
    voicelab: { ttsModel: "" },
    prices: {
      usdUzs,
      aishaSttUsdPerMin: num(env.AISHA_STT_USD_PER_MIN, round6(425 / usdUzs)),
      aishaTtsUsdPer1k: num(env.AISHA_TTS_USD_PER_1K_CHARS, round6(1000 / usdUzs)),
      elevenlabsSttUsdPerMin: round6(0.2 / 60),
      elevenlabsTtsUsdPer1k: 0.04,
      voicelabSttUsdPerMin: 0.03,
      voicelabTtsUsdPer1k: 0.075,
    },
  };
}

function round6(n: number): number {
  return Math.round(n * 1e6) / 1e6;
}

const MODEL_RE = /^[a-z0-9][a-z0-9._-]{1,59}$/;
const VOICE_RE = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,79}$/;

export type ConfigError =
  | "bad_shape"
  | "bad_provider"
  | "bad_model"
  | "bad_voice"
  | "bad_speed"
  | "bad_price";

function pick<T extends string>(list: readonly T[], v: unknown): T | null {
  return typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : null;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * Paneldan kelgan (yoki bazada turgan) qiymatni tekshirib `base` ustiga qo'yadi.
 * strict=true — birinchi noto'g'ri maydonda xato (saqlashda); strict=false —
 * noto'g'ri maydon jimgina standartda qoladi (o'qishda, eski yozuvlar buzmasin).
 */
export function mergeConfig(
  input: unknown,
  base: AppConfig,
  strict = true,
): { ok: true; value: AppConfig } | { ok: false; error: ConfigError; field: string } {
  if (!isObj(input)) return strict ? { ok: false, error: "bad_shape", field: "" } : { ok: true, value: base };
  const out: AppConfig = structuredClone(base);
  const state: { failure: { error: ConfigError; field: string } | null } = { failure: null };
  const fail = (error: ConfigError, field: string) => {
    if (!state.failure) state.failure = { error, field };
  };

  const llm = (key: "persona" | "score") => {
    const v = input[key];
    if (v === undefined) return;
    if (!isObj(v)) return fail("bad_shape", key);
    if (v.provider !== undefined) {
      const p = pick(LLM_PROVIDERS, v.provider);
      if (p) out[key].provider = p;
      else fail("bad_provider", `${key}.provider`);
    }
    if (v.model !== undefined) {
      if (typeof v.model === "string" && MODEL_RE.test(v.model)) out[key].model = v.model;
      else fail("bad_model", `${key}.model`);
    }
  };
  llm("persona");
  llm("score");

  const simple = <K extends "stt" | "realtime">(key: K, list: readonly string[]) => {
    const v = input[key];
    if (v === undefined) return;
    if (!isObj(v)) return fail("bad_shape", key);
    if (v.provider !== undefined) {
      const p = pick(list, v.provider);
      if (p) (out[key] as { provider: string }).provider = p;
      else fail("bad_provider", `${key}.provider`);
    }
  };
  simple("stt", STT_PROVIDERS);
  simple("realtime", REALTIME_PROVIDERS);

  const tts = input.tts;
  if (tts !== undefined) {
    if (!isObj(tts)) fail("bad_shape", "tts");
    else {
      if (tts.provider !== undefined) {
        const p = pick(TTS_PROVIDERS, tts.provider);
        if (p) out.tts.provider = p;
        else fail("bad_provider", "tts.provider");
      }
      if (tts.voices !== undefined) {
        if (!isObj(tts.voices)) fail("bad_shape", "tts.voices");
        else {
          for (const vp of VOICE_PROVIDERS) {
            const roles = tts.voices[vp];
            if (roles === undefined) continue;
            if (!isObj(roles)) {
              fail("bad_shape", `tts.voices.${vp}`);
              continue;
            }
            const next: Partial<Record<VoiceRole, string>> = {};
            for (const role of VOICE_ROLES) {
              const id = roles[role];
              if (id === undefined || id === null || id === "") continue;
              if (typeof id === "string" && VOICE_RE.test(id)) next[role] = id;
              else fail("bad_voice", `tts.voices.${vp}.${role}`);
            }
            out.tts.voices[vp] = next;
          }
        }
      }
    }
  }

  const aisha = input.aisha;
  if (aisha !== undefined) {
    if (!isObj(aisha)) fail("bad_shape", "aisha");
    else {
      if (aisha.mood !== undefined) {
        const m = pick(AISHA_MOODS, aisha.mood);
        if (m) out.aisha.mood = m;
        else fail("bad_provider", "aisha.mood");
      }
      if (aisha.speed !== undefined) {
        if (aisha.speed === null || aisha.speed === "") out.aisha.speed = null;
        else if (typeof aisha.speed === "number" && aisha.speed >= 0.5 && aisha.speed <= 2) out.aisha.speed = aisha.speed;
        else fail("bad_speed", "aisha.speed");
      }
    }
  }

  const models = <K extends "elevenlabs" | "voicelab">(key: K, fields: string[], allowEmpty: boolean) => {
    const v = input[key];
    if (v === undefined) return;
    if (!isObj(v)) return fail("bad_shape", key);
    for (const f of fields) {
      const m = v[f];
      if (m === undefined) continue;
      if (typeof m === "string" && ((allowEmpty && m === "") || MODEL_RE.test(m))) {
        (out[key] as Record<string, string>)[f] = m;
      } else fail("bad_model", `${key}.${f}`);
    }
  };
  models("elevenlabs", ["ttsModel", "sttModel"], false);
  models("voicelab", ["ttsModel"], true);

  const prices = input.prices;
  if (prices !== undefined) {
    if (!isObj(prices)) fail("bad_shape", "prices");
    else {
      for (const k of Object.keys(out.prices) as (keyof Prices)[]) {
        const p = prices[k];
        if (p === undefined) continue;
        if (typeof p === "number" && Number.isFinite(p) && p >= 0 && p <= (k === "usdUzs" ? 1_000_000 : 1000)) {
          out.prices[k] = p;
        } else fail("bad_price", `prices.${k}`);
      }
      if (out.prices.usdUzs <= 0) fail("bad_price", "prices.usdUzs");
    }
  }

  if (state.failure && strict) return { ok: false, ...state.failure };
  return { ok: true, value: out };
}

/** Rol uchun ovoz: persona ovozi → umumiy ovoz → provayder standarti (Aisha: Gulnoza). */
export function voiceFor(cfg: AppConfig, provider: VoiceProvider, role: VoiceRole | null | undefined): string | null {
  const voices = cfg.tts.voices[provider] ?? {};
  const v = (role && voices[role]) || voices.default;
  if (v) return v;
  return provider === "aisha" ? "Gulnoza" : null;
}

/** Ikki sozlama orasidagi farq — audit uchun qisqa ro'yxat (qiymatlar sir emas). */
export function configDiff(prev: AppConfig, next: AppConfig): string[] {
  const out: string[] = [];
  const walk = (a: unknown, b: unknown, path: string) => {
    if (isObj(a) || isObj(b)) {
      const keys = new Set([...Object.keys(isObj(a) ? a : {}), ...Object.keys(isObj(b) ? b : {})]);
      for (const k of keys) walk(isObj(a) ? a[k] : undefined, isObj(b) ? b[k] : undefined, path ? `${path}.${k}` : k);
      return;
    }
    if (a !== b) out.push(`${path}: ${a ?? "—"} → ${b ?? "—"}`);
  };
  walk(prev, next, "");
  return out.slice(0, 30);
}
