/**
 * Sozlamalar ombori (server-only): shifrlangan provayder kalitlari va audit.
 *
 * O'qish tartibi: bazadagi qiymat (admin panel) → muhit o'zgaruvchisi (zaxira).
 * Baza ulanmagan, SETTINGS_ENCRYPTION_KEY yo'q yoki o'qishda xato bo'lsa — jimgina
 * env'ga tushamiz, ilova to'xtamaydi. Natija 30 soniya keshlanadi (har so'rovda
 * bazaga bormaymiz — kritik yo'l); admin o'zgartirganda shu jarayonda kesh darrov
 * tozalanadi, boshqa nusxalar uchun ko'pi bilan 30 soniyada yangilanadi.
 */

import { getSupabase } from "@/lib/db/client";
import { decryptSecret, encryptSecret, lastFour, masterSecret } from "./crypto";
import { configDiff, defaultConfig, mergeConfig, type AppConfig, type ConfigError } from "./config";
import {
  SECRET_DEFS,
  SECRET_KEYS,
  type AuditEntry,
  type SecretKey,
  type SecretStatus,
} from "./catalog";

const TTL_MS = 30_000;
/** O'qish xato bo'lsa qisqa kesh — baza tiklanganda tez qaytamiz, lekin har so'rovda urinmaymiz. */
const ERROR_TTL_MS = 5_000;

interface SecretRow {
  name: string;
  ciphertext: string;
  last4: string;
  updated_at: string;
  updated_by_email: string | null;
}

interface Snapshot {
  at: number;
  ttl: number;
  values: Map<SecretKey, string>;
  rows: Map<SecretKey, SecretRow>;
  /** Shifr ochilmagan yozuvlar (asosiy sir almashtirilgan bo'lishi mumkin). */
  broken: Set<SecretKey>;
  /** Paneldagi ish sozlamalari (app_settings "runtime"), tekshirilmagan xom qiymat. */
  config: unknown;
  configMeta: { updatedAt: string; updatedBy: string | null } | null;
}

const CONFIG_KEY = "runtime";

export interface SettingsActor {
  id: string | null;
  email: string | null;
}

let snapshot: Snapshot | null = null;
let inflight: Promise<Snapshot> | null = null;

/** Bazadagi kalitlar ishlatila oladimi (baza + asosiy sir). */
export function secretsStorageReady(): boolean {
  return !!getSupabase() && !!masterSecret();
}

function emptySnapshot(ttl: number): Snapshot {
  return { at: Date.now(), ttl, values: new Map(), rows: new Map(), broken: new Set(), config: null, configMeta: null };
}

async function readSnapshot(): Promise<Snapshot> {
  const db = getSupabase();
  const master = masterSecret();
  if (!db) return emptySnapshot(TTL_MS);
  const [secretsRes, configRes] = await Promise.all([
    master
      ? db.from("app_secrets").select("name, ciphertext, last4, updated_at, updated_by_email")
      : Promise.resolve({ data: [] as SecretRow[], error: null }),
    db.from("app_settings").select("value, updated_at, updated_by_email").eq("key", CONFIG_KEY).maybeSingle(),
  ]);
  const error = secretsRes.error ?? configRes.error;
  if (error) {
    console.error("[settings] sozlamalarni o'qib bo'lmadi:", error.message);
    return emptySnapshot(ERROR_TTL_MS);
  }
  const snap = emptySnapshot(TTL_MS);
  if (configRes.data) {
    snap.config = configRes.data.value;
    snap.configMeta = {
      updatedAt: String(configRes.data.updated_at),
      updatedBy: (configRes.data.updated_by_email as string | null) ?? null,
    };
  }
  if (!master) return snap;
  for (const row of (secretsRes.data ?? []) as SecretRow[]) {
    if (!(SECRET_KEYS as readonly string[]).includes(row.name)) continue;
    const key = row.name as SecretKey;
    snap.rows.set(key, row);
    const value = decryptSecret(key, row.ciphertext, master);
    if (value) snap.values.set(key, value);
    else snap.broken.add(key);
  }
  if (snap.broken.size) {
    console.error(
      `[settings] ${[...snap.broken].join(", ")} shifrini ochib bo'lmadi — SETTINGS_ENCRYPTION_KEY almashganmi? Admin panelda qayta kiriting.`,
    );
  }
  return snap;
}

async function getSnapshot(): Promise<Snapshot> {
  if (snapshot && Date.now() - snapshot.at < snapshot.ttl) return snapshot;
  if (!inflight) {
    inflight = readSnapshot()
      .catch((err) => {
        console.error("[settings] o'qish xatosi:", err instanceof Error ? err.message : err);
        return emptySnapshot(ERROR_TTL_MS);
      })
      .then((s) => {
        snapshot = s;
        inflight = null;
        return s;
      });
  }
  return inflight;
}

/** Shu jarayondagi keshni tozalaydi (admin yozganidan keyin). */
export function invalidateSettingsCache(): void {
  snapshot = null;
}

function envValue(key: SecretKey): string | undefined {
  return process.env[SECRET_DEFS[key].env] || undefined;
}

/** Provayder kaliti: avval baza (admin panel), keyin env. Bo'lmasa undefined. */
export async function getSecret(key: SecretKey): Promise<string | undefined> {
  const snap = await getSnapshot();
  return snap.values.get(key) || envValue(key);
}

/** Barcha kalitlar bir martada (bitta so'rov uchun). */
export async function getSecrets(): Promise<Partial<Record<SecretKey, string>>> {
  const snap = await getSnapshot();
  const out: Partial<Record<SecretKey, string>> = {};
  for (const key of SECRET_KEYS) {
    const v = snap.values.get(key) || envValue(key);
    if (v) out[key] = v;
  }
  return out;
}

/** Admin panel uchun holat: manba va oxirgi 4 belgi. Qiymat qaytarilmaydi. */
export async function secretStatuses(): Promise<SecretStatus[]> {
  const snap = await getSnapshot();
  return SECRET_KEYS.map((key) => {
    const def = SECRET_DEFS[key];
    const row = snap.rows.get(key);
    const dbValue = snap.values.get(key);
    const env = envValue(key);
    return {
      key,
      provider: def.provider,
      env: def.env,
      source: dbValue ? "db" : env ? "env" : "none",
      last4: dbValue ? row?.last4 || lastFour(dbValue) : env ? lastFour(env) : "",
      updatedAt: dbValue ? (row?.updated_at ?? null) : null,
      updatedBy: dbValue ? (row?.updated_by_email ?? null) : null,
    } satisfies SecretStatus;
  });
}

/** Shifr ochilmagan yozuvlar (admin panelda ogohlantirish uchun). */
export async function brokenSecrets(): Promise<SecretKey[]> {
  return [...(await getSnapshot()).broken];
}

export class SettingsStorageUnavailable extends Error {}

/** Kalitni shifrlab saqlaydi (bor bo'lsa almashtiradi) va auditga yozadi. */
export async function saveSecret(key: SecretKey, value: string, actor: SettingsActor): Promise<void> {
  const db = getSupabase();
  const master = masterSecret();
  if (!db || !master) throw new SettingsStorageUnavailable();
  const { error } = await db.from("app_secrets").upsert(
    {
      name: key,
      ciphertext: encryptSecret(key, value, master),
      last4: lastFour(value),
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
      updated_by_email: actor.email,
    },
    { onConflict: "name" },
  );
  if (error) throw new Error(error.message);
  invalidateSettingsCache();
  await writeAudit(actor, "secret_set", key, { last4: lastFour(value) });
}

/** Bazadagi kalitni o'chiradi (env zaxirasi bo'lsa o'sha ishlay boshlaydi). */
export async function deleteSecret(key: SecretKey, actor: SettingsActor): Promise<void> {
  const db = getSupabase();
  if (!db) throw new SettingsStorageUnavailable();
  const { error } = await db.from("app_secrets").delete().eq("name", key);
  if (error) throw new Error(error.message);
  invalidateSettingsCache();
  await writeAudit(actor, "secret_remove", key, {});
}

/** Amaldagi ish sozlamalari: standart (env) ustiga paneldagi qiymat. Noto'g'ri maydon standartda qoladi. */
export async function getAppConfig(): Promise<AppConfig> {
  const snap = await getSnapshot();
  const merged = mergeConfig(snap.config, defaultConfig(), false);
  return merged.ok ? merged.value : defaultConfig();
}

export async function appConfigMeta(): Promise<{ updatedAt: string; updatedBy: string | null } | null> {
  return (await getSnapshot()).configMeta;
}

export class ConfigValidationError extends Error {
  constructor(
    public code: ConfigError,
    public field: string,
  ) {
    super(`${code}: ${field}`);
  }
}

/** Paneldan kelgan o'zgarishni tekshiradi, saqlaydi va farqini auditga yozadi. */
export async function saveAppConfig(input: unknown, actor: SettingsActor): Promise<AppConfig> {
  const db = getSupabase();
  if (!db) throw new SettingsStorageUnavailable();
  const prev = await getAppConfig();
  const merged = mergeConfig(input, prev, true);
  if (!merged.ok) throw new ConfigValidationError(merged.error, merged.field);
  const { error } = await db.from("app_settings").upsert(
    {
      key: CONFIG_KEY,
      value: merged.value,
      updated_at: new Date().toISOString(),
      updated_by: actor.id,
      updated_by_email: actor.email,
    },
    { onConflict: "key" },
  );
  if (error) throw new Error(error.message);
  invalidateSettingsCache();
  const changes = configDiff(prev, merged.value);
  if (changes.length) await writeAudit(actor, "config_set", CONFIG_KEY, { summary: changes.join("; ").slice(0, 900) });
  return merged.value;
}

/** Audit yozuvi. Hech qachon kalit qiymatini o'z ichiga olmaydi — chaqiruvchi faqat xavfsiz maydon beradi. */
export async function writeAudit(
  actor: SettingsActor,
  action: AuditEntry["action"],
  target: string,
  detail: Record<string, unknown>,
): Promise<void> {
  const db = getSupabase();
  if (!db) return;
  const { error } = await db.from("settings_audit").insert({
    actor_id: actor.id,
    actor_email: actor.email,
    action,
    target: target.slice(0, 80),
    detail,
  });
  if (error) console.error("[settings] auditga yozib bo'lmadi:", error.message);
}

export async function listAudit(limit = 50): Promise<AuditEntry[]> {
  const db = getSupabase();
  if (!db) return [];
  const { data, error } = await db
    .from("settings_audit")
    .select("id, created_at, actor_email, action, target, detail")
    .order("created_at", { ascending: false })
    .limit(Math.min(200, Math.max(1, limit)));
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => ({
    id: Number(r.id),
    createdAt: String(r.created_at),
    actorEmail: (r.actor_email as string | null) ?? null,
    action: r.action as AuditEntry["action"],
    target: String(r.target),
    detail: (r.detail as Record<string, unknown>) ?? {},
  }));
}
