"use client";

import { useEffect, useState } from "react";
import { getMessages } from "@/i18n";
import { PageShell, Card, Button, AppLoading } from "@/components/ui";
import { useAuthGate } from "@/lib/useAuthGate";
import { passedUnits } from "@/lib/curriculum";
import type { PublicPortfolio } from "@/lib/portfolio";

const t = getMessages();
const P = t.portfolio;
const SOHALAR = t.sohalar as Record<string, string>;

type Own = PublicPortfolio & { isPublic: boolean };
type State = { kind: "loading" } | { kind: "db" } | { kind: "error" } | { kind: "ok"; data: Own };

const inputCls =
  "w-full rounded-xl border border-border bg-[var(--surface)] px-4 py-3 text-[15px] outline-none transition focus:border-foreground/40";

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-foreground/[.04] p-4">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  );
}

export default function PortfolioPage() {
  const ready = useAuthGate("/portfolio");
  const [state, setState] = useState<State>({ kind: "loading" });
  const [form, setForm] = useState({
    displayName: "",
    headline: "",
    city: "",
    isPublic: false,
    deals: "",
    customers: "",
    period: "",
    products: "",
  });
  const [msg, setMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!ready) return;
    fetch("/api/portfolio")
      .then(async (res) => {
        if (res.status === 503) return setState({ kind: "db" });
        if (!res.ok) return setState({ kind: "error" });
        const data = (await res.json()) as Own;
        setState({ kind: "ok", data });
        setForm({
          displayName: data.displayName,
          headline: data.headline,
          city: data.city,
          isPublic: data.isPublic,
          deals: data.sales.deals?.toString() ?? "",
          customers: data.sales.customers?.toString() ?? "",
          period: data.sales.period,
          products: data.sales.products,
        });
      })
      .catch(() => setState({ kind: "error" }));
  }, [ready]);

  const save = async (regenerateSlug = false) => {
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/portfolio", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: form.displayName,
          headline: form.headline,
          city: form.city,
          isPublic: form.isPublic,
          courseLevels: passedUnits(),
          sales: {
            deals: form.deals,
            customers: form.customers,
            period: form.period,
            products: form.products,
          },
          regenerateSlug,
        }),
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as Own;
      setState({ kind: "ok", data });
      setForm((f) => ({ ...f, displayName: data.displayName, headline: data.headline, city: data.city }));
      setMsg(P.saved);
    } catch {
      setMsg(P.loadError);
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return <AppLoading />;

  if (state.kind === "loading") return <AppLoading />;
  if (state.kind === "db" || state.kind === "error") {
    return (
      <PageShell title={P.title} lead={P.lead}>
        <Card>
          <p>{state.kind === "db" ? P.dbMissing : P.loadError}</p>
        </Card>
      </PageShell>
    );
  }

  const v = state.data.verified;
  const dash = P.noData;
  const link =
    state.data.slug && typeof window !== "undefined"
      ? `${window.location.origin}/p/${state.data.slug}`
      : "";
  const set = (k: keyof typeof form, val: string | boolean) => setForm((f) => ({ ...f, [k]: val }));

  return (
    <PageShell title={P.title} lead={P.lead}>
      <div className="flex flex-col gap-6">
        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-semibold">{P.verifiedTitle}</h2>
            <p className="text-sm text-muted">{P.verifiedHint}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Stat label={P.sessions} value={v.sessions} />
            <Stat label={P.avgScore} value={v.avgScore ?? dash} />
            <Stat label={P.bestScore} value={v.bestScore ?? dash} />
            <Stat label={P.strongSessions} value={v.strongSessions} />
            <Stat label={P.maxLevel} value={v.maxLevel ?? dash} />
            <Stat label={P.last30Days} value={v.last30Days} />
          </div>
          {v.sohas.length > 0 && (
            <p className="text-sm">
              <span className="text-muted">{P.sohas}: </span>
              {v.sohas.map((s) => SOHALAR[s] ?? s).join(", ")}
            </p>
          )}
          <p className="text-sm">
            <span className="text-muted">{P.courseTitle}: </span>
            {passedUnits().length} {P.levelsPassed}
            <span className="text-muted"> · {P.courseHint}</span>
          </p>
        </Card>

        <Card className="flex flex-col gap-4">
          <h2 className="text-xl font-semibold">{P.profileTitle}</h2>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">{P.displayName}</span>
            <input className={inputCls} maxLength={60} value={form.displayName} onChange={(e) => set("displayName", e.target.value)} />
            <span className="text-xs text-muted">{P.displayNameHint}</span>
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.headline}</span>
              <input className={inputCls} maxLength={120} value={form.headline} onChange={(e) => set("headline", e.target.value)} />
              <span className="text-xs text-muted">{P.headlineHint}</span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.city}</span>
              <input className={inputCls} maxLength={60} value={form.city} onChange={(e) => set("city", e.target.value)} />
            </label>
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <div>
            <h2 className="text-xl font-semibold">{P.salesTitle}</h2>
            <p className="text-sm text-muted">{P.salesHint}</p>
            {state.kind === "ok" && state.data.salesAttestation ? (
              <p className="mt-2 text-sm font-medium text-[color:var(--good)]">
                ✓ {P.attestedBy.replace("{org}", state.data.salesAttestation.orgName).replace("{date}", state.data.salesAttestation.attestedAt.slice(0, 10))}
              </p>
            ) : (
              <p className="mt-2 text-xs text-muted">{P.attestOwnHint}</p>
            )}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.deals}</span>
              <input className={inputCls} inputMode="numeric" value={form.deals} onChange={(e) => set("deals", e.target.value.replace(/\D/g, ""))} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.customers}</span>
              <input className={inputCls} inputMode="numeric" value={form.customers} onChange={(e) => set("customers", e.target.value.replace(/\D/g, ""))} />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.period}</span>
              <input className={inputCls} maxLength={40} value={form.period} onChange={(e) => set("period", e.target.value)} />
              <span className="text-xs text-muted">{P.periodHint}</span>
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">{P.products}</span>
              <input className={inputCls} maxLength={120} value={form.products} onChange={(e) => set("products", e.target.value)} />
              <span className="text-xs text-muted">{P.productsHint}</span>
            </label>
          </div>
        </Card>

        <Card className="flex flex-col gap-4">
          <label className="flex items-start gap-3">
            <input type="checkbox" className="mt-1 h-5 w-5" checked={form.isPublic} onChange={(e) => set("isPublic", e.target.checked)} />
            <span>
              <span className="font-medium">{P.public}</span>
              <span className="block text-sm text-muted">{P.publicHint}</span>
            </span>
          </label>
          {state.data.isPublic && link ? (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted">{P.link}:</span>
              <a href={link} target="_blank" rel="noreferrer" className="break-all text-sm font-medium underline">
                {link}
              </a>
              <Button
                variant="ghost"
                onClick={() => {
                  void navigator.clipboard?.writeText(link);
                  setMsg(P.copied);
                }}
              >
                {P.copy}
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted">{P.private}</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button disabled={saving} onClick={() => save(false)}>
              {P.save}
            </Button>
            {state.data.slug && (
              <Button variant="ghost" disabled={saving} onClick={() => save(true)}>
                {P.regenerate}
              </Button>
            )}
          </div>
          {msg && <p className="text-sm">{msg}</p>}
        </Card>
      </div>
    </PageShell>
  );
}
