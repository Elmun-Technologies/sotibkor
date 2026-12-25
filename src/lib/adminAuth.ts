/**
 * Platforma admini: faqat `ADMIN_EMAILS` (vergul bilan) ro'yxatidagi Google
 * akkauntlari. Tekshiruv faqat serverda, Supabase sessiyasidagi email bo'yicha.
 *
 * Baza ulanmagan dev rejimda (NODE_ENV !== production) panel namuna ma'lumot bilan
 * ochiladi — dizaynni ko'rish uchun. Production'da baza yoki auth bo'lmasa 503.
 */

import { hasSupabase, hasSupabaseAuth } from "@/lib/config";
import { createClient } from "@/lib/supabase/server";

export function adminEmails(raw = process.env.ADMIN_EMAILS ?? ""): Set<string> {
  return new Set(
    raw
      .split(/[,\s]+/)
      .map((e) => e.trim().toLowerCase())
      .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
  );
}

export function isAdminEmail(email: string | null | undefined, list = adminEmails()): boolean {
  return !!email && list.has(email.trim().toLowerCase());
}

export type AdminAccess =
  | { ok: true; mode: "live"; userId: string; email: string }
  | { ok: true; mode: "sample" }
  | { ok: false; response: Response };

export async function requireAdmin(): Promise<AdminAccess> {
  if (!hasSupabase() || !hasSupabaseAuth()) {
    if (process.env.NODE_ENV !== "production") return { ok: true, mode: "sample" };
    return { ok: false, response: Response.json({ error: "db_not_configured" }, { status: 503 }) };
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return { ok: false, response: Response.json({ error: "unauthorized" }, { status: 401 }) };
    if (!isAdminEmail(user.email)) {
      return { ok: false, response: Response.json({ error: "forbidden" }, { status: 403 }) };
    }
    return { ok: true, mode: "live", userId: user.id, email: user.email as string };
  } catch {
    return { ok: false, response: Response.json({ error: "unauthorized" }, { status: 401 }) };
  }
}
