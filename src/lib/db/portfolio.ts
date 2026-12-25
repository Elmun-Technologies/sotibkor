/**
 * Portfolio persistensiyasi (server-only, service key). Supabase sozlanmagan
 * bo'lsa — null (route 503 qaytaradi).
 */

import { getSupabase } from "./client";
import {
  currentAttestation,
  type AttestationRow,
  computeVerifiedStats,
  newPortfolioSlug,
  type PortfolioInput,
  type PublicPortfolio,
  type SessionRow,
  type VerifiedStats,
} from "@/lib/portfolio";

interface PortfolioRow {
  user_id: string;
  slug: string;
  is_public: boolean;
  display_name: string | null;
  headline: string | null;
  city: string | null;
  course_levels: string[] | null;
  sales_stats: Record<string, unknown> | null;
  updated_at: string;
}

export interface OwnPortfolio extends PublicPortfolio {
  isPublic: boolean;
}

async function verifiedFor(userId: string): Promise<VerifiedStats> {
  const db = getSupabase();
  const empty = computeVerifiedStats([]);
  if (!db) return empty;
  const { data, error } = await db
    .from("sessions")
    .select("soha, persona, level, status, started_at, scores(total, strengths)")
    .eq("user_id", userId)
    .eq("status", "finished")
    .order("started_at", { ascending: false })
    .limit(500);
  if (error || !data) return empty;
  return computeVerifiedStats(data as unknown as SessionRow[]);
}

async function attestationFor(userId: string): Promise<AttestationRow | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from("portfolio_attestations")
    .select("org_name, deals, customers, period, attested_at")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) return null; // 0012 hali qo'llanmagan bo'lsa ham sahifa ishlaydi
  return (data as AttestationRow | null) ?? null;
}

function toPublic(row: PortfolioRow, verified: VerifiedStats, att: AttestationRow | null = null): PublicPortfolio {
  const s = row.sales_stats ?? {};
  const sales = {
    deals: typeof s.deals === "number" ? s.deals : null,
    customers: typeof s.customers === "number" ? s.customers : null,
    period: typeof s.period === "string" ? s.period : "",
    products: typeof s.products === "string" ? s.products : "",
  };
  return {
    slug: row.slug,
    displayName: row.display_name ?? "",
    headline: row.headline ?? "",
    city: row.city ?? "",
    courseLevels: row.course_levels ?? [],
    sales,
    verified,
    salesAttestation: currentAttestation(att, sales),
    updatedAt: row.updated_at,
  };
}

export async function getOwnPortfolio(userId: string): Promise<OwnPortfolio | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data } = await db.from("portfolios").select("*").eq("user_id", userId).maybeSingle();
  const verified = await verifiedFor(userId);
  if (!data) {
    return {
      slug: "",
      displayName: "",
      headline: "",
      city: "",
      courseLevels: [],
      sales: { deals: null, customers: null, period: "", products: "" },
      verified,
      updatedAt: "",
      isPublic: false,
    };
  }
  const row = data as PortfolioRow;
  return { ...toPublic(row, verified, await attestationFor(userId)), isPublic: row.is_public };
}

export async function saveOwnPortfolio(
  userId: string,
  input: PortfolioInput,
  opts: { regenerateSlug?: boolean } = {},
): Promise<OwnPortfolio | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data: existing } = await db.from("portfolios").select("slug").eq("user_id", userId).maybeSingle();
  const slug = !existing || opts.regenerateSlug ? newPortfolioSlug() : (existing as { slug: string }).slug;
  const { error } = await db.from("portfolios").upsert({
    user_id: userId,
    slug,
    is_public: input.isPublic,
    display_name: input.displayName || null,
    headline: input.headline || null,
    city: input.city || null,
    course_levels: input.courseLevels,
    sales_stats: input.sales,
    updated_at: new Date().toISOString(),
  });
  if (error) throw new Error(`portfolio save: ${error.message}`);
  return getOwnPortfolio(userId);
}

/** Ochiq sahifa uchun: faqat is_public = true bo'lsa. */
export async function getPublicPortfolio(slug: string): Promise<PublicPortfolio | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data } = await db
    .from("portfolios")
    .select("*")
    .eq("slug", slug)
    .eq("is_public", true)
    .maybeSingle();
  if (!data) return null;
  const row = data as PortfolioRow;
  const [verified, att] = await Promise.all([verifiedFor(row.user_id), attestationFor(row.user_id)]);
  return toPublic(row, verified, att);
}
