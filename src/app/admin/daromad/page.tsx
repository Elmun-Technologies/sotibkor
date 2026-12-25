"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getMessages } from "@/i18n";
import {
  PAYMENT_PROVIDERS,
  PAYMENT_STATUSES,
  formatPercent,
  marginSummary,
  microsToUzs,
  revenueSummary,
  type AiCostsReport,
  type PaymentRow,
} from "@/lib/analytics/report";
import { AdminGate, PageHeader, adminFetch, useAdmin } from "@/components/admin/AdminShell";
import { AreaChart, BarList, DataTable, KpiCard, MonthBars, Panel, type Column } from "@/components/admin/charts";
import { fill, money, nicheLabel, planLabel, shortDate } from "@/components/admin/labels";

const t = getMessages().admin;
const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyn", "iyl", "avg", "sen", "okt", "noy", "dek"];

type FormState = {
  plan: string;
  amountUzs: string;
  provider: (typeof PAYMENT_PROVIDERS)[number];
  status: (typeof PAYMENT_STATUSES)[number];
  paidAt: string;
  periodStart: string;
  months: string;
  userEmail: string;
  company: string;
  note: string;
};

const today = () => new Date().toISOString().slice(0, 10);

function PaymentForm({ onSaved }: { onSaved: () => void }) {
  const [form, setForm] = useState<FormState>({
    plan: "profi", amountUzs: "", provider: "manual", status: "paid",
    paidAt: today(), periodStart: today(), months: "1", userEmail: "", company: "", note: "",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const r = await adminFetch<{ id?: string; error?: string }>("/api/admin/payments", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    setBusy(false);
    if (r.state === "ready") {
      setMsg({ ok: true, text: t.revenue.saved });
      setForm((f) => ({ ...f, amountUzs: "", userEmail: "", company: "", note: "" }));
      onSaved();
    } else {
      const code = r.data?.error ?? "default";
      setMsg({ ok: false, text: (t.revenue.errors as Record<string, string>)[code] ?? t.revenue.errors.default });
    }
  };

  const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-foreground/40";
  const label = "flex flex-col gap-1 text-xs text-muted";
  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <label className={label}>
        {t.revenue.form.plan}
        <input className={input} value={form.plan} onChange={(e) => set("plan", e.target.value)} list="admin-plans" required />
        <datalist id="admin-plans">
          {["amaliyot", "profi", "solo", "b2b"].map((p) => <option key={p} value={p} />)}
        </datalist>
      </label>
      <label className={label}>
        {t.revenue.form.amount}
        <input className={input} inputMode="numeric" value={form.amountUzs} onChange={(e) => set("amountUzs", e.target.value)} required />
      </label>
      <label className={label}>
        {t.revenue.form.provider}
        <select className={input} value={form.provider} onChange={(e) => set("provider", e.target.value as FormState["provider"])}>
          {PAYMENT_PROVIDERS.map((p) => <option key={p} value={p}>{t.revenue.providers[p]}</option>)}
        </select>
      </label>
      <label className={label}>
        {t.revenue.form.status}
        <select className={input} value={form.status} onChange={(e) => set("status", e.target.value as FormState["status"])}>
          {PAYMENT_STATUSES.map((s) => <option key={s} value={s}>{t.revenue.statuses[s]}</option>)}
        </select>
      </label>
      <label className={label}>
        {t.revenue.form.userEmail}
        <input className={input} type="email" value={form.userEmail} onChange={(e) => set("userEmail", e.target.value)} />
      </label>
      <label className={label}>
        {t.revenue.form.company}
        <input className={input} value={form.company} onChange={(e) => set("company", e.target.value)} />
      </label>
      <label className={label}>
        {t.revenue.form.paidAt}
        <input className={input} type="date" value={form.paidAt} onChange={(e) => set("paidAt", e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={label}>
          {t.revenue.form.periodStart}
          <input className={input} type="date" value={form.periodStart} onChange={(e) => set("periodStart", e.target.value)} />
        </label>
        <label className={label}>
          {t.revenue.form.months}
          <input className={input} type="number" min={1} max={36} value={form.months} onChange={(e) => set("months", e.target.value)} />
        </label>
      </div>
      <label className={`${label} sm:col-span-2 lg:col-span-3`}>
        {t.revenue.form.note}
        <input className={input} value={form.note} onChange={(e) => set("note", e.target.value)} />
      </label>
      <div className="flex items-end gap-3">
        <button type="submit" disabled={busy} className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background disabled:opacity-50">
          {t.revenue.save}
        </button>
        {msg && <span className={`text-xs ${msg.ok ? "text-[color:var(--accent-text)]" : "text-bad"}`} role="status">{msg.text}</span>}
      </div>
    </form>
  );
}

export default function AdminRevenuePage() {
  const { report, state, reload, range } = useAdmin();
  const [payments, setPayments] = useState<PaymentRow[] | null>(null);
  const [costs, setCosts] = useState<{ costs: AiCostsReport; usdRate: number } | null>(null);

  useEffect(() => {
    let alive = true;
    adminFetch<{ costs: AiCostsReport; usdRate: number }>(`/api/admin/costs?range=${range}`).then((r) => {
      if (alive && r.data?.costs) setCosts(r.data);
    });
    return () => {
      alive = false;
    };
  }, [range]);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    adminFetch<{ payments: PaymentRow[] }>("/api/admin/payments").then((r) => {
      if (alive && r.data?.payments) setPayments(r.data.payments);
    });
    return () => {
      alive = false;
    };
  }, [nonce]);

  const summary = useMemo(() => (report ? revenueSummary(report) : null), [report]);
  const margin = useMemo(
    () => (report && costs ? marginSummary(report.totals.revenue, costs.costs, costs.usdRate) : null),
    [report, costs],
  );
  const kindLabel = (k: string) => (t.revenue.costs.kinds as Record<string, string>)[k] ?? k;
  const usd = (micros: number) => `$${(micros / 1e6).toFixed(2)}`;

  const payCols: Column<PaymentRow>[] = [
    { key: "date", label: t.revenue.col.date, render: (p) => shortDate(p.paidAt), sort: (p) => p.paidAt },
    {
      key: "payer",
      label: t.revenue.col.payer,
      render: (p) => (
        <div>
          <div className="font-medium">{p.userName ?? p.company ?? "—"}</div>
          <div className="text-xs text-muted">{p.userEmail ?? p.note ?? ""}</div>
        </div>
      ),
    },
    { key: "plan", label: t.revenue.col.plan, render: (p) => planLabel(p.plan), sort: (p) => p.plan },
    { key: "amount", label: t.revenue.col.amount, render: (p) => money(p.amountUzs), sort: (p) => p.amountUzs, align: "right" },
    { key: "provider", label: t.revenue.col.provider, render: (p) => (t.revenue.providers as Record<string, string>)[p.provider] ?? p.provider },
    {
      key: "status",
      label: t.revenue.col.status,
      render: (p) => (
        <span className={p.status === "paid" ? "text-[color:var(--accent-text)]" : p.status === "refunded" || p.status === "failed" ? "text-bad" : "text-muted"}>
          {(t.revenue.statuses as Record<string, string>)[p.status] ?? p.status}
        </span>
      ),
    },
    { key: "period", label: t.revenue.col.period, render: (p) => `${shortDate(p.periodStart)} – ${shortDate(p.periodEnd)}` },
  ];

  return (
    <>
      <PageHeader title={t.revenue.title} lead={t.revenue.lead} />
      <AdminGate state={state} onRetry={reload}>
        {report && summary && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard label={t.kpi.revenue} value={money(summary.revenue)} sub={`${summary.payers} ${t.kpi.payers}`} />
              <KpiCard
                label={t.kpi.mrr}
                value={money(summary.mrr)}
                sub={`${formatPercent(summary.mrrGrowth)} ${t.kpi.mrrGrowth}`}
                tone={summary.mrrGrowth !== null && summary.mrrGrowth < 0 ? "bad" : "good"}
                spark={report.revenue.mrr.map((m) => m.mrr)}
              />
              <KpiCard label={t.kpi.arr} value={money(summary.arr)} />
              <KpiCard label={t.kpi.arpu} value={money(summary.arpu)} sub={t.kpi.arpuHint} />
            </div>

            <Panel title={t.revenue.mrrChart}>
              <MonthBars
                rows={report.revenue.mrr.map((m) => ({ label: m.month, value: m.mrr }))}
                format={(n) => money(n)}
                monthLabel={(s) => MONTHS[Number(s.slice(5, 7)) - 1] ?? s}
              />
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title={t.revenue.byPlan}>
                <BarList format={money} empty={t.state.empty} items={report.revenue.byPlan.map((r) => ({ key: r.key, label: planLabel(r.key), value: r.revenue, meta: `${r.payments}×` }))} />
              </Panel>
              <Panel title={`${t.revenue.bySource} · ${t.model[report.range.model]}`}>
                <BarList format={money} empty={t.state.empty} items={report.revenue.bySource.map((r) => ({ key: `${r.key}/${r.medium}`, label: `${r.key}${r.medium ? ` / ${r.medium}` : ""}`, value: r.revenue, meta: `${r.payments}×` }))} />
              </Panel>
              <Panel title={t.revenue.byNiche}>
                <BarList format={money} empty={t.state.empty} items={report.revenue.byNiche.map((r) => ({ key: r.key, label: nicheLabel(r.key), value: r.revenue, meta: `${r.payments}×` }))} />
              </Panel>
              <Panel title={t.revenue.byProvider}>
                <BarList format={money} empty={t.state.empty} items={report.revenue.byProvider.map((r) => ({ key: r.key, label: (t.revenue.providers as Record<string, string>)[r.key] ?? r.key, value: r.revenue, meta: `${r.payments}×` }))} />
              </Panel>
              <Panel title={t.revenue.byCompany} className="lg:col-span-2">
                <BarList format={money} empty={t.state.empty} items={report.revenue.byCompany.map((r) => ({ key: r.key, label: r.key, value: r.revenue, meta: `${r.payments}×` }))} />
              </Panel>
            </div>

            {costs && margin && (
              <Panel title={t.revenue.costs.title} lead={t.revenue.costs.lead}>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  <KpiCard label={t.revenue.costs.cost} value={money(margin.costUzs)} sub={usd(costs.costs.totalMicros)} />
                  <KpiCard label={t.revenue.costs.perTraining} value={money(margin.costPerTrainingUzs)} />
                  <KpiCard label={t.revenue.costs.perUser} value={money(margin.costPerUserUzs)} />
                  <KpiCard
                    label={t.revenue.costs.margin}
                    value={money(margin.grossMarginUzs)}
                    sub={`${formatPercent(margin.grossMarginRate)} · ${t.revenue.costs.marginHint}`}
                    tone={margin.grossMarginUzs < 0 ? "bad" : "good"}
                  />
                </div>
                <div className="mt-5 grid gap-5 lg:grid-cols-3">
                  <div className="lg:col-span-3">
                    <div className="mb-2 text-sm font-medium">{t.revenue.costs.daily}</div>
                    <AreaChart
                      height={160}
                      labels={costs.costs.daily.map((d) => d.day)}
                      values={costs.costs.daily.map((d) => microsToUzs(d.micros, costs.usdRate))}
                      format={money}
                    />
                  </div>
                  <div className="lg:col-span-1">
                    <div className="mb-2 text-sm font-medium">{t.revenue.costs.byKind}</div>
                    <BarList
                      format={money}
                      empty={t.state.empty}
                      items={costs.costs.byKind.map((k) => ({ key: k.key, label: kindLabel(k.key), value: microsToUzs(k.micros, costs.usdRate), meta: `${k.requests}×` }))}
                    />
                  </div>
                  <div className="lg:col-span-2">
                    <div className="mb-2 text-sm font-medium">{t.revenue.costs.byModel}</div>
                    <BarList
                      format={money}
                      empty={t.state.empty}
                      items={costs.costs.byModel.map((m) => ({
                        key: m.key,
                        label: <span className="font-mono text-xs">{m.key}</span>,
                        value: microsToUzs(m.micros, costs.usdRate),
                        meta: m.avg_latency_ms ? `${m.avg_latency_ms} ${t.revenue.costs.ms}` : undefined,
                      }))}
                    />
                  </div>
                </div>
                <p className="mt-4 text-xs text-muted">
                  {fill(t.revenue.costs.rate, { rate: costs.usdRate })}. {t.revenue.costs.aishaNote}
                </p>
              </Panel>
            )}

            <Panel title={t.revenue.add} lead={t.revenue.addLead}>
              <PaymentForm onSaved={() => { setNonce((n) => n + 1); reload(); }} />
            </Panel>

            <Panel title={t.revenue.payments}>
              <DataTable rows={payments ?? []} columns={payCols} rowKey={(p) => p.id} empty={t.state.empty} />
            </Panel>
          </div>
        )}
      </AdminGate>
    </>
  );
}
