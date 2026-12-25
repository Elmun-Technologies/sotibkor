/**
 * Analitika hodisalari lug'ati va tozalash qoidalari (server ham, brauzer ham ishlatadi).
 *
 * Qoidalar:
 *  - Faqat shu ro'yxatdagi hodisa nomlari qabul qilinadi.
 *  - Har hodisa faqat o'z ruxsat etilgan maydonlarini saqlaydi; matn 80 belgi bilan
 *    cheklanadi, email va telefon raqamlari kesiladi (shaxsiy ma'lumot yig'ilmaydi).
 *  - Manba (UTM / referrer) bir xil ko'rinishga keltiriladi: source + medium.
 */

import { stripContacts } from "@/lib/privacy";

export const EVENTS = {
  page_view: [],
  cta_clicked: ["cta", "place"],
  signup_started: ["method"],
  signup_completed: ["role"],
  onboarding_completed: ["spheres"],
  training_started: ["niche", "soha", "persona", "level", "lesson", "scenario"],
  training_completed: ["niche", "soha", "persona", "score", "closed", "durationSec"],
  lesson_opened: ["lesson", "unit", "niche"],
  quiz_passed: ["lesson", "correct"],
  lesson_passed: ["lesson", "unit", "score"],
  scenario_created: ["niche", "category"],
  niche_selected: ["niche", "category"],
  portfolio_published: [],
  pricing_viewed: [],
  plan_selected: ["plan"],
  feature_used: ["feature"],
} as const satisfies Record<string, readonly string[]>;

export type EventName = keyof typeof EVENTS;

export function isEventName(value: unknown): value is EventName {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(EVENTS, value);
}

const MAX_TEXT = 80;

function cleanText(value: string): string {
  return stripContacts(value).replace(/\s+/g, " ").trim().slice(0, MAX_TEXT);
}

/** Hodisa maydonlarini ruxsat ro'yxati bo'yicha tozalaydi. Noma'lum kalitlar tashlanadi. */
export function sanitizeProps(name: EventName, raw: unknown): Record<string, string | number | boolean | string[]> {
  const out: Record<string, string | number | boolean | string[]> = {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
  const allowed = EVENTS[name] as readonly string[];
  for (const key of allowed) {
    const v = (raw as Record<string, unknown>)[key];
    if (typeof v === "string") {
      const s = cleanText(v);
      if (s) out[key] = s;
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[key] = Math.round(v * 100) / 100;
    } else if (typeof v === "boolean") {
      out[key] = v;
    } else if (Array.isArray(v)) {
      const arr = v.filter((x): x is string => typeof x === "string").slice(0, 10).map(cleanText).filter(Boolean);
      if (arr.length) out[key] = arr;
    }
  }
  return out;
}

/** Yo'lni tozalaydi: query/hash olib tashlanadi, uzunlik cheklanadi. */
export function cleanPath(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const path = value.split(/[?#]/)[0].replace(/\/{2,}/g, "/").slice(0, 120);
  return path || "/";
}

export interface Touch {
  source: string;
  medium: string;
  campaign?: string;
  content?: string;
  term?: string;
  referrer?: string;
  landing?: string;
  click?: string;
}

export interface RawTouch {
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
  referrer?: string | null;
  landing?: string | null;
  /** Reklama tarmog'i click id'si bor-yo'qligi (qiymati saqlanmaydi). */
  click?: string | null;
  /** O'z domenimiz (ichki referrer'ni tashqi deb hisoblamaslik uchun). */
  ownHost?: string | null;
}

/** Ma'lum referrer domenlari → manba va kanal turi. */
const REFERRER_RULES: { test: RegExp; source: string; medium: string }[] = [
  { test: /(^|\.)google\./, source: "google", medium: "organic" },
  { test: /(^|\.)yandex\.|(^|\.)ya\.ru$/, source: "yandex", medium: "organic" },
  { test: /(^|\.)bing\.com$/, source: "bing", medium: "organic" },
  { test: /(^|\.)duckduckgo\.com$/, source: "duckduckgo", medium: "organic" },
  { test: /(^|\.)instagram\.com$|(^|\.)l\.instagram\.com$/, source: "instagram", medium: "social" },
  { test: /(^|\.)facebook\.com$|(^|\.)fb\.com$|(^|\.)l\.facebook\.com$/, source: "facebook", medium: "social" },
  { test: /(^|\.)t\.me$|(^|\.)telegram\.(org|me)$|web\.telegram\.org$/, source: "telegram", medium: "social" },
  { test: /(^|\.)youtube\.com$|(^|\.)youtu\.be$/, source: "youtube", medium: "social" },
  { test: /(^|\.)tiktok\.com$/, source: "tiktok", medium: "social" },
  { test: /(^|\.)linkedin\.com$|(^|\.)lnkd\.in$/, source: "linkedin", medium: "social" },
  { test: /(^|\.)vk\.com$/, source: "vk", medium: "social" },
  { test: /(^|\.)x\.com$|(^|\.)twitter\.com$|(^|\.)t\.co$/, source: "x", medium: "social" },
  { test: /(^|\.)chatgpt\.com$|(^|\.)openai\.com$|(^|\.)claude\.ai$|(^|\.)perplexity\.ai$|(^|\.)gemini\.google\.com$/, source: "ai-chat", medium: "referral" },
];

const CLICK_MEDIUM: Record<string, { source: string; medium: string }> = {
  gclid: { source: "google", medium: "cpc" },
  yclid: { source: "yandex", medium: "cpc" },
  fbclid: { source: "facebook", medium: "paid_social" },
  ttclid: { source: "tiktok", medium: "paid_social" },
};

function lowerToken(value: string | null | undefined, max = 60): string | undefined {
  if (!value) return undefined;
  const s = cleanText(value).toLowerCase().slice(0, max);
  return s || undefined;
}

export function referrerHost(referrer: string | null | undefined): string | undefined {
  if (!referrer) return undefined;
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, "");
    return host || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Tashrif manbasini aniqlaydi. Yangi tashrif bo'lmasa (UTM yo'q, referrer ichki
 * yoki bo'sh va click id yo'q) — `null`: oxirgi manba o'zgarmaydi.
 * `force` — birinchi tashrifda "direct" ham qaytariladi.
 */
export function normalizeTouch(raw: RawTouch, force = false): Touch | null {
  const host = referrerHost(raw.referrer);
  const own = raw.ownHost?.toLowerCase().replace(/^www\./, "");
  const external = host && host !== own ? host : undefined;
  const landing = cleanPath(raw.landing ?? undefined) ?? undefined;
  const click = raw.click && CLICK_MEDIUM[raw.click] ? raw.click : undefined;

  const utmSource = lowerToken(raw.utm_source);
  if (utmSource) {
    return {
      source: utmSource,
      medium: lowerToken(raw.utm_medium) ?? (click ? CLICK_MEDIUM[click].medium : "(none)"),
      campaign: lowerToken(raw.utm_campaign, 80),
      content: lowerToken(raw.utm_content, 80),
      term: lowerToken(raw.utm_term, 80),
      referrer: external,
      landing,
      click,
    };
  }
  if (click) {
    return { ...CLICK_MEDIUM[click], referrer: external, landing, click };
  }
  if (external) {
    const rule = REFERRER_RULES.find((r) => r.test.test(external));
    return {
      source: rule?.source ?? external,
      medium: rule?.medium ?? "referral",
      referrer: external,
      landing,
    };
  }
  return force ? { source: "direct", medium: "(none)", landing } : null;
}

const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|telegrambot|whatsapp|curl|wget|python-requests|axios|node-fetch/i;

export function isBot(ua: string | null | undefined): boolean {
  return !ua || BOT_RE.test(ua);
}

export interface Device {
  device: "mobile" | "tablet" | "desktop";
  browser: string;
  os: string;
}

/** User-Agent'dan faqat qurilma turi, brauzer va OS oilasi (to'liq UA saqlanmaydi). */
export function parseUserAgent(ua: string | null | undefined): Device {
  const s = ua ?? "";
  const tablet = /iPad|Tablet|(Android(?!.*Mobile))/i.test(s);
  const mobile = !tablet && /Mobi|iPhone|Android/i.test(s);
  const browser = /YaBrowser/i.test(s)
    ? "Yandex"
    : /Edg\//i.test(s)
      ? "Edge"
      : /OPR\/|Opera/i.test(s)
        ? "Opera"
        : /SamsungBrowser/i.test(s)
          ? "Samsung"
          : /Firefox|FxiOS/i.test(s)
            ? "Firefox"
            : /Chrome|CriOS/i.test(s)
              ? "Chrome"
              : /Safari/i.test(s)
                ? "Safari"
                : "Other";
  const os = /Windows/i.test(s)
    ? "Windows"
    : /iPhone|iPad|iOS/i.test(s)
      ? "iOS"
      : /Android/i.test(s)
        ? "Android"
        : /Mac OS X|Macintosh/i.test(s)
          ? "macOS"
          : /Linux/i.test(s)
            ? "Linux"
            : "Other";
  return { device: tablet ? "tablet" : mobile ? "mobile" : "desktop", browser, os };
}

export const ANON_COOKIE = "sk_aid";
export const ANON_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function isAnonId(value: unknown): value is string {
  return typeof value === "string" && ANON_ID_RE.test(value);
}
