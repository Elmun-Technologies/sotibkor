import { describe, expect, it } from "vitest";
import { configDiff, defaultConfig, mergeConfig, voiceFor, VOICE_ROLES } from "@/lib/settings/config";
import { llmChoice } from "@/lib/settings/runtime";
import { elevenSpeechToText, elevenTtsRequest, elevenTextToSpeech, ProviderHttpError } from "@/lib/voice/elevenlabs";
import { parseVoicelabVoices, voicelabSpeechToText, voicelabTtsRequest } from "@/lib/voice/voicelab";
import { sttCostMicros, sttReady, ttsCostMicros, ttsReady } from "@/lib/voice";
import { buildTtsForm } from "@/lib/aisha";

const fakeFetch = (handler: (url: string, init?: RequestInit) => Response | Promise<Response>) =>
  (async (url: string, init?: RequestInit) => handler(String(url), init)) as unknown as typeof fetch;

describe("ish sozlamalari (config)", () => {
  it("standart qiymatlar eski env'dan olinadi", () => {
    const a = defaultConfig({ LLM_PROVIDER: "anthropic", ANTHROPIC_MODEL: "claude-sonnet-5-6", AISHA_TTS_VOICE: "123" });
    expect(a.persona).toEqual({ provider: "anthropic", model: "claude-sonnet-5-6" });
    expect(a.tts.voices.aisha.default).toBe("123");
    expect(a.stt.provider).toBe("aisha");
    const b = defaultConfig({ OPENAI_API_KEY: "x" });
    expect(b.persona).toEqual({ provider: "openai", model: "gpt-4o-mini" });
    expect(b.score.provider).toBe("openai");
    // Aisha rasmiy narxi: 425 so'm/daqiqa, 1 so'm/belgi
    expect(b.prices.aishaSttUsdPerMin).toBeCloseTo(425 / 12800, 5);
    expect(b.prices.aishaTtsUsdPer1k).toBeCloseTo(1000 / 12800, 5);
  });

  it("paneldan kelgan to'g'ri qiymatni qabul qiladi", () => {
    const base = defaultConfig({});
    const r = mergeConfig(
      {
        persona: { provider: "anthropic", model: "claude-haiku-5-5" },
        stt: { provider: "elevenlabs" },
        tts: { provider: "voicelab", voices: { voicelab: { default: "voice_01ABC", qimmatchi: "voice_02XYZ" } } },
        realtime: { provider: "off" },
        aisha: { mood: "Cheerful", speed: 1.2 },
        prices: { usdUzs: 12900 },
      },
      base,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.stt.provider).toBe("elevenlabs");
    expect(r.value.tts.voices.voicelab).toEqual({ default: "voice_01ABC", qimmatchi: "voice_02XYZ" });
    expect(r.value.realtime.provider).toBe("off");
    expect(r.value.aisha).toEqual({ mood: "Cheerful", speed: 1.2 });
    expect(r.value.prices.usdUzs).toBe(12900);
    // base o'zgarmaydi
    expect(base.stt.provider).toBe("aisha");
  });

  it("noto'g'ri qiymatni rad etadi (saqlashda) va e'tiborsiz qoldiradi (o'qishda)", () => {
    const base = defaultConfig({});
    expect(mergeConfig({ stt: { provider: "google" } }, base)).toMatchObject({ ok: false, error: "bad_provider", field: "stt.provider" });
    expect(mergeConfig({ persona: { model: "GPT 4!" } }, base)).toMatchObject({ ok: false, error: "bad_model" });
    expect(mergeConfig({ tts: { voices: { elevenlabs: { default: "<script>" } } } }, base)).toMatchObject({ ok: false, error: "bad_voice" });
    expect(mergeConfig({ aisha: { speed: 5 } }, base)).toMatchObject({ ok: false, error: "bad_speed" });
    expect(mergeConfig({ prices: { aishaTtsUsdPer1k: -1 } }, base)).toMatchObject({ ok: false, error: "bad_price" });
    expect(mergeConfig("x", base)).toMatchObject({ ok: false, error: "bad_shape" });
    const lenient = mergeConfig({ stt: { provider: "google" }, tts: { provider: "elevenlabs" } }, base, false);
    expect(lenient.ok && lenient.value.stt.provider).toBe("aisha");
    expect(lenient.ok && lenient.value.tts.provider).toBe("elevenlabs");
  });

  it("persona ovozi → umumiy ovoz → standart", () => {
    const cfg = defaultConfig({});
    cfg.tts.voices.elevenlabs = { default: "base", shubhali: "special" };
    expect(voiceFor(cfg, "elevenlabs", "shubhali")).toBe("special");
    expect(voiceFor(cfg, "elevenlabs", "qimmatchi")).toBe("base");
    expect(voiceFor(cfg, "voicelab", "qimmatchi")).toBeNull();
    expect(voiceFor(cfg, "aisha", null)).toBe("Gulnoza");
    expect(VOICE_ROLES[0]).toBe("default");
  });

  it("farqni qisqa yozadi", () => {
    const a = defaultConfig({});
    const b = structuredClone(a);
    b.stt.provider = "voicelab";
    expect(configDiff(a, b)).toEqual(["stt.provider: aisha → voicelab"]);
  });
});

describe("LLM tanlovi", () => {
  it("tanlangan kalit bo'lmasa ikkinchisiga, ikkalasi yo'q bo'lsa mock", () => {
    const cfg = defaultConfig({});
    cfg.persona = { provider: "anthropic", model: "claude-sonnet-5-6" };
    expect(llmChoice(cfg, "persona", { anthropic_api_key: "a" })).toEqual({ provider: "anthropic", model: "claude-sonnet-5-6", apiKey: "a" });
    expect(llmChoice(cfg, "persona", { openai_api_key: "o" })).toEqual({ provider: "openai", model: "gpt-4o-mini", apiKey: "o" });
    expect(llmChoice(cfg, "persona", {})).toBeNull();
  });
});

describe("ElevenLabs", () => {
  it("TTS so'rovi rasmiy shaklda", () => {
    const r = elevenTtsRequest("Salom", { apiKey: "k", voiceId: "abc/1", model: "eleven_v4_turbo" });
    expect(r.url).toBe("https://api.elevenlabs.io/v1/text-to-speech/abc%2F1?output_format=mp3_44100_128");
    expect(r.init.headers).toMatchObject({ "xi-api-key": "k" });
    expect(JSON.parse(String(r.init.body))).toEqual({ text: "Salom", model_id: "eleven_v4_turbo", language_code: "uz" });
  });

  it("audio qaytaradi, xatoda matnni chiqarmaydi", async () => {
    const ok = fakeFetch(() => new Response(new Uint8Array([1, 2, 3]), { status: 200, headers: { "Content-Type": "audio/mpeg" } }));
    const r = await elevenTextToSpeech("Salom", { apiKey: "k", voiceId: "v", model: "m", fetchImpl: ok });
    expect(r.mimeType).toBe("audio/mpeg");
    expect(r.audio.byteLength).toBe(3);
    const bad = fakeFetch(() => new Response("quota exceeded for key sk-xx", { status: 401 }));
    await expect(elevenTextToSpeech("Salom", { apiKey: "k", voiceId: "v", model: "m", fetchImpl: bad })).rejects.toBeInstanceOf(ProviderHttpError);
  });

  it("STT matnni oladi", async () => {
    let body: FormData | null = null;
    const f = fakeFetch((url, init) => {
      expect(url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
      body = init?.body as FormData;
      return Response.json({ text: "assalomu alaykum" });
    });
    const r = await elevenSpeechToText(new ArrayBuffer(10), "audio/wav", { apiKey: "k", model: "scribe_v2", fetchImpl: f });
    expect(r.text).toBe("assalomu alaykum");
    expect((body as unknown as FormData).get("model_id")).toBe("scribe_v2");
    expect((body as unknown as FormData).get("language_code")).toBe("uz");
  });
});

describe("VoiceLab", () => {
  it("TTS so'rovi rasmiy shaklda (Bearer, voice_id, ixtiyoriy model)", () => {
    const r = voicelabTtsRequest("Salom", { apiKey: "vlk_x", voiceId: "voice_1" });
    expect(r.url).toBe("https://api.voicelab.uz/v1/tts");
    expect(r.init.headers).toMatchObject({ Authorization: "Bearer vlk_x" });
    expect(JSON.parse(String(r.init.body))).toEqual({ text: "Salom", language: "uz", voice_id: "voice_1" });
    const m = voicelabTtsRequest("Salom", { apiKey: "k", voiceId: "v", model: "lison-v2", speed: 1.1 });
    expect(JSON.parse(String(m.init.body))).toMatchObject({ model_id: "lison-v2", speed: 1.1 });
  });

  it("STT: ish yaratadi va natijani kutadi", async () => {
    let polls = 0;
    const f = fakeFetch((url, init) => {
      if (url === "https://api.voicelab.uz/v1/stt") {
        expect((init?.headers as Record<string, string>)["Idempotency-Key"]).toMatch(/^[0-9a-f-]{36}$/);
        return Response.json({ id: "stt_01J", status: "queued" }, { status: 202 });
      }
      expect(url).toBe("https://api.voicelab.uz/v1/stt/transcriptions/stt_01J");
      polls += 1;
      return Response.json(polls < 2 ? { status: "processing" } : { status: "completed", transcript: "narxi qancha" });
    });
    const r = await voicelabSpeechToText(new ArrayBuffer(8), "audio/wav", { apiKey: "k", fetchImpl: f, pollMs: 1 });
    expect(r.text).toBe("narxi qancha");
    expect(polls).toBe(2);
  });

  it("STT: xato yoki vaqt tugasa ProviderHttpError", async () => {
    const failed = fakeFetch((url) =>
      url.endsWith("/v1/stt") ? Response.json({ id: "s1" }, { status: 202 }) : Response.json({ status: "failed" }),
    );
    await expect(voicelabSpeechToText(new ArrayBuffer(8), "audio/wav", { apiKey: "k", fetchImpl: failed, pollMs: 1 })).rejects.toBeInstanceOf(ProviderHttpError);
    const slow = fakeFetch((url) =>
      url.endsWith("/v1/stt") ? Response.json({ id: "s1" }, { status: 202 }) : Response.json({ status: "processing" }),
    );
    await expect(
      voicelabSpeechToText(new ArrayBuffer(8), "audio/wav", { apiKey: "k", fetchImpl: slow, pollMs: 5, totalMs: 30 }),
    ).rejects.toBeInstanceOf(ProviderHttpError);
  });

  it("ovozlar ro'yxatini turli shakllardan o'qiydi", () => {
    expect(parseVoicelabVoices({ data: [{ voice_id: "v1", name: "Dilnoza" }] })).toEqual([{ id: "v1", name: "Dilnoza" }]);
    expect(parseVoicelabVoices([{ id: "v2" }])).toEqual([{ id: "v2", name: "v2" }]);
    expect(parseVoicelabVoices({ voices: [{ nope: 1 }] })).toEqual([]);
    expect(parseVoicelabVoices(null)).toEqual([]);
  });
});

describe("provayder tanlovi va narx", () => {
  it("kalit va ovoz bo'lsagina tayyor", () => {
    const cfg = defaultConfig({});
    expect(ttsReady("browser", cfg, {})).toBe(false);
    expect(ttsReady("elevenlabs", cfg, { elevenlabs_api_key: "k" })).toBe(false); // ovoz yo'q
    cfg.tts.voices.elevenlabs = { default: "v" };
    expect(ttsReady("elevenlabs", cfg, { elevenlabs_api_key: "k" })).toBe(true);
    expect(ttsReady("aisha", cfg, { aisha_api_key: "a" })).toBe(true);
    expect(sttReady("voicelab", {})).toBe(false);
    expect(sttReady("voicelab", { voicelab_api_key: "v" })).toBe(true);
  });

  it("narx paneldagi provayder narxi bo'yicha", () => {
    const cfg = defaultConfig({});
    cfg.prices.elevenlabsTtsUsdPer1k = 0.04;
    expect(ttsCostMicros(cfg, "elevenlabs", 1000)).toBe(40_000);
    cfg.prices.voicelabSttUsdPerMin = 0.03;
    expect(sttCostMicros(cfg, "voicelab", 120)).toBe(60_000);
  });

  it("Aisha kayfiyati va tezligi paneldan", () => {
    const f = buildTtsForm("Salom", "Gulnoza", { mood: "Happy", speed: 1.3 });
    expect(f.get("mood")).toBe("Happy");
    expect(f.get("speed")).toBe("1.3");
  });
});
