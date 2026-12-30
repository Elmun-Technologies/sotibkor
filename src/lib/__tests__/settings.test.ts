import { afterEach, describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, lastFour, masterSecret, realtimeSecretFrom } from "@/lib/settings/crypto";
import { isSecretKey, validateSecretValue, SECRET_KEYS, SECRET_DEFS } from "@/lib/settings/catalog";
import { classifyStatus, probeRequest, runProbe } from "@/lib/settings/probes";
import { aishaBaseUrl, aishaCreds, personaProviderFor, realtimeSecret } from "@/lib/settings/runtime";
import {
  createKeySource,
  decryptSecret as proxyDecrypt,
  resolveSecret as proxyResolveSecret,
} from "../../../realtime/stt-proxy.mjs";

const MASTER = "m".repeat(40);
const SAVED = { ...process.env };

afterEach(() => {
  process.env = { ...SAVED };
});

describe("settings crypto", () => {
  it("shifrlaydi va faqat o'sha nom + sir bilan ochadi", () => {
    const enc = encryptSecret("aisha_api_key", "sk-test-1234567890", MASTER);
    expect(enc.startsWith("v1.")).toBe(true);
    expect(enc).not.toContain("sk-test");
    expect(decryptSecret("aisha_api_key", enc, MASTER)).toBe("sk-test-1234567890");
    // boshqa qatorga ko'chirilgan shifr ochilmaydi (AAD = nom)
    expect(decryptSecret("openai_api_key", enc, MASTER)).toBeNull();
    // boshqa asosiy sir
    expect(decryptSecret("aisha_api_key", enc, "x".repeat(40))).toBeNull();
  });

  it("buzilgan shifr va noto'g'ri formatni rad etadi", () => {
    const enc = encryptSecret("aisha_api_key", "secret-value-123", MASTER);
    const [v, iv, ct, tag] = enc.split(".");
    const flipped = ct[0] === "A" ? `B${ct.slice(1)}` : `A${ct.slice(1)}`;
    expect(decryptSecret("aisha_api_key", [v, iv, flipped, tag].join("."), MASTER)).toBeNull();
    expect(decryptSecret("aisha_api_key", "v2.a.b.c", MASTER)).toBeNull();
    expect(decryptSecret("aisha_api_key", "garbage", MASTER)).toBeNull();
  });

  it("har safar yangi iv ishlatadi", () => {
    expect(encryptSecret("k", "same-value-1", MASTER)).not.toBe(encryptSecret("k", "same-value-1", MASTER));
  });

  it("asosiy sir kamida 32 belgi", () => {
    expect(masterSecret("short")).toBeNull();
    expect(masterSecret(undefined)).toBeNull();
    expect(masterSecret(` ${MASTER} `)).toBe(MASTER);
  });

  it("faqat oxirgi 4 belgi, qisqa qiymatda hech narsa", () => {
    expect(lastFour("sk-abcdefgh1234")).toBe("1234");
    expect(lastFour("short")).toBe("");
  });
});

describe("jonli STT proksisi bilan bir xil format", () => {
  it("Next shifrlagan kalitni proksi ochadi", () => {
    const enc = encryptSecret("aisha_api_key", "aisha-live-key-987", MASTER);
    expect(proxyDecrypt("aisha_api_key", enc, MASTER)).toBe("aisha-live-key-987");
    expect(proxyDecrypt("voicelab_api_key", enc, MASTER)).toBeNull();
  });

  it("imzo siri ikki tomonda bir xil olinadi", () => {
    delete process.env.REALTIME_STT_SECRET;
    process.env.SETTINGS_ENCRYPTION_KEY = MASTER;
    expect(realtimeSecret()).toBe(realtimeSecretFrom(MASTER));
    expect(proxyResolveSecret("", MASTER)).toBe(realtimeSecretFrom(MASTER));
    const explicit = "e".repeat(40);
    process.env.REALTIME_STT_SECRET = explicit;
    expect(realtimeSecret()).toBe(explicit);
    expect(proxyResolveSecret(explicit, MASTER)).toBe(explicit);
    expect(proxyResolveSecret("", "")).toBe("");
  });

  it("kalitni bazadan o'qiydi, bo'lmasa env, natijani keshlaydi", async () => {
    const enc = encryptSecret("aisha_api_key", "from-db-key-1234", MASTER);
    let calls = 0;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      calls += 1;
      expect(url).toBe("https://x.supabase.co/rest/v1/app_secrets?name=eq.aisha_api_key&select=ciphertext");
      expect((init.headers as Record<string, string>).apikey).toBe("svc");
      return new Response(JSON.stringify([{ ciphertext: enc }]), { status: 200 });
    }) as unknown as typeof fetch;
    const get = createKeySource({ supabaseUrl: "https://x.supabase.co/", serviceKey: "svc", master: MASTER, envKey: "env-key", fetchImpl });
    expect(await get()).toBe("from-db-key-1234");
    expect(await get()).toBe("from-db-key-1234");
    expect(calls).toBe(1);

    const empty = (async () => new Response("[]", { status: 200 })) as unknown as typeof fetch;
    const fallback = createKeySource({ supabaseUrl: "https://x.supabase.co", serviceKey: "svc", master: MASTER, envKey: "env-key", fetchImpl: empty });
    expect(await fallback()).toBe("env-key");
  });
});

describe("kalitlar katalogi", () => {
  it("har kalitda env zaxirasi va rasmiy sahifa bor", () => {
    for (const k of SECRET_KEYS) {
      expect(SECRET_DEFS[k].env).toMatch(/^[A-Z_]+$/);
      expect(SECRET_DEFS[k].consoleUrl.startsWith("https://")).toBe(true);
    }
    expect(isSecretKey("aisha_api_key")).toBe(true);
    expect(isSecretKey("toString")).toBe(false);
    expect(isSecretKey(42)).toBe(false);
  });

  it("qiymatni tozalaydi va tekshiradi", () => {
    expect(validateSecretValue("  sk-abc12345  ")).toEqual({ ok: true, value: "sk-abc12345" });
    expect(validateSecretValue("")).toEqual({ ok: false, error: "secret_empty" });
    expect(validateSecretValue(null)).toEqual({ ok: false, error: "secret_empty" });
    expect(validateSecretValue("abc")).toEqual({ ok: false, error: "secret_too_short" });
    expect(validateSecretValue("sk-abc 12345")).toEqual({ ok: false, error: "secret_bad_chars" });
    expect(validateSecretValue("x".repeat(600))).toEqual({ ok: false, error: "secret_too_long" });
  });
});

describe("Sinash (probe)", () => {
  it("har provayderga to'g'ri sarlavha bilan so'rov tuzadi", () => {
    expect(probeRequest("openai_api_key", "k1").init.headers).toEqual({ Authorization: "Bearer k1" });
    expect(probeRequest("anthropic_api_key", "k2").init.headers).toMatchObject({ "x-api-key": "k2" });
    expect(probeRequest("elevenlabs_api_key", "k3").init.headers).toEqual({ "xi-api-key": "k3" });
    expect(probeRequest("voicelab_api_key", "k4").url).toBe("https://api.voicelab.uz/v1/voices?language=uz");
    const aisha = probeRequest("aisha_api_key", "k5", { aishaBaseUrl: "https://back.aisha.group/" });
    expect(aisha.url).toBe("https://back.aisha.group/api/v1/tts/post/");
    expect(aisha.init.headers).toEqual({ "X-Api-Key": "k5" });
  });

  it("holat kodini qisqa xatoga aylantiradi", () => {
    expect(classifyStatus(200)).toBeUndefined();
    expect(classifyStatus(401)).toBe("unauthorized");
    expect(classifyStatus(403)).toBe("forbidden");
    expect(classifyStatus(429)).toBe("rate_limited");
    expect(classifyStatus(500)).toBe("http_500");
  });

  it("kalit bo'lmasa so'rov yubormaydi; javob matnini qaytarmaydi", async () => {
    expect(await runProbe("openai_api_key", undefined)).toMatchObject({ ok: false, error: "missing_key" });
    const ok = (async () => new Response("{\"data\":[]}", { status: 200 })) as unknown as typeof fetch;
    const r = await runProbe("openai_api_key", "k", { fetchImpl: ok });
    expect(r.ok).toBe(true);
    expect(r.status).toBe(200);
    const bad = (async () => new Response("invalid key sk-leak", { status: 401 })) as unknown as typeof fetch;
    const r2 = await runProbe("openai_api_key", "k", { fetchImpl: bad });
    expect(r2).toMatchObject({ ok: false, status: 401, error: "unauthorized" });
    expect(JSON.stringify(r2)).not.toContain("sk-leak");
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await runProbe("openai_api_key", "k", { fetchImpl: down })).toMatchObject({ ok: false, error: "network" });
  });
});

describe("runtime", () => {
  it("persona provayderi: tanlov va kalitlarga qarab", () => {
    expect(personaProviderFor({}, undefined)).toBe("mock");
    expect(personaProviderFor({ openai_api_key: "o" }, undefined)).toBe("openai");
    expect(personaProviderFor({ anthropic_api_key: "a" }, undefined)).toBe("anthropic");
    expect(personaProviderFor({ anthropic_api_key: "a", openai_api_key: "o" }, "anthropic")).toBe("anthropic");
    expect(personaProviderFor({ anthropic_api_key: "a", openai_api_key: "o" }, undefined)).toBe("openai");
    expect(personaProviderFor({ anthropic_api_key: "a" }, "openai")).toBe("mock");
  });

  it("Aisha manzili: standart rasmiy, faqat https", () => {
    expect(aishaBaseUrl(undefined)).toBe("https://back.aisha.group");
    expect(aishaBaseUrl("https://voice.example/")).toBe("https://voice.example");
    expect(aishaBaseUrl("ftp://x")).toBeNull();
    expect(aishaCreds({})).toBeNull();
    delete process.env.AISHA_BASE_URL;
    expect(aishaCreds({ aisha_api_key: "a" })).toEqual({ apiKey: "a", baseUrl: "https://back.aisha.group" });
  });
});
