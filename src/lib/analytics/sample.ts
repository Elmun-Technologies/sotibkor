/**
 * Demo ma'lumot: baza ulanmagan (dev) rejimda admin panelni ko'rish uchun.
 * Deterministik (bir xil davr → bir xil raqamlar). Hech qachon real deb
 * ko'rsatilmaydi — UI "namuna ma'lumot" ogohlantirishini chiqaradi.
 */

import type {
  AdminUsersPage,
  AiCostsReport,
  AnalyticsReport,
  AttributionModel,
  CompaniesReport,
  PaymentRow,
  SourceRow,
} from "./report";

function prng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const SOURCES: [string, string, string[], number][] = [
  ["instagram", "paid_social", ["dekabr-reels", "retarget-7d", "lookalike"], 0.26],
  ["telegram", "social", ["kanal-post", "bot-start"], 0.18],
  ["google", "cpc", ["brand", "sotuv-trening", "competitor"], 0.14],
  ["google", "organic", [""], 0.12],
  ["direct", "(none)", [""], 0.11],
  ["facebook", "paid_social", ["b2b-leads"], 0.07],
  ["yandex", "cpc", ["sotuvchi-kurs"], 0.05],
  ["youtube", "social", [""], 0.04],
  ["ai-chat", "referral", [""], 0.03],
];

const NICHE_KEYS = ["bank", "telekom", "talim", "mebel"];
const SCENARIO_NICHES = ["suv-filtri", "konditsioner", "ipoteka", "ingliz-tili", "avto-kredit", "fitnes-abonement", "crm-tizimi", "kvartira-yangi-uy"];
const LESSONS = ["ochilish", "ehtiyoj", "birinchi_otkaz", "imtihon_asoslar", "narx_etirozi", "ishonch_etirozi", "vaqt_etirozi", "qaror_etirozi"];
const PLANS: [string, number, number][] = [
  ["amaliyot", 149_000, 0.55],
  ["profi", 349_000, 0.3],
  ["b2b", 2_500_000, 0.15],
];

export function sampleReport(from: Date, to: Date, model: AttributionModel): AnalyticsReport {
  const rnd = prng(Math.floor(from.getTime() / 86_400_000) * 31 + (model === "last" ? 7 : 0));
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
  const daily = Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getTime() + i * 86_400_000);
    const trend = 1 + i / days;
    const weekday = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 0.7 : 1;
    const visitors = Math.round((60 + rnd() * 40) * trend * weekday);
    const signups = Math.round(visitors * (0.08 + rnd() * 0.04));
    return {
      day: d.toISOString().slice(0, 10),
      visitors,
      signups,
      trainings: Math.round(signups * (2.2 + rnd())),
      revenue: rnd() < 0.35 ? PLANS[Math.floor(rnd() * 2)][1] * (1 + Math.floor(rnd() * 3)) : 0,
    };
  });
  const sum = (k: "visitors" | "signups" | "trainings" | "revenue") => daily.reduce((s, d) => s + d[k], 0);
  const visitors = sum("visitors");
  const signups = sum("signups");
  const trainings = sum("trainings");
  const trained = Math.round(signups * 0.71);
  const lessonPassed = Math.round(trained * 0.46);
  const paid = Math.max(1, Math.round(signups * 0.09));
  const revenue = sum("revenue") + 2_500_000 * Math.max(1, Math.round(days / 30));

  const sources: SourceRow[] = [];
  for (const [source, medium, campaigns, share] of SOURCES) {
    for (const campaign of campaigns) {
      const v = Math.round((visitors * share) / campaigns.length);
      const conv = medium === "cpc" ? 0.13 : medium === "organic" ? 0.11 : source === "telegram" ? 0.15 : 0.08;
      const s = Math.round(v * conv * (0.8 + rnd() * 0.4));
      const p = Math.round(s * (medium === "cpc" ? 0.14 : 0.08));
      sources.push({
        source, medium, campaign,
        content: campaign && rnd() > 0.5 ? (rnd() > 0.5 ? "video-a" : "karusel-b") : "",
        term: medium === "cpc" ? (rnd() > 0.5 ? "sotuv trening" : "sotuvchi kursi") : "",
        visitors: v, signups: s, trained: Math.round(s * 0.7), payers: p,
        revenue: p * (medium === "cpc" ? 349_000 : 149_000),
      });
    }
  }

  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth() - 11 + i, 1));
    const growth = i < 6 ? 0 : (i - 5) ** 1.6;
    return { month: d.toISOString().slice(0, 10), mrr: Math.round(growth * 1_150_000), payers: Math.round(growth * 6) };
  });

  const lessons = LESSONS.map((key, i) => {
    const opened = Math.round(signups * 0.8 * 0.82 ** i);
    return { key, opened, quiz_passed: Math.round(opened * 0.74), passed: Math.round(opened * 0.52) };
  });

  return {
    range: { from: from.toISOString(), to: to.toISOString(), model },
    totals: {
      visitors, signups, activeUsers: Math.round(signups * 1.9), trainings,
      avgScore: 68, pageViews: Math.round(visitors * 3.4), revenue, payments: paid + 2,
      payers: paid + 1, totalUsers: signups * 4, companies: 12,
    },
    funnel: { visitors, signedUp: signups, trained, lessonPassed, paid },
    daily,
    sources: sources.sort((a, b) => b.visitors - a.visitors),
    referrers: [
      { referrer: "instagram.com", visitors: Math.round(visitors * 0.14), signups: Math.round(signups * 0.12) },
      { referrer: "t.me", visitors: Math.round(visitors * 0.12), signups: Math.round(signups * 0.2) },
      { referrer: "google.com", visitors: Math.round(visitors * 0.11), signups: Math.round(signups * 0.13) },
      { referrer: "chatgpt.com", visitors: Math.round(visitors * 0.03), signups: Math.round(signups * 0.04) },
    ],
    landings: [
      { path: "/", visitors: Math.round(visitors * 0.58), signups: Math.round(signups * 0.5) },
      { path: "/biznes", visitors: Math.round(visitors * 0.17), signups: Math.round(signups * 0.24) },
      { path: "/tariflar", visitors: Math.round(visitors * 0.09), signups: Math.round(signups * 0.11) },
      { path: "/p/demo", visitors: Math.round(visitors * 0.04), signups: Math.round(signups * 0.03) },
    ],
    devices: [
      { key: "mobile", visitors: Math.round(visitors * 0.71), signups: Math.round(signups * 0.62) },
      { key: "desktop", visitors: Math.round(visitors * 0.26), signups: Math.round(signups * 0.35) },
      { key: "tablet", visitors: Math.round(visitors * 0.03), signups: Math.round(signups * 0.03) },
    ],
    browsers: [
      { key: "Chrome", visitors: Math.round(visitors * 0.62) },
      { key: "Safari", visitors: Math.round(visitors * 0.21) },
      { key: "Yandex", visitors: Math.round(visitors * 0.09) },
      { key: "Samsung", visitors: Math.round(visitors * 0.05) },
    ],
    events: [
      { name: "page_view", count: Math.round(visitors * 3.4), people: visitors },
      { name: "training_started", count: trainings, people: trained },
      { name: "training_completed", count: Math.round(trainings * 0.78), people: Math.round(trained * 0.9) },
      { name: "lesson_opened", count: Math.round(signups * 2.1), people: Math.round(signups * 0.8) },
      { name: "pricing_viewed", count: Math.round(signups * 0.6), people: Math.round(signups * 0.45) },
      { name: "scenario_created", count: Math.round(signups * 0.22), people: Math.round(signups * 0.18) },
      { name: "plan_selected", count: Math.round(paid * 2.3), people: Math.round(paid * 1.8) },
      { name: "portfolio_published", count: Math.round(signups * 0.07), people: Math.round(signups * 0.07) },
    ],
    pages: [
      { path: "/", views: Math.round(visitors * 1.1), people: Math.round(visitors * 0.6) },
      { path: "/home", views: Math.round(signups * 6), people: signups },
      { path: "/trener", views: Math.round(trainings * 1.2), people: trained },
      { path: "/dars", views: Math.round(signups * 2.4), people: Math.round(signups * 0.8) },
      { path: "/ssenariy", views: Math.round(signups * 0.7), people: Math.round(signups * 0.3) },
      { path: "/tariflar", views: Math.round(signups * 0.6), people: Math.round(signups * 0.45) },
      { path: "/reyting", views: Math.round(signups * 0.4), people: Math.round(signups * 0.2) },
      { path: "/muzokaralar", views: Math.round(signups * 0.05), people: Math.round(signups * 0.04) },
    ],
    niches: NICHE_KEYS.map((key, i) => ({
      key,
      trainings: Math.round(trainings * [0.38, 0.27, 0.21, 0.14][i]),
      people: Math.round(trained * [0.4, 0.3, 0.2, 0.1][i]),
      finished: Math.round(trainings * [0.38, 0.27, 0.21, 0.14][i] * 0.78),
      avg_score: [71, 66, 69, 62][i],
    })),
    scenarioNiches: SCENARIO_NICHES.slice(0, 6).map((key, i) => ({
      key, count: Math.round(signups * 0.3 * 0.7 ** i), people: Math.round(signups * 0.22 * 0.7 ** i),
    })),
    personas: [
      { key: "qimmatchi", trainings: Math.round(trainings * 0.34), avg_score: 64 },
      { key: "shubhali", trainings: Math.round(trainings * 0.26), avg_score: 69 },
      { key: "shoshqaloq", trainings: Math.round(trainings * 0.22), avg_score: 73 },
      { key: "bilagon", trainings: Math.round(trainings * 0.18), avg_score: 58 },
    ],
    lessons,
    revenue: {
      byPlan: PLANS.map(([key, price, share]) => ({
        key, revenue: Math.round(revenue * share), payments: Math.max(1, Math.round((revenue * share) / price)),
        payers: Math.max(1, Math.round((revenue * share) / price)),
      })),
      bySource: [
        { key: "google", medium: "cpc", revenue: Math.round(revenue * 0.34), payments: Math.round(paid * 0.3) },
        { key: "instagram", medium: "paid_social", revenue: Math.round(revenue * 0.27), payments: Math.round(paid * 0.32) },
        { key: "telegram", medium: "social", revenue: Math.round(revenue * 0.21), payments: Math.round(paid * 0.24) },
        { key: "direct", medium: "(none)", revenue: Math.round(revenue * 0.18), payments: Math.round(paid * 0.14) },
      ],
      byNiche: NICHE_KEYS.map((key, i) => ({ key, revenue: Math.round(revenue * [0.42, 0.25, 0.2, 0.13][i]), payments: Math.round(paid * [0.4, 0.3, 0.2, 0.1][i]) })),
      byProvider: [
        { key: "payme", revenue: Math.round(revenue * 0.48), payments: Math.round(paid * 0.5) },
        { key: "click", revenue: Math.round(revenue * 0.31), payments: Math.round(paid * 0.4) },
        { key: "bank", revenue: Math.round(revenue * 0.21), payments: 1 },
      ],
      byCompany: [
        { key: "Grano", revenue: 2_500_000, payments: 1 },
        { key: "Sof Metal", revenue: 1_200_000, payments: 1 },
      ],
      mrr: months,
    },
    retention: Array.from({ length: 8 }, (_, i) => {
      const d = new Date(to.getTime() - (8 - i) * 7 * 86_400_000);
      const size = 40 + Math.round(rnd() * 30);
      const avail = 8 - i;
      return {
        week: d.toISOString().slice(0, 10),
        size,
        weeks: Array.from({ length: avail }, (_, k) => Math.round(size * (k === 0 ? 1 : 0.55 * 0.82 ** (k - 1)))),
      };
    }),
  };
}

const NAMES = ["Aziz Karimov", "Dilnoza Rahimova", "Jasur Tursunov", "Malika Yusupova", "Sardor Aliyev", "Nodira Xasanova", "Bekzod Ergashev", "Shahnoza Qodirova"];
const COMPANIES: [string | null, string | null][] = [["Grano", "Savdo-1"], ["Grano", "Savdo-2"], ["Sof Metal", "B2B"], [null, null], ["Unimet", "Diler"], [null, null]];

export function sampleUsers(search: string, limit: number, offset: number): AdminUsersPage {
  const rnd = prng(42);
  const all = Array.from({ length: 64 }, (_, i) => {
    const [company, team] = COMPANIES[i % COMPANIES.length];
    const src = SOURCES[i % SOURCES.length];
    const paid = i % 7 === 0;
    return {
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      name: NAMES[i % NAMES.length],
      email: `demo${i}@example.com`,
      role: i % 9 === 0 ? "rop" : "menejer",
      company, team,
      createdAt: new Date(Date.now() - i * 1.7 * 86_400_000).toISOString(),
      lastActive: new Date(Date.now() - Math.floor(rnd() * 10) * 86_400_000).toISOString(),
      trainings: Math.floor(rnd() * 40),
      avgScore: 50 + Math.floor(rnd() * 40),
      level: ["stajyor", "menejer", "tajribali", "master"][i % 4],
      xp: Math.floor(rnd() * 5000),
      topNiche: NICHE_KEYS[i % NICHE_KEYS.length],
      revenue: paid ? 349_000 : 0,
      plan: paid ? "profi" : "bepul",
      source: src[0], medium: src[1], campaign: src[2][0] || null,
      lastSource: src[0], lastMedium: src[1],
      hasProduct: i % 3 !== 0,
      spheres: [NICHE_KEYS[i % NICHE_KEYS.length]],
    };
  });
  const q = search.trim().toLowerCase();
  const filtered = q
    ? all.filter((u) => [u.name, u.email, u.company].some((v) => v?.toLowerCase().includes(q)))
    : all;
  return { total: filtered.length, rows: filtered.slice(offset, offset + limit) };
}

export function sampleCompanies(): CompaniesReport {
  return {
    companies: [
      { key: "grano", name: "Grano", members: 14, leads: 2, teams: 2, firstSeen: "2026-11-02T09:00:00Z", trainings30d: 186, activeMembers30d: 11, avgScore: 71, revenue: 7_500_000, source: "instagram" },
      { key: "sof metal", name: "Sof Metal", members: 6, leads: 1, teams: 1, firstSeen: "2026-11-20T09:00:00Z", trainings30d: 42, activeMembers30d: 4, avgScore: 63, revenue: 2_500_000, source: "google" },
      { key: "unimet", name: "Unimet", members: 4, leads: 1, teams: 1, firstSeen: "2026-12-04T09:00:00Z", trainings30d: 9, activeMembers30d: 2, avgScore: 58, revenue: 0, source: "telegram" },
    ],
    teams: [
      { company: "Grano", team: "Savdo-1", members: 8, trainings30d: 120, avg_score: 74 },
      { company: "Grano", team: "Savdo-2", members: 6, trainings30d: 66, avg_score: 67 },
      { company: "Sof Metal", team: "B2B", members: 6, trainings30d: 42, avg_score: 63 },
      { company: "Unimet", team: "Diler", members: 4, trainings30d: 9, avg_score: 58 },
    ],
    completeness: { users: 412, withCompany: 167, withTeam: 98, withProduct: 233, withSpheres: 301, withSource: 389, onboarded: 318 },
  };
}

export function samplePayments(): PaymentRow[] {
  return [
    { id: "p1", paidAt: "2026-12-21T10:00:00Z", plan: "b2b", amountUzs: 2_500_000, provider: "bank", status: "paid", periodStart: "2026-12-21", periodEnd: "2027-01-21", company: "Grano", userName: null, userEmail: null, note: "14 o'rin" },
    { id: "p2", paidAt: "2026-12-19T15:20:00Z", plan: "profi", amountUzs: 349_000, provider: "payme", status: "paid", periodStart: "2026-12-19", periodEnd: "2027-01-19", company: null, userName: "Aziz Karimov", userEmail: "demo0@example.com", note: null },
    { id: "p3", paidAt: "2026-12-17T08:05:00Z", plan: "amaliyot", amountUzs: 149_000, provider: "click", status: "paid", periodStart: "2026-12-17", periodEnd: "2027-01-17", company: null, userName: "Malika Yusupova", userEmail: "demo3@example.com", note: null },
    { id: "p4", paidAt: "2026-12-11T12:40:00Z", plan: "profi", amountUzs: 349_000, provider: "payme", status: "refunded", periodStart: "2026-12-11", periodEnd: "2027-01-11", company: null, userName: "Sardor Aliyev", userEmail: "demo4@example.com", note: "qaytarildi" },
  ];
}

export function sampleAiCosts(from: Date, to: Date): AiCostsReport {
  const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
  const rnd = prng(days * 13);
  const daily = Array.from({ length: days }, (_, i) => ({
    day: new Date(from.getTime() + i * 86_400_000).toISOString().slice(0, 10),
    micros: Math.round((180_000 + rnd() * 120_000) * (1 + i / days)),
  }));
  const total = daily.reduce((s, d) => s + d.micros, 0);
  return {
    totalMicros: total,
    requests: Math.round(total / 120),
    users: Math.round(days * 6.5),
    trainings: Math.round(days * 14),
    byKind: [
      { key: "tts", micros: Math.round(total * 0.46), requests: Math.round(total / 600), input_tokens: 0, output_tokens: 0, audio_seconds: 0, chars: Math.round(total * 0.9) },
      { key: "stt", micros: Math.round(total * 0.31), requests: Math.round(total / 800), input_tokens: 0, output_tokens: 0, audio_seconds: Math.round(total / 900), chars: 0 },
      { key: "persona", micros: Math.round(total * 0.15), requests: Math.round(total / 400), input_tokens: Math.round(total * 9), output_tokens: Math.round(total * 0.4), audio_seconds: 0, chars: 0 },
      { key: "score", micros: Math.round(total * 0.08), requests: Math.round(days * 12), input_tokens: Math.round(total * 3), output_tokens: Math.round(total * 0.3), audio_seconds: 0, chars: 0 },
    ],
    byModel: [
      { key: "aisha / Gulnoza", micros: Math.round(total * 0.46), requests: Math.round(total / 600), avg_latency_ms: 820 },
      { key: "aisha / stt-v1", micros: Math.round(total * 0.31), requests: Math.round(total / 800), avg_latency_ms: 640 },
      { key: "anthropic / claude-haiku-5-5", micros: Math.round(total * 0.15), requests: Math.round(total / 400), avg_latency_ms: 610 },
      { key: "openai / gpt-4o-mini", micros: Math.round(total * 0.08), requests: Math.round(days * 12), avg_latency_ms: 2400 },
    ],
    daily,
  };
}
