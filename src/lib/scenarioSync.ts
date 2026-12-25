"use client";

/**
 * Ssenariylarni server bilan sinxronlash. localStorage — tezkor kesh va
 * kalitsiz (demo) rejim; server — qurilmalar orasida manba.
 * Qoida: har ssenariy bo'yicha `updatedAt` kattasi yutadi; o'chirish ham
 * vaqt belgisi bilan (tombstone) — boshqa qurilmada ham o'chadi.
 */

import { getScenarios, type Scenario } from "./scenario";

const KEY = "sotibkor_scenarios";
const DELETED_KEY = "sotibkor_scenarios_deleted";

type Remote = Scenario & { updatedAt: number; deleted: boolean };

export interface MergeResult {
  merged: Scenario[];
  toPush: Scenario[];
  toDeleteRemote: string[];
}

/** Sof funksiya (test qilinadi). */
export function mergeScenarios(local: Scenario[], remote: Remote[], tombstones: Record<string, number>): MergeResult {
  const byId = new Map<string, Scenario>();
  const toPush: Scenario[] = [];
  const toDeleteRemote: string[] = [];
  const remoteById = new Map(remote.map((r) => [r.id, r]));

  for (const r of remote) {
    const tomb = tombstones[r.id];
    if (r.deleted) continue;
    if (tomb && tomb >= r.updatedAt) {
      toDeleteRemote.push(r.id);
      continue;
    }
    byId.set(r.id, { ...r });
  }
  for (const l of local) {
    const r = remoteById.get(l.id);
    const lt = l.updatedAt ?? 0;
    if (!r) {
      byId.set(l.id, l);
      toPush.push(l);
    } else if (r.deleted) {
      if (lt > r.updatedAt) {
        byId.set(l.id, l);
        toPush.push(l);
      }
    } else if (lt > r.updatedAt) {
      byId.set(l.id, l);
      toPush.push(l);
    }
  }
  const merged = [...byId.values()].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0));
  return { merged, toPush, toDeleteRemote };
}

function readTombstones(): Record<string, number> {
  try {
    const v = JSON.parse(localStorage.getItem(DELETED_KEY) || "{}") as unknown;
    return v && typeof v === "object" ? (v as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeTombstones(t: Record<string, number>) {
  try {
    localStorage.setItem(DELETED_KEY, JSON.stringify(t));
  } catch {
    /* e'tiborsiz */
  }
}

export function pushScenario(s: Scenario): void {
  void fetch("/api/scenarios", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(s),
  }).catch(() => {});
}

export function pushDelete(id: string): void {
  const t = readTombstones();
  t[id] = Date.now();
  writeTombstones(t);
  void fetch(`/api/scenarios?id=${encodeURIComponent(id)}`, { method: "DELETE" })
    .then((res) => {
      if (res.ok) {
        const left = readTombstones();
        delete left[id];
        writeTombstones(left);
      }
    })
    .catch(() => {});
}

/** Serverdan oladi, birlashtiradi, kerakli yozuvlarni yuboradi. Server bo'lmasa — mahalliy ro'yxat. */
export async function syncScenarios(): Promise<Scenario[]> {
  const local = getScenarios();
  try {
    const res = await fetch("/api/scenarios", { cache: "no-store" });
    if (!res.ok) return local;
    const { scenarios } = (await res.json()) as { scenarios: Remote[] };
    const tomb = readTombstones();
    const { merged, toPush, toDeleteRemote } = mergeScenarios(local, scenarios ?? [], tomb);
    localStorage.setItem(KEY, JSON.stringify(merged.slice(0, 100)));
    toPush.forEach(pushScenario);
    toDeleteRemote.forEach(pushDelete);
    return getScenarios();
  } catch {
    return local;
  }
}
