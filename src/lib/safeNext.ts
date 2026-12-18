/**
 * Auth-dan keyingi redirect manzilini tekshiradi (open-redirect himoyasi).
 * Faqat ilova ichidagi mutlaq yo'l ruxsat etiladi. Rad etiladi:
 *  - "//evil.com" (protokol-nisbiy)
 *  - "/\\evil.com", "/\t/evil.com" — brauzer/URL parser "\\" ni "/" deb,
 *    tab/yangi qatorni esa tashlab o'qiydi, natijada tashqi hostga o'tadi.
 * Yakuniy tekshiruv: URL parser bilan hal qilingan origin o'zgarmasligi kerak.
 */
export function safeNext(
  raw: string | null | undefined,
  fallback = "/home",
): string {
  if (!raw || !raw.startsWith("/")) return fallback;
  if (raw[1] === "/" || raw[1] === "\\") return fallback;
  // Boshqaruv belgilari, bo'sh joy va backslash umuman qabul qilinmaydi.
  if (/[\u0000-\u0020\u007f\\]/.test(raw)) return fallback;
  try {
    const base = "http://sotibkor.invalid";
    const u = new URL(raw, base);
    if (u.origin !== base) return fallback;
    return u.pathname + u.search + u.hash;
  } catch {
    return fallback;
  }
}
