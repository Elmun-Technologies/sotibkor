/**
 * Sotuvchi portfoliosi — sof funksiyalar (server va klient, test qilinadi).
 *
 * Ikki xil ma'lumot aniq ajratiladi:
 *  - verified: platformadagi yakunlangan suhbatlar va server qo'ygan ballar;
 *  - selfReported: sotuvchining o'zi kiritgan real savdo raqamlari va kurs darajalari.
 */

import { CURRICULUM, LESSON_PASS_SCORE } from "./curriculum";
import { stripContacts } from "./privacy";

export interface SalesStats {
  /** Yopilgan bitimlar soni. */
  deals: number | null;
  /** Gaplashgan mijozlar soni. */
  customers: number | null;
  /** Qaysi davr uchun: "2025-yil", "oxirgi 6 oy". */
  period: string;
  /** Nima sotgan: "suv filtrlari, konditsionerlar". */
  products: string;
}

export interface PortfolioInput {
  displayName: string;
  headline: string;
  city: string;
  isPublic: boolean;
  courseLevels: string[];
  sales: SalesStats;
}

export interface VerifiedStats {
  sessions: number;
  avgScore: number | null;
  bestScore: number | null;
  /** 75+ ball olingan suhbatlar. */
  strongSessions: number;
  sohas: string[];
  maxLevel: number | null;
  last30Days: number;
  topStrengths: string[];
  /** Imtihoni platformada o'tilgan bo'limlar (shu soha + mijoz + daraja, 75+ ball). */
  verifiedUnits: string[];
}

/** Ish beruvchi tasdig'i (faqat raqamlar o'zgarmagan bo'lsa ko'rsatiladi). */
export interface SalesAttestation {
  orgName: string;
  attestedAt: string;
}

export interface AttestationRow {
  org_name: string;
  deals: number | null;
  customers: number | null;
  period: string;
  attested_at: string;
}

/** Tasdiq hozirgi raqamlarga mosmi (sotuvchi keyin o'zgartirsa — yo'q). */
export function currentAttestation(row: AttestationRow | null, sales: SalesStats): SalesAttestation | null {
  if (!row) return null;
  const same = row.deals === sales.deals && row.customers === sales.customers && (row.period ?? "") === sales.period;
  return same ? { orgName: row.org_name, attestedAt: row.attested_at } : null;
}

export interface PublicPortfolio {
  slug: string;
  displayName: string;
  headline: string;
  city: string;
  courseLevels: string[];
  sales: SalesStats;
  verified: VerifiedStats;
  salesAttestation?: SalesAttestation | null;
  updatedAt: string;
}

const UNIT_IDS = new Set(CURRICULUM.map((u) => u.id));

export { stripContacts };

function clean(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return stripContacts(
    v.replace(/[<>{}`]/g, "").replace(/[\u0000-\u001f\u007f]+/g, " "),
  ).slice(0, max);
}

function count(v: unknown): number | null {
  const n = typeof v === "string" && v.trim() !== "" ? Number(v) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || n < 0) return null;
  return Math.min(1_000_000, Math.floor(n));
}

export function buildPortfolioInput(raw: unknown): PortfolioInput {
  const r = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const sales = r.sales && typeof r.sales === "object" ? (r.sales as Record<string, unknown>) : {};
  return {
    displayName: clean(r.displayName, 60),
    headline: clean(r.headline, 120),
    city: clean(r.city, 60),
    isPublic: r.isPublic === true,
    courseLevels: Array.isArray(r.courseLevels)
      ? [...new Set(r.courseLevels.filter((x): x is string => typeof x === "string" && UNIT_IDS.has(x)))]
      : [],
    sales: {
      deals: count(sales.deals),
      customers: count(sales.customers),
      period: clean(sales.period, 40),
      products: clean(sales.products, 120),
    },
  };
}

export interface SessionRow {
  soha: string | null;
  level: number | null;
  status: string;
  started_at: string;
  persona?: string | null;
  scores: { total: number | null; strengths: unknown } | { total: number | null; strengths: unknown }[] | null;
}

/** Yakunlangan suhbat qatorlaridan tasdiqlangan statistika (server). */
export function computeVerifiedStats(rows: SessionRow[], now = Date.now()): VerifiedStats {
  const finished = rows.filter((r) => r.status === "finished");
  const totals: number[] = [];
  const strengthCount = new Map<string, number>();
  for (const r of finished) {
    const s = Array.isArray(r.scores) ? r.scores[0] : r.scores;
    if (s && typeof s.total === "number") totals.push(s.total);
    if (s && Array.isArray(s.strengths)) {
      for (const st of s.strengths) {
        if (typeof st === "string" && st.trim()) {
          const k = st.trim().slice(0, 80);
          strengthCount.set(k, (strengthCount.get(k) ?? 0) + 1);
        }
      }
    }
  }
  const levels = finished.map((r) => r.level).filter((l): l is number => typeof l === "number");
  const verifiedUnits = CURRICULUM.filter((u) =>
    u.lessons.some(
      (l) =>
        l.kind === "exam" &&
        finished.some((r) => {
          const s = Array.isArray(r.scores) ? r.scores[0] : r.scores;
          return (
            r.soha === l.soha &&
            r.persona === l.persona &&
            typeof r.level === "number" &&
            r.level >= l.level &&
            typeof s?.total === "number" &&
            s.total >= LESSON_PASS_SCORE
          );
        }),
    ),
  ).map((u) => u.id);
  const month = 30 * 86_400_000;
  return {
    sessions: finished.length,
    avgScore: totals.length ? Math.round(totals.reduce((a, b) => a + b, 0) / totals.length) : null,
    bestScore: totals.length ? Math.max(...totals) : null,
    strongSessions: totals.filter((t) => t >= 75).length,
    sohas: [...new Set(finished.map((r) => r.soha).filter((s): s is string => !!s))],
    maxLevel: levels.length ? Math.max(...levels) : null,
    last30Days: finished.filter((r) => now - Date.parse(r.started_at) <= month).length,
    topStrengths: [...strengthCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([k]) => k),
    verifiedUnits,
  };
}

/** URL uchun tasodifiy slug (taxmin qilib bo'lmaydigan). */
export function newPortfolioSlug(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => "abcdefghjkmnpqrstuvwxyz23456789"[b % 31]).join("");
}

export function isPortfolioSlug(v: unknown): v is string {
  return typeof v === "string" && /^[a-z2-9]{6,24}$/.test(v);
}
