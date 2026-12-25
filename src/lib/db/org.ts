/** Ish beruvchi paneli RPC'lari (service key, faqat server; actor sessiyadan). */

import { getSupabase } from "./client";
import type { MemberSales, OrgInvite, OrgReport } from "@/lib/org";

async function rpc<T>(fn: string, args: Record<string, unknown>): Promise<T | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc(fn, args);
  if (error) throw new Error(error.message);
  return data as T;
}

export const getOrgReport = (actor: string, from: Date) =>
  rpc<OrgReport | null>("org_report", { p_actor: actor, p_from: from.toISOString() });

export const createOrg = (user: string, name: string, industry: string, size: string) =>
  rpc<string>("org_create", { p_user: user, p_name: name, p_industry: industry || null, p_size: size || null });

export const createInvite = (actor: string, code: string, teamId: string | null, maxUses: number, days: number) =>
  rpc<OrgInvite>("org_invite_create", { p_actor: actor, p_code: code, p_team: teamId, p_max_uses: maxUses, p_days: days });

export const revokeInvite = (actor: string, inviteId: string) =>
  rpc<boolean>("org_invite_revoke", { p_actor: actor, p_invite: inviteId });

export const previewInvite = (code: string) =>
  rpc<{ org: string; team: string | null; industry: string | null } | null>("org_invite_preview", { p_code: code });

export const joinOrg = (user: string, code: string) =>
  rpc<{ org_id: string; already: boolean }>("org_join", { p_user: user, p_code: code });

export const leaveOrg = (user: string) => rpc<boolean>("org_leave", { p_user: user });

export const removeMember = (actor: string, member: string) =>
  rpc<boolean>("org_remove_member", { p_actor: actor, p_member: member });

export const setMemberTeam = (actor: string, member: string, teamId: string | null) =>
  rpc<boolean>("org_set_member_team", { p_actor: actor, p_member: member, p_team: teamId });

export const setMemberRole = (actor: string, member: string, role: "manager" | "member") =>
  rpc<boolean>("org_set_member_role", { p_actor: actor, p_member: member, p_role: role });

export const getMemberSales = (actor: string) => rpc<MemberSales[]>("org_member_sales", { p_actor: actor });

export const attestSales = (actor: string, member: string) =>
  rpc<unknown>("org_attest_sales", { p_actor: actor, p_member: member });

export const revokeAttestation = (actor: string, member: string) =>
  rpc<boolean>("org_attest_revoke", { p_actor: actor, p_member: member });

export const createTeam = (actor: string, name: string) => rpc<string>("org_team_create", { p_actor: actor, p_name: name });
