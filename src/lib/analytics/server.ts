/**
 * Server tomoni analitika: hodisani `analytics_ingest` RPC orqali yozadi.
 * Baza sozlanmagan bo'lsa jimgina o'tadi. Xato ilovani to'xtatmaydi.
 */

import { cookies, headers } from "next/headers";
import { getSupabase } from "@/lib/db/client";
import {
  ANON_COOKIE,
  isAnonId,
  isBot,
  parseUserAgent,
  sanitizeProps,
  type EventName,
  type Touch,
} from "./events";

export interface IngestInput {
  anonId: string;
  userId: string | null;
  name: EventName;
  path: string | null;
  props: Record<string, unknown>;
  touch: Touch | null;
  userAgent: string | null;
  lang: string | null;
}

export async function ingestEvent(input: IngestInput): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const device = parseUserAgent(input.userAgent);
  const { error } = await db.rpc("analytics_ingest", {
    p_anon: input.anonId,
    p_user: input.userId,
    p_name: input.name,
    p_path: input.path,
    p_props: sanitizeProps(input.name, input.props),
    p_touch: input.touch,
    p_device: device.device,
    p_browser: device.browser,
    p_os: device.os,
    p_lang: input.lang,
  });
  if (error) {
    console.error("[analytics] ingest xato:", error.message);
    return false;
  }
  return true;
}

/** Anonim cookie bo'lmasa (masalan server-to-server), foydalanuvchiga bog'liq barqaror id. */
export function fallbackAnonId(userId: string): string {
  return `u_${userId.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 64);
}

/** Server route ichidan hodisa yozish (mashq boshlandi/tugadi, portfolio va h.k.). */
export async function trackServer(
  name: EventName,
  opts: { userId: string; props?: Record<string, unknown>; path?: string | null },
): Promise<void> {
  try {
    const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
    const ua = headerStore.get("user-agent");
    if (ua && isBot(ua)) return;
    const cookieId = cookieStore.get(ANON_COOKIE)?.value;
    await ingestEvent({
      anonId: isAnonId(cookieId) ? cookieId : fallbackAnonId(opts.userId),
      userId: opts.userId,
      name,
      path: opts.path ?? null,
      props: opts.props ?? {},
      touch: null,
      userAgent: ua,
      lang: headerStore.get("accept-language")?.slice(0, 5) ?? null,
    });
  } catch (err) {
    console.error("[analytics] trackServer xato:", err instanceof Error ? err.message : err);
  }
}
