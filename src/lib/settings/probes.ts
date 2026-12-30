/**
 * "Sinash" tugmasi: har provayderga eng kichik haqiqiy so'rov — kalit ishlayaptimi
 * va qancha tez javob berdi. Iloji bo'lsa pulsiz o'qish so'rovi (modellar/ovozlar
 * ro'yxati); Aisha'da bunday yo'q — 6 belgilik TTS ("Salom.", ~6 so'm).
 *
 * Natijada kalit qiymati ham, provayderning xom javob matni ham qaytarilmaydi —
 * faqat holat kodi va qisqa xato kodi (info-leak bo'lmasin).
 */

import { isTimeoutError, fetchWithTimeout } from "@/lib/fetchDeadline";
import type { SecretKey } from "./catalog";
import { AISHA_DEFAULT_BASE_URL } from "@/lib/aisha";

export interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  status: number | null;
  /** missing_key | unauthorized | forbidden | rate_limited | bad_response | network | timeout | http_<n> */
  error?: string;
}

const PROBE_TIMEOUT_MS = 10_000;

interface ProbeRequest {
  url: string;
  init: RequestInit;
}

/** Har kalit uchun so'rov (sof funksiya — testlanadi). */
export function probeRequest(key: SecretKey, value: string, opts: { aishaBaseUrl?: string } = {}): ProbeRequest {
  switch (key) {
    case "openai_api_key":
      return { url: "https://api.openai.com/v1/models", init: { headers: { Authorization: `Bearer ${value}` } } };
    case "anthropic_api_key":
      return {
        url: "https://api.anthropic.com/v1/models?limit=1",
        init: { headers: { "x-api-key": value, "anthropic-version": "2023-06-01" } },
      };
    case "elevenlabs_api_key":
      return { url: "https://api.elevenlabs.io/v1/user", init: { headers: { "xi-api-key": value } } };
    case "voicelab_api_key":
      return {
        url: "https://api.voicelab.uz/v1/voices?language=uz",
        init: { headers: { Authorization: `Bearer ${value}` } },
      };
    case "aisha_api_key": {
      const form = new FormData();
      form.append("transcript", "Salom.");
      form.append("language", "uz");
      form.append("model", "Gulnoza");
      const base = (opts.aishaBaseUrl || AISHA_DEFAULT_BASE_URL).replace(/\/$/, "");
      return {
        url: `${base}/api/v1/tts/post/`,
        init: { method: "POST", headers: { "X-Api-Key": value }, body: form },
      };
    }
  }
}

export function classifyStatus(status: number): string | undefined {
  if (status >= 200 && status < 300) return undefined;
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 429) return "rate_limited";
  return `http_${status}`;
}

export async function runProbe(
  key: SecretKey,
  value: string | undefined,
  opts: { aishaBaseUrl?: string; fetchImpl?: typeof fetch } = {},
): Promise<ProbeResult> {
  if (!value) return { ok: false, latencyMs: 0, status: null, error: "missing_key" };
  const req = probeRequest(key, value, opts);
  const started = Date.now();
  try {
    const res = await fetchWithTimeout(req.url, { ...req.init, cache: "no-store" }, PROBE_TIMEOUT_MS, opts.fetchImpl);
    const latencyMs = Date.now() - started;
    // Javob tanasini o'qib tashlaymiz (ulanish bo'shasin), lekin qaytarmaymiz.
    await res.arrayBuffer().catch(() => null);
    const error = classifyStatus(res.status);
    return { ok: !error, latencyMs, status: res.status, ...(error ? { error } : {}) };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      status: null,
      error: isTimeoutError(err) ? "timeout" : "network",
    };
  }
}
