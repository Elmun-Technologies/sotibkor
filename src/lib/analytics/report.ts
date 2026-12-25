/**
 * Admin hisobot turlari va hisob-kitoblari (sof funksiyalar, testlanadi).
 * Ma'lumot `admin_analytics` / `admin_users` / `admin_companies` SQL
 * funksiyalaridan (0008_analytics.sql) yoki demo generatoridan keladi.
 */

export type AttributionModel = "first" | "last";

export interface DailyRow {
  day: string;
  visitors: number;
  signups: number;
  trainings: number;
  revenue: number;
}

export interface SourceRow {
  source: string;
  medium: string;
  campaign: string;
  content: string;
  term: string;
  visitors: number;
  signups: number;
  trained: number;
  payers: number;
  revenue: number;
}

export interface KeyCount {
  key: string;
  visitors?: number;
  signups?: number;
}

export interface NicheRow {
  key: string;
  trainings: number;
  people: number;
  finished: number;
  avg_score: number | null;
}

export interface LessonRow {
  key: string;
  opened: number;
  quiz_passed: number;
  passed: number;
}

export interface RevenueSlice {
  key: string;
  revenue: number;
  payments: number;
  payers?: number;
  medium?: string;
}

export interface MrrRow {
  month: string;
  mrr: number;
  payers: number;
}

export interface CohortRow {
  week: string;
  size: number;
  weeks: number[] | null;
}

export interface AnalyticsReport {
  range: { from: string; to: string; model: AttributionModel };
  totals: {
    visitors: number;
    signups: number;
    activeUsers: number;
    trainings: number;
    avgScore: number | null;
    pageViews: number;
    revenue: number;
    payments: number;
    payers: number;
    totalUsers: number;
    companies: number;
  };
  funnel: { visitors: number; signedUp: number; trained: number; lessonPassed: number; paid: number };
  daily: DailyRow[];
  sources: SourceRow[];
  referrers: { referrer: string; visitors: number; signups: number }[];
  landings: { path: string; visitors: number; signups: number }[];
  devices: { key: string; visitors: number; signups: number }[];
  browsers: { key: string; visitors: number }[];
  events: { name: string; count: number; people: number }[];
  pages: { path: string; views: number; people: number }[];
  niches: NicheRow[];
  scenarioNiches: { key: string; count: number; people: number }[];
  personas: { key: string; trainings: number; avg_score: number | null }[];
  lessons: LessonRow[];
  revenue: {
    byPlan: RevenueSlice[];
    bySource: RevenueSlice[];
    byNiche: RevenueSlice[];
    byProvider: RevenueSlice[];
    byCompany: RevenueSlice[];
    mrr: MrrRow[];
  };
  retention: CohortRow[];
}

export interface AdminUserRow {
  id: string;
  name: string | null;
  email: string | null;
  role: string;
  company: string | null;
  team: string | null;
  createdAt: string;
  lastActive: string | null;
  trainings: number;
  avgScore: number | null;
  level: string;
  xp: number;
  topNiche: string | null;
  revenue: number;
  plan: string;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  lastSource: string | null;
  lastMedium: string | null;
  hasProduct: boolean;
  spheres: string[] | null;
}

export interface AdminUsersPage {
  total: number;
  rows: AdminUserRow[];
}

export interface CompanyRow {
  key: string;
  name: string;
  members: number;
  leads: number;
  teams: number;
  firstSeen: string;
  trainings30d: number;
  activeMembers30d: number;
  avgScore: number | null;
  revenue: number;
  source: string | null;
}

export interface TeamRow {
  company: string;
  team: string;
  members: number;
  trainings30d: number;
  avg_score: number | null;
}

export interface Completeness {
  users: number;
  withCompany: number;
  withTeam: number;
  withProduct: number;
  withSpheres: number;
  withSource: number;
  onboarded: number;
}

export interface CompaniesReport {
  companies: CompanyRow[];
  teams: TeamRow[];
  completeness: Completeness;
}

export interface PaymentRow {
  id: string;
  paidAt: string;
  plan: string;
  amountUzs: number;
  provider: string;
  status: string;
  periodStart: string;
  periodEnd: string;
  company: string | null;
  userName: string | null;
  userEmail: string | null;
  note: string | null;
}

export interface AiCostsReport {
  totalMicros: number;
  requests: number;
  users: number;
  trainings: number;
  byKind: { key: string; micros: number; requests: number; input_tokens: number; output_tokens: number; audio_seconds: number; chars: number }[];
  byModel: { key: string; micros: number; requests: number; avg_latency_ms: number | null }[];
  daily: { day: string; micros: number }[];
}

/** Mikro-dollar → so'm (kurs env'dan, standart taxminiy). */
export function microsToUzs(micros: number, rate: number): number {
  return Math.round((micros / 1e6) * rate);
}

export interface MarginSummary {
  costUzs: number;
  costPerTrainingUzs: number | null;
  costPerUserUzs: number | null;
  grossMarginUzs: number;
  grossMarginRate: number | null;
}

export function marginSummary(revenueUzs: number, costs: AiCostsReport, usdRate: number): MarginSummary {
  const costUzs = microsToUzs(costs.totalMicros, usdRate);
  return {
    costUzs,
    costPerTrainingUzs: costs.trainings ? Math.round(costUzs / costs.trainings) : null,
    costPerUserUzs: costs.users ? Math.round(costUzs / costs.users) : null,
    grossMarginUzs: revenueUzs - costUzs,
    grossMarginRate: revenueUzs ? rate(revenueUzs - costUzs, revenueUzs) : null,
  };
}

// ── Davr ────────────────────────────────────────────────────────────

export const RANGE_PRESETS = ["7d", "30d", "90d", "365d"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

const DAY_MS = 86_400_000;

/** `?range=30d` yoki `?from=2026-01-01&to=2026-02-01` → [from, to). Noto'g'ri bo'lsa 30 kun. */
export function parseRange(params: URLSearchParams, now = new Date()): { from: Date; to: Date; preset: RangePreset | "custom" } {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  const f = params.get("from");
  const t = params.get("to");
  if (f && t && iso.test(f) && iso.test(t)) {
    const from = new Date(`${f}T00:00:00Z`);
    const to = new Date(new Date(`${t}T00:00:00Z`).getTime() + DAY_MS);
    if (Number.isFinite(from.getTime()) && to > from && to.getTime() - from.getTime() <= 731 * DAY_MS) {
      return { from, to, preset: "custom" };
    }
  }
  const raw = params.get("range");
  const preset: RangePreset = (RANGE_PRESETS as readonly string[]).includes(raw ?? "") ? (raw as RangePreset) : "30d";
  const days = Number(preset.replace("d", ""));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) + DAY_MS);
  return { from: new Date(to.getTime() - days * DAY_MS), to, preset };
}

export function parseModel(value: string | null): AttributionModel {
  return value === "last" ? "last" : "first";
}

// ── Hisob ───────────────────────────────────────────────────────────

/** a / b foizda, bir xona aniqlikda. b = 0 bo'lsa null. */
export function rate(a: number, b: number): number | null {
  if (!b) return null;
  return Math.round((a / b) * 1000) / 10;
}

export interface FunnelStep {
  key: keyof AnalyticsReport["funnel"];
  count: number;
  /** oldingi qadamdan o'tish foizi */
  stepRate: number | null;
  /** birinchi qadamdan umumiy foiz */
  overallRate: number | null;
  /** oldingi qadamda to'xtab qolganlar */
  dropped: number;
}

export const FUNNEL_ORDER: FunnelStep["key"][] = ["visitors", "signedUp", "trained", "lessonPassed", "paid"];

export function funnelSteps(funnel: AnalyticsReport["funnel"]): FunnelStep[] {
  const first = funnel.visitors;
  return FUNNEL_ORDER.map((key, i) => {
    const count = funnel[key];
    const prev = i === 0 ? count : funnel[FUNNEL_ORDER[i - 1]];
    return {
      key,
      count,
      stepRate: i === 0 ? null : rate(count, prev),
      overallRate: i === 0 ? null : rate(count, first),
      dropped: i === 0 ? 0 : Math.max(0, prev - count),
    };
  });
}

/** Eng katta yo'qotish bo'lgan qadam (voronkadagi "tor joy"). */
export function biggestDrop(steps: FunnelStep[]): FunnelStep | null {
  const candidates = steps.slice(1).filter((s) => s.stepRate !== null);
  if (!candidates.length) return null;
  return candidates.reduce((min, s) => ((s.stepRate ?? 100) < (min.stepRate ?? 100) ? s : min));
}

export type SourceLevel = "source" | "medium" | "campaign" | "content" | "term";

export interface SourceRollup {
  key: string;
  label: string;
  visitors: number;
  signups: number;
  trained: number;
  payers: number;
  revenue: number;
  signupRate: number | null;
  payRate: number | null;
  revenuePerVisitor: number | null;
}

/**
 * Manba qatorlarini tanlangan darajaga yig'adi. `source` darajasida kalit —
 * "google / cpc" ko'rinishida (manba + kanal), qolganlarida qiymatning o'zi.
 */
export function rollupSources(rows: SourceRow[], level: SourceLevel, filter?: Partial<Record<SourceLevel, string>>): SourceRollup[] {
  const map = new Map<string, SourceRollup>();
  for (const r of rows) {
    if (filter && Object.entries(filter).some(([k, v]) => v !== undefined && r[k as SourceLevel] !== v)) continue;
    const key = level === "source" ? `${r.source}\u0000${r.medium}` : r[level] || "";
    const label = level === "source" ? `${r.source} / ${r.medium}` : r[level] || "—";
    const acc = map.get(key) ?? {
      key, label, visitors: 0, signups: 0, trained: 0, payers: 0, revenue: 0,
      signupRate: null, payRate: null, revenuePerVisitor: null,
    };
    acc.visitors += Number(r.visitors) || 0;
    acc.signups += Number(r.signups) || 0;
    acc.trained += Number(r.trained) || 0;
    acc.payers += Number(r.payers) || 0;
    acc.revenue += Number(r.revenue) || 0;
    map.set(key, acc);
  }
  return [...map.values()]
    .map((a) => ({
      ...a,
      signupRate: rate(a.signups, a.visitors),
      payRate: rate(a.payers, a.visitors),
      revenuePerVisitor: a.visitors ? Math.round(a.revenue / a.visitors) : null,
    }))
    .sort((a, b) => b.revenue - a.revenue || b.visitors - a.visitors);
}

export interface DemandItem {
  key: string;
  value: number;
  share: number;
}

/**
 * Talab bo'linishi: barcha ma'lum kalitlar (masalan barcha sohalar yoki darslar)
 * qatnashadi, hisobotda bo'lmaganlari 0. "Past talab" — 0 yoki eng ko'p
 * qiymatning 10% idan kam.
 */
export function demandSplit(
  rows: { key: string; value: number }[],
  knownKeys: readonly string[] = [],
): { all: DemandItem[]; top: DemandItem[]; low: DemandItem[] } {
  const values = new Map<string, number>();
  for (const k of knownKeys) values.set(k, 0);
  for (const r of rows) values.set(r.key, (values.get(r.key) ?? 0) + (Number(r.value) || 0));
  const total = [...values.values()].reduce((s, v) => s + v, 0);
  const all = [...values.entries()]
    .map(([key, value]) => ({ key, value, share: total ? Math.round((value / total) * 1000) / 10 : 0 }))
    .sort((a, b) => b.value - a.value || a.key.localeCompare(b.key));
  const max = all[0]?.value ?? 0;
  const low = all.filter((d) => d.value === 0 || d.value < max * 0.1);
  const top = all.filter((d) => d.value > 0 && !low.includes(d)).slice(0, 10);
  return { all, top, low };
}

export interface RevenueSummary {
  revenue: number;
  payers: number;
  arpu: number | null;
  mrr: number;
  mrrPrev: number;
  mrrGrowth: number | null;
  arr: number;
}

export function revenueSummary(report: AnalyticsReport): RevenueSummary {
  const mrrRows = report.revenue.mrr;
  const mrr = mrrRows.at(-1)?.mrr ?? 0;
  const mrrPrev = mrrRows.at(-2)?.mrr ?? 0;
  return {
    revenue: report.totals.revenue,
    payers: report.totals.payers,
    arpu: report.totals.payers ? Math.round(report.totals.revenue / report.totals.payers) : null,
    mrr,
    mrrPrev,
    mrrGrowth: mrrPrev ? rate(mrr - mrrPrev, mrrPrev) : null,
    arr: mrr * 12,
  };
}

/** Kogorta jadvali: har hafta foizda (0-hafta = ro'yxatdan o'tgan hafta). */
export function retentionMatrix(rows: CohortRow[]): { week: string; size: number; cells: (number | null)[] }[] {
  return rows.map((r) => ({
    week: r.week,
    size: r.size,
    cells: Array.from({ length: 8 }, (_, i) => {
      const v = r.weeks?.[i];
      return v === undefined || v === null ? null : rate(v, r.size);
    }),
  }));
}

// ── Formatlash ──────────────────────────────────────────────────────

/** 12 500 000 → "12 500 000". */
export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  return Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "\u00a0");
}

/** 12 500 000 → "12,5 mln", 950 000 → "950 ming". */
export function formatCompact(n: number | null | undefined, units = { mln: "mln", ming: "ming", mlrd: "mlrd" }): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const abs = Math.abs(n);
  const fmt = (v: number) => (Math.round(v * 10) / 10).toString().replace(".", ",");
  if (abs >= 1e9) return `${fmt(n / 1e9)} ${units.mlrd}`;
  if (abs >= 1e6) return `${fmt(n / 1e6)} ${units.mln}`;
  if (abs >= 1e4) return `${fmt(n / 1e3)} ${units.ming}`;
  return formatNumber(n);
}

export function formatPercent(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  return `${v.toString().replace(".", ",")}%`;
}

// ── To'lov kiritish (admin qo'lda) ──────────────────────────────────

export const PAYMENT_PROVIDERS = ["manual", "payme", "click", "bank"] as const;
export const PAYMENT_STATUSES = ["paid", "refunded", "failed", "pending"] as const;

export interface PaymentInput {
  plan: string;
  amountUzs: number;
  provider: (typeof PAYMENT_PROVIDERS)[number];
  status: (typeof PAYMENT_STATUSES)[number];
  periodStart: string;
  periodEnd: string;
  paidAt: string;
  company: string | null;
  userEmail: string | null;
  note: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function addMonths(date: string, months: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/** Admin formasidan kelgan to'lovni tekshiradi. Xato bo'lsa sababi qaytadi. */
export function buildPaymentInput(raw: unknown, today = new Date()): { ok: true; value: PaymentInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "invalid_body" };
  const r = raw as Record<string, unknown>;
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[<>{}`]/g, "").trim().slice(0, max) : "");
  const plan = text(r.plan, 40).toLowerCase();
  if (!/^[a-z0-9_-]{2,40}$/.test(plan)) return { ok: false, error: "invalid_plan" };
  const amount = typeof r.amountUzs === "string" ? Number(r.amountUzs.replace(/\s/g, "")) : Number(r.amountUzs);
  if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000_000) return { ok: false, error: "invalid_amount" };
  const provider = (PAYMENT_PROVIDERS as readonly string[]).includes(String(r.provider)) ? (r.provider as PaymentInput["provider"]) : "manual";
  const status = (PAYMENT_STATUSES as readonly string[]).includes(String(r.status)) ? (r.status as PaymentInput["status"]) : "paid";
  const todayIso = today.toISOString().slice(0, 10);
  const periodStart = DATE_RE.test(String(r.periodStart)) ? String(r.periodStart) : todayIso;
  const months = Number(r.months);
  const periodEnd = DATE_RE.test(String(r.periodEnd))
    ? String(r.periodEnd)
    : addMonths(periodStart, Number.isInteger(months) && months >= 1 && months <= 36 ? months : 1);
  if (periodEnd <= periodStart) return { ok: false, error: "invalid_period" };
  const paidAt = DATE_RE.test(String(r.paidAt)) ? String(r.paidAt) : todayIso;
  const userEmail = text(r.userEmail, 120).toLowerCase() || null;
  if (userEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(userEmail)) return { ok: false, error: "invalid_email" };
  const company = text(r.company, 120) || null;
  if (!userEmail && !company) return { ok: false, error: "payer_required" };
  return {
    ok: true,
    value: {
      plan,
      amountUzs: Math.round(amount),
      provider,
      status,
      periodStart,
      periodEnd,
      paidAt,
      company,
      userEmail,
      note: text(r.note, 300) || null,
    },
  };
}
