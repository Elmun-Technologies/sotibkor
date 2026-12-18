/**
 * Foydalanuvchi brauzerida ko'rinadigan (public) origin'ni aniqlaydi.
 *
 * Nega `new URL(request.url).origin` emas: `output: "standalone"` rejimida
 * Next `request.url`'ni `HOSTNAME:PORT` dan quradi (masalan `https://0.0.0.0:3000`),
 * Host header'dan emas. Dokploy/Traefik ortida bu brauzer origin'iga hech qachon
 * mos kelmaydi — CSRF tekshiruvi har POST'ni 403 qiladi, OAuth callback esa
 * 0.0.0.0 ga redirect qiladi.
 *
 * Tartib: NEXT_PUBLIC_SITE_URL (agar sozlangan bo'lsa) → x-forwarded-host/proto →
 * Host header → request.url.
 */
export function publicOrigin(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // noto'g'ri qiymat — header'larga tushamiz
    }
  }
  return forwardedOrigin(request) ?? new URL(request.url).origin;
}

/** Proxy header'laridan origin; aniqlab bo'lmasa null. */
export function forwardedOrigin(request: Request): string | null {
  const h = request.headers;
  const host =
    firstValue(h.get("x-forwarded-host")) ?? firstValue(h.get("host"));
  if (!host) return null;
  const proto =
    firstValue(h.get("x-forwarded-proto")) ??
    new URL(request.url).protocol.replace(":", "");
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return null;
  }
}

/** So'rov kelishi mumkin bo'lgan barcha qonuniy origin'lar (CSRF tekshiruvi uchun). */
export function allowedOrigins(request: Request): Set<string> {
  const set = new Set<string>();
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      set.add(new URL(configured).origin);
    } catch {
      /* e'tiborsiz */
    }
  }
  const fwd = forwardedOrigin(request);
  if (fwd) set.add(fwd);
  try {
    set.add(new URL(request.url).origin);
  } catch {
    /* e'tiborsiz */
  }
  return set;
}

function firstValue(raw: string | null): string | null {
  const v = raw?.split(",")[0]?.trim();
  return v ? v : null;
}
