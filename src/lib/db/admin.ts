/** Admin panel uchun o'qish/yozish (service key, faqat server). */

import { getSupabase } from "./client";
import type {
  AdminUsersPage,
  AiCostsReport,
  AnalyticsReport,
  AttributionModel,
  CompaniesReport,
  PaymentInput,
  PaymentRow,
} from "@/lib/analytics/report";

export async function getAnalyticsReport(from: Date, to: Date, model: AttributionModel): Promise<AnalyticsReport | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc("admin_analytics", {
    p_from: from.toISOString(),
    p_to: to.toISOString(),
    p_model: model,
  });
  if (error) throw new Error(error.message);
  return data as AnalyticsReport;
}

export async function getAiCosts(from: Date, to: Date): Promise<AiCostsReport | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc("admin_ai_costs", { p_from: from.toISOString(), p_to: to.toISOString() });
  if (error) throw new Error(error.message);
  return data as AiCostsReport;
}

export async function getAdminUsers(search: string, limit: number, offset: number): Promise<AdminUsersPage | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc("admin_users", { p_search: search || null, p_limit: limit, p_offset: offset });
  if (error) throw new Error(error.message);
  return data as AdminUsersPage;
}

export async function getCompaniesReport(): Promise<CompaniesReport | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db.rpc("admin_companies");
  if (error) throw new Error(error.message);
  return data as CompaniesReport;
}

interface PaymentDbRow {
  id: string;
  paid_at: string;
  plan: string;
  amount_uzs: number;
  provider: string;
  status: string;
  period_start: string;
  period_end: string;
  company: string | null;
  note: string | null;
  users: { full_name: string | null; email: string | null } | null;
}

export async function listPayments(limit = 100): Promise<PaymentRow[] | null> {
  const db = getSupabase();
  if (!db) return null;
  const { data, error } = await db
    .from("payments")
    .select("id,paid_at,plan,amount_uzs,provider,status,period_start,period_end,company,note,users:user_id(full_name,email)")
    .order("paid_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as PaymentDbRow[]).map((p) => ({
    id: p.id,
    paidAt: p.paid_at,
    plan: p.plan,
    amountUzs: Number(p.amount_uzs),
    provider: p.provider,
    status: p.status,
    periodStart: p.period_start,
    periodEnd: p.period_end,
    company: p.company,
    userName: p.users?.full_name ?? null,
    userEmail: p.users?.email ?? null,
    note: p.note,
  }));
}

export class PaymentUserNotFound extends Error {}

export async function createPayment(input: PaymentInput, createdBy: string): Promise<string | null> {
  const db = getSupabase();
  if (!db) return null;
  let userId: string | null = null;
  if (input.userEmail) {
    const { data, error } = await db.from("users").select("id").ilike("email", input.userEmail.replace(/[%_\\]/g, "\\$&")).maybeSingle<{ id: string }>();
    if (error) throw new Error(error.message);
    if (!data) throw new PaymentUserNotFound(input.userEmail);
    userId = data.id;
  }
  const { data, error } = await db
    .from("payments")
    .insert({
      user_id: userId,
      company: input.company,
      plan: input.plan,
      amount_uzs: input.amountUzs,
      provider: input.provider,
      status: input.status,
      period_start: input.periodStart,
      period_end: input.periodEnd,
      paid_at: `${input.paidAt}T12:00:00+05:00`,
      note: input.note,
      created_by: createdBy,
    })
    .select("id")
    .single<{ id: string }>();
  if (error) throw new Error(error.message);
  return data.id;
}
