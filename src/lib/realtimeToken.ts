/**
 * Jonli STT proksisi uchun qisqa muddatli token (HMAC-SHA256).
 * Brauzer Aisha kalitini hech qachon ko'rmaydi: Next.js token beradi,
 * proksi (realtime/stt-proxy.mjs) uni tekshirib, Aisha'ga o'z kaliti bilan ulanadi.
 * Format: base64url(JSON {u,s,e,n}) + "." + base64url(hmac). Proksi xuddi shu
 * formatni tekshiradi — o'zgartirsangiz ikkalasini birga o'zgartiring.
 */

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { realtimeSecret } from "@/lib/settings/runtime";
import { getSecret } from "@/lib/settings/store";

export interface RealtimeClaims {
  u: string; // user id
  s: string; // session id
  e: number; // tugash vaqti (unix soniya)
  n: string; // bir martalik nonce
}

const b64url = (buf: Buffer) => buf.toString("base64url");

export function signRealtimeToken(
  claims: Omit<RealtimeClaims, "e" | "n">,
  secret: string,
  ttlSec = 60,
  now = Date.now(),
): string {
  const payload: RealtimeClaims = { ...claims, e: Math.floor(now / 1000) + ttlSec, n: b64url(randomBytes(12)) };
  const body = b64url(Buffer.from(JSON.stringify(payload)));
  const sig = b64url(createHmac("sha256", secret).update(body).digest());
  return `${body}.${sig}`;
}

export function verifyRealtimeToken(token: string, secret: string, now = Date.now()): RealtimeClaims | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = createHmac("sha256", secret).update(body).digest();
  const given = Buffer.from(sig, "base64url");
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    const claims = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as RealtimeClaims;
    if (typeof claims.u !== "string" || typeof claims.s !== "string" || typeof claims.n !== "string") return null;
    if (typeof claims.e !== "number" || claims.e < Math.floor(now / 1000)) return null;
    return claims;
  } catch {
    return null;
  }
}

/**
 * Jonli STT yoqilganmi (server tomoni): imzo siri + Aisha kaliti + brauzer manzili.
 * Sir: REALTIME_STT_SECRET yoki SETTINGS_ENCRYPTION_KEY'dan olingan (proksi ham xuddi
 * shunday oladi). Aisha kaliti admin paneldan yoki env'dan.
 */
export async function realtimeSttConfig(): Promise<{ url: string; secret: string } | null> {
  const url = process.env.NEXT_PUBLIC_REALTIME_STT_URL || "";
  const secret = realtimeSecret();
  if (!url || !secret) return null;
  if (!(await getSecret("aisha_api_key"))) return null;
  return { url, secret };
}
