/**
 * Ish beruvchi paneli — sof funksiyalar (server va mijoz). Tarmoq yo'q.
 * Ish beruvchi xodimning ballari, mashq soni, faolligi va zaif nuqtasini ko'radi;
 * suhbat matnlari ko'rinmaydi (rozilik sahifasida shunday yozilgan).
 */

import type { FunnelStage, ObjectionType } from "./coach";
import type { TeamRow } from "./types";

export type OrgRole = "owner" | "manager" | "member";

export interface OrgMember {
  id: string;
  name: string;
  email: string | null;
  role: OrgRole;
  teamId: string | null;
  streakDays: number;
  weakObjection: ObjectionType | null;
  level: string;
  xp: number;
  joinedAt: string | null;
  finished: number;
  avg: number;
  best: number | null;
  minutes: number;
  lastActive: string | null;
  funnel: Record<FunnelStage, number>;
  portfolioSlug: string | null;
  sales?: MemberSales | null;
}

export interface MemberSales {
  userId: string;
  deals: number | null;
  customers: number | null;
  period: string;
  attestedAt: string | null;
  attestedCurrent: boolean;
}

/** Hisobot a'zolariga savdo raqamlarini (alohida RPC) qo'shadi. */
export function withSales(members: OrgMember[], sales: MemberSales[]): OrgMember[] {
  const by = new Map(sales.map((s) => [s.userId, s]));
  return members.map((m) => ({ ...m, sales: by.get(m.id) ?? null }));
}

export interface OrgInvite {
  id: string;
  code: string;
  teamId: string | null;
  uses: number;
  maxUses: number;
  expiresAt: string;
}

export interface OrgReport {
  manager: boolean;
  myRole?: OrgRole;
  org: { id: string; name: string; industry?: string | null; size?: string | null; ownerId?: string; createdAt?: string };
  teams?: { id: string; name: string }[];
  members?: OrgMember[];
  daily?: { day: string; finished: number; avg: number | null }[];
  invites?: OrgInvite[];
}

export const ORG_PERIODS = [7, 30, 90] as const;
export type OrgPeriod = (typeof ORG_PERIODS)[number];

export function parsePeriod(raw: string | null): OrgPeriod {
  const n = Number(raw);
  return (ORG_PERIODS as readonly number[]).includes(n) ? (n as OrgPeriod) : 30;
}

const INVITE_ALPHABET = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const INVITE_CODE_RE = /^[A-Za-z0-9]{10,32}$/;

/** Taxmin qilib bo'lmaydigan taklif kodi (crypto.getRandomValues). */
export function newInviteCode(length = 14): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = "";
  for (const b of bytes) out += INVITE_ALPHABET[b % INVITE_ALPHABET.length];
  return out;
}

export function inviteUrl(origin: string, code: string): string {
  return `${origin.replace(/\/$/, "")}/taklif/${code}`;
}

/** SQL xatosi nomini HTTP javobga aylantiradi (ichki matn tashqariga chiqmaydi). */
const ORG_ERRORS: Record<string, number> = {
  already_in_org: 409,
  invalid_name: 400,
  not_manager: 403,
  not_owner: 403,
  invalid_team: 400,
  invalid_role: 400,
  too_many_invites: 429,
  invite_invalid: 404,
  owner_has_members: 409,
  cannot_remove: 400,
  user_not_found: 404,
  no_sales: 400,
  not_member: 404,
  cannot_self_attest: 400,
};

export function orgError(message: string): { code: string; status: number } {
  const code = Object.keys(ORG_ERRORS).find((k) => message.includes(k));
  return code ? { code, status: ORG_ERRORS[code] } : { code: "org_failed", status: 502 };
}

function hoursSince(iso: string | null, now: number): number {
  if (!iso) return 24 * 365;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? Math.max(0, Math.round((now - t) / 3_600_000)) : 24 * 365;
}

/** Hisobot a'zosini mavjud jamoa vidjetlari (TeamRow) shakliga o'tkazadi. */
export function memberToTeamRow(m: OrgMember, target: number, now = Date.now()): TeamRow {
  return {
    name: m.name,
    done: m.finished,
    target,
    avg: m.avg,
    streakDays: m.streakDays,
    lastActiveHours: hoursSince(m.lastActive, now),
    funnel: m.funnel,
    weakObjection: m.weakObjection,
  };
}

/** Mashq qilmayotganlar: davr ichida 0 ta tugatilgan suhbat yoki 7+ kun faolsiz. */
export function inactiveMembers(members: OrgMember[], now = Date.now()): OrgMember[] {
  return members.filter((m) => m.role === "member" && (m.finished === 0 || hoursSince(m.lastActive, now) >= 24 * 7));
}

export function orgTotals(members: OrgMember[]) {
  const trained = members.filter((m) => m.finished > 0);
  const finished = members.reduce((s, m) => s + m.finished, 0);
  const minutes = members.reduce((s, m) => s + m.minutes, 0);
  const avg = trained.length
    ? Math.round(trained.reduce((s, m) => s + m.avg * m.finished, 0) / Math.max(1, finished))
    : 0;
  return { members: members.length, trained: trained.length, finished, minutes, avg };
}
