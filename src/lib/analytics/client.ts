"use client";

/**
 * Brauzer tomoni analitika: anonim id (cookie `sk_aid`), tashrif manbasini
 * aniqlash (UTM / referrer / click id) va hodisani /api/t ga yuborish.
 * Hech qanday tashqi skript yo'q — hammasi o'z serverimizga boradi.
 */

import { ANON_COOKIE, isAnonId, normalizeTouch, type EventName, type Touch } from "./events";

const ENDPOINT = "/api/t";
const SEEN_KEY = "sk_seen";
const TOUCH_KEY = "sk_touch_sent";
const CLICK_PARAMS = ["gclid", "yclid", "fbclid", "ttclid"] as const;

function randomId(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, "0")).join("").slice(0, 24);
}

export function getAnonId(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${ANON_COOKIE}=([^;]+)`));
  if (match && isAnonId(match[1])) return match[1];
  const id = randomId();
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${ANON_COOKIE}=${id}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  return isAnonId(id) ? id : null;
}

function safeStorage(kind: "local" | "session"): Storage | null {
  try {
    return kind === "local" ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

/** Joriy sahifa ochilishi yangi tashrifmi — manbani qaytaradi, aks holda null. */
export function currentTouch(): Touch | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const hasUtm = params.has("utm_source");
  const session = safeStorage("session");
  const local = safeStorage("local");
  if (!hasUtm && session?.getItem(TOUCH_KEY)) return null;

  const firstEver = !local?.getItem(SEEN_KEY);
  const click = CLICK_PARAMS.find((p) => params.has(p)) ?? null;
  const touch = normalizeTouch(
    {
      utm_source: params.get("utm_source"),
      utm_medium: params.get("utm_medium"),
      utm_campaign: params.get("utm_campaign"),
      utm_content: params.get("utm_content"),
      utm_term: params.get("utm_term"),
      referrer: document.referrer || null,
      landing: window.location.pathname,
      click,
      ownHost: window.location.hostname,
    },
    firstEver,
  );
  session?.setItem(TOUCH_KEY, "1");
  local?.setItem(SEEN_KEY, "1");
  return touch;
}

export interface TrackOptions {
  path?: string;
  touch?: Touch | null;
}

/** Hodisani yuboradi. Xato bo'lsa jimgina o'tkazib yuboriladi (UI to'xtamaydi). */
export function track(name: EventName, props: Record<string, unknown> = {}, options: TrackOptions = {}): void {
  if (typeof window === "undefined") return;
  try {
    const aid = getAnonId();
    if (!aid) return;
    const body = JSON.stringify({
      aid,
      name,
      path: options.path ?? window.location.pathname,
      props,
      touch: options.touch ?? undefined,
      lang: navigator.language?.slice(0, 5),
    });
    const blob = new Blob([body], { type: "application/json" });
    if (!navigator.sendBeacon?.(ENDPOINT, blob)) {
      void fetch(ENDPOINT, { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    }
  } catch {
    /* analitika hech qachon ilovani buzmasin */
  }
}
