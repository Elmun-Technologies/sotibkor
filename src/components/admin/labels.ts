/** Admin jadvallari uchun kalit → o'qiladigan nom (i18n va ma'lumotlar fayllaridan). */

import { getMessages } from "@/i18n";
import { NICHES } from "@/lib/scenario";
import { formatCompact } from "@/lib/analytics/report";

const m = getMessages();
const t = m.admin;

const nicheTitles = new Map(NICHES.map((n) => [n.key, n.title]));

export function nicheLabel(key: string): string {
  return (m.sohalar as Record<string, string>)[key] ?? nicheTitles.get(key) ?? key;
}

export function personaLabel(key: string): string {
  return (m.personalar as Record<string, string>)[key] ?? key;
}

export function lessonLabel(key: string): string {
  const lessons = m.dars.lessons as Record<string, { title: string }>;
  return lessons[key]?.title ?? key;
}

export function planLabel(key: string): string {
  const plans = m.tariflar.plans as Record<string, { name: string }>;
  if (key === "b2b") return "B2B";
  return plans[key]?.name ?? key;
}

export function eventLabel(key: string): string {
  return (t.demand.events as Record<string, string>)[key] ?? key;
}

export function roleLabel(key: string): string {
  return (t.users.roles as Record<string, string>)[key] ?? key;
}

export function money(n: number | null | undefined): string {
  return n === null || n === undefined ? "—" : `${formatCompact(n, t.units)} ${t.units.som}`;
}

export function shortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return `${String(d.getUTCDate()).padStart(2, "0")}.${String(d.getUTCMonth() + 1).padStart(2, "0")}.${d.getUTCFullYear()}`;
}

export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(vars[k] ?? ""));
}
