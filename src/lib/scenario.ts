/**
 * Ssenariy — foydalanuvchi o'zi sozlagan trenajyor: istalgan soha, mahsulot,
 * mijoz, e'tirozlar va maqsad. Tayyor nishalar kutubxonasi (src/data/niches.json)
 * shablon vazifasini bajaradi; menejer undan nusxa olib o'zgartiradi yoki noldan yozadi.
 *
 * Bu modul server va klientda ishlaydi: `buildScenario` — so'rovdan kelgan
 * foydalanuvchi matnini tozalaydi (prompt injection va uzunlik himoyasi),
 * saqlash funksiyalari esa faqat brauzerda (localStorage; Supabase keyinroq).
 */

import nicheData from "@/data/niches.json";
import { isPersonaKey, isSohaKey, type PersonaKey, type SohaKey } from "./content";

export type ScenarioGoal = string;

export interface Scenario {
  id: string;
  /** Ro'yxatda ko'rinadigan nom: "Suv filtri — uy bekasi". */
  title: string;
  /** Soha (erkin matn): "Suv filtrlari". */
  industry: string;
  product: string;
  price: string;
  usp: string;
  /** Mijoz kimligi va vaziyati. */
  customer: string;
  objections: string[];
  /** Muvaffaqiyat nima: "uyga o'lchovga borish". */
  goal: ScenarioGoal;
  /** Xulq-atvor asosi (mavjud personalardan biri). */
  persona: PersonaKey;
  /** Statistika/guruhlash uchun eng yaqin asosiy soha. */
  soha: SohaKey;
  /** Qaysi shablondan olingan (bo'lsa). */
  nicheKey?: string;
  updatedAt?: number;
}

export interface Niche {
  key: string;
  category: string;
  soha: SohaKey;
  title: string;
  product: string;
  price: string;
  usp: string;
  customer: string;
  objections: string[];
  goal: string;
  persona: PersonaKey;
}

export const NICHE_CATEGORIES: Record<string, string> = nicheData.categories;
export const NICHES: Niche[] = (nicheData.niches as Niche[]).filter(
  (n) => isSohaKey(n.soha) && isPersonaKey(n.persona),
);

export const LIMITS = {
  title: 80,
  industry: 80,
  product: 200,
  price: 120,
  usp: 300,
  customer: 300,
  objection: 140,
  objections: 8,
  goal: 160,
} as const;

function clean(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[<>{}`]/g, "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

/**
 * So'rovdan kelgan ssenariyni tozalaydi. Mahsulot yoki soha bo'lmasa — null
 * (ssenariysiz oddiy rejim ishlaydi).
 */
export function buildScenario(input: unknown): Scenario | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const raw = input as Record<string, unknown>;
  const product = clean(raw.product, LIMITS.product);
  const industry = clean(raw.industry, LIMITS.industry);
  if (product.length < 2 || industry.length < 2) return null;
  const objections = Array.isArray(raw.objections)
    ? raw.objections
        .map((o) => clean(o, LIMITS.objection))
        .filter((o) => o.length > 1)
        .slice(0, LIMITS.objections)
    : [];
  return {
    id: clean(raw.id, 64) || "custom",
    title: clean(raw.title, LIMITS.title) || industry,
    industry,
    product,
    price: clean(raw.price, LIMITS.price),
    usp: clean(raw.usp, LIMITS.usp),
    customer: clean(raw.customer, LIMITS.customer),
    objections,
    goal: clean(raw.goal, LIMITS.goal),
    persona: isPersonaKey(raw.persona) ? raw.persona : "yumshoq-lekin-olmaydi",
    soha: isSohaKey(raw.soha) ? raw.soha : "bozor",
    nicheKey: clean(raw.nicheKey, 64) || undefined,
  };
}

/** Persona promptidagi `_ssenariy.md` o'zgaruvchilari ("—" — ma'lumot yo'q). */
export function scenarioPromptVars(s: Scenario): Record<string, string> {
  const dash = (v: string) => v || "—";
  return {
    industry: s.industry,
    product: s.product,
    price: dash(s.price),
    usp: dash(s.usp),
    customer: dash(s.customer),
    objections: s.objections.length ? s.objections.map((o) => `- ${o}`).join("\n") : "—",
    goal: dash(s.goal),
  };
}

/** Baholovchi uchun bir qatorli tavsif (mahsulot + narx + maqsad). */
export function describeScenario(s: Scenario): string {
  const parts = [
    s.product,
    s.price ? `narxi: ${s.price}` : "",
    s.customer ? `mijoz: ${s.customer}` : "",
    s.goal ? `sotuvchining maqsadi: ${s.goal}` : "",
  ].filter(Boolean);
  return `${s.industry} — ${parts.join("; ")}`;
}

/** Shablondan yangi ssenariy (id beriladi, keyin tahrirlanadi). */
export function scenarioFromNiche(n: Niche, id: string): Scenario {
  return {
    id,
    title: `${n.title} — ${n.customer.split(",")[0]}`.slice(0, LIMITS.title),
    industry: n.title,
    product: n.product,
    price: n.price,
    usp: n.usp,
    customer: n.customer,
    objections: [...n.objections],
    goal: n.goal,
    persona: n.persona,
    soha: n.soha,
    nicheKey: n.key,
  };
}

/** Kutubxonadan qidirish: nom, mahsulot va mijoz bo'yicha, kategoriya filtri bilan. */
export function searchNiches(query: string, category?: string): Niche[] {
  const q = query.trim().toLowerCase();
  return NICHES.filter((n) => {
    if (category && n.category !== category) return false;
    if (!q) return true;
    return [n.title, n.product, n.customer].some((f) => f.toLowerCase().includes(q));
  });
}

// ---------------------------------------------------------------------------
// Brauzerda saqlash (localStorage). Supabase ulangach serverga ko'chiriladi.
// ---------------------------------------------------------------------------

const KEY = "sotibkor_scenarios";

export function newScenarioId(): string {
  return `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getScenarios(): Scenario[] {
  if (typeof window === "undefined") return [];
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) || "[]") as unknown;
    if (!Array.isArray(arr)) return [];
    const out: Scenario[] = [];
    for (const x of arr) {
      const s = buildScenario(x);
      if (s) out.push({ ...s, updatedAt: Number((x as Scenario).updatedAt) || 0 });
    }
    return out.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  } catch {
    return [];
  }
}

/** `niche:<key>` — kutubxona sohasidan to'g'ridan-to'g'ri ssenariy (dars yo'li uchun). */
export const NICHE_ID_PREFIX = "niche:";

export function getScenario(id: string): Scenario | null {
  if (id.startsWith(NICHE_ID_PREFIX)) {
    const n = NICHES.find((x) => x.key === id.slice(NICHE_ID_PREFIX.length));
    return n ? scenarioFromNiche(n, id) : null;
  }
  return getScenarios().find((s) => s.id === id) ?? null;
}

const TRACK_KEY = "sotibkor_track_niche";

/** Darslar qaysi sohada o'tilishi (foydalanuvchi tanlovi). Bo'lmasa null — umumiy dars. */
export function getTrackNiche(): Niche | null {
  if (typeof window === "undefined") return null;
  try {
    const key = localStorage.getItem(TRACK_KEY);
    return NICHES.find((n) => n.key === key) ?? null;
  } catch {
    return null;
  }
}

export function setTrackNiche(key: string | null): void {
  if (typeof window === "undefined") return;
  try {
    if (key && NICHES.some((n) => n.key === key)) localStorage.setItem(TRACK_KEY, key);
    else localStorage.removeItem(TRACK_KEY);
  } catch {
    /* e'tiborsiz */
  }
}

export function saveScenario(s: Scenario): Scenario {
  const clean = buildScenario(s);
  if (!clean) throw new Error("Ssenariyda soha va mahsulot bo'lishi kerak.");
  const item = { ...clean, id: s.id, updatedAt: Date.now() };
  if (typeof window !== "undefined") {
    const rest = getScenarios().filter((x) => x.id !== s.id);
    try {
      localStorage.setItem(KEY, JSON.stringify([item, ...rest].slice(0, 100)));
    } catch {
      /* localStorage to'la yoki yo'q */
    }
  }
  return item;
}

export function deleteScenario(id: string): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(KEY, JSON.stringify(getScenarios().filter((s) => s.id !== id)));
  } catch {
    /* e'tiborsiz */
  }
}
