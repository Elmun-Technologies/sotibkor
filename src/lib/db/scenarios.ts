/** Sotuvchi ssenariylari (service key, faqat server; egalik user_id bo'yicha). */

import { getSupabase } from "./client";
import { buildScenario, type Scenario } from "@/lib/scenario";

export const MAX_SCENARIOS_PER_USER = 100;

export interface StoredScenario extends Scenario {
  updatedAt: number;
  deleted: boolean;
}

interface Row {
  id: string;
  data: unknown;
  deleted: boolean;
  updated_at: string;
}

export async function listScenarios(userId: string): Promise<StoredScenario[] | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from("scenarios")
    .select("id,data,deleted,updated_at")
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(MAX_SCENARIOS_PER_USER * 2);
  if (error) throw new Error(error.message);
  const out: StoredScenario[] = [];
  for (const r of (data ?? []) as Row[]) {
    const updatedAt = new Date(r.updated_at).getTime();
    if (r.deleted) {
      out.push({ ...(buildScenario({ industry: "—", product: "—" }) as Scenario), id: r.id, updatedAt, deleted: true });
      continue;
    }
    const s = buildScenario(r.data);
    if (s) out.push({ ...s, id: r.id, updatedAt, deleted: false });
  }
  return out;
}

export class ScenarioLimitError extends Error {}

export async function upsertScenario(userId: string, s: Scenario, updatedAt: number): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const { count, error: countErr } = await db
    .from("scenarios")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("deleted", false)
    .neq("id", s.id);
  if (countErr) throw new Error(countErr.message);
  if ((count ?? 0) >= MAX_SCENARIOS_PER_USER) throw new ScenarioLimitError();
  const { id, ...data } = s;
  const { error } = await db.from("scenarios").upsert({
    user_id: userId,
    id,
    data,
    niche_key: s.nicheKey ?? null,
    deleted: false,
    updated_at: new Date(Math.min(updatedAt || Date.now(), Date.now())).toISOString(),
  });
  if (error) throw new Error(error.message);
  return true;
}

export async function markScenarioDeleted(userId: string, id: string): Promise<boolean> {
  const db = getSupabase();
  if (!db) return false;
  const { error } = await db
    .from("scenarios")
    .update({ deleted: true, data: {}, updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("id", id);
  if (error) throw new Error(error.message);
  return true;
}
