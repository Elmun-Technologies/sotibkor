"use client";

/**
 * Admin qobig'i: yon menyu, davr va manba modeli tanlovi, hisobot konteksti.
 * Umumiy hisobot (`/api/admin/analytics`) bir marta olinib, barcha sahifalarga
 * kontekst orqali beriladi — sahifa almashganda qayta so'ralmaydi.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getMessages } from "@/i18n";
import { RANGE_PRESETS, type AnalyticsReport, type AttributionModel, type RangePreset } from "@/lib/analytics/report";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { Tabs } from "./charts";

const t = getMessages().admin;

type LoadState = "loading" | "ready" | "error" | "forbidden" | "unauthorized";

interface AdminCtx {
  range: RangePreset;
  setRange: (r: RangePreset) => void;
  model: AttributionModel;
  setModel: (m: AttributionModel) => void;
  report: AnalyticsReport | null;
  sample: boolean;
  state: LoadState;
  reload: () => void;
}

const Ctx = createContext<AdminCtx | null>(null);

export function useAdmin(): AdminCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAdmin faqat AdminShell ichida");
  return ctx;
}

/** Admin API'dan JSON olish (403/401 holatini ajratadi). */
export async function adminFetch<T>(url: string, init?: RequestInit): Promise<{ state: LoadState; data: T | null; status: number }> {
  try {
    const res = await fetch(url, { cache: "no-store", ...init });
    if (res.status === 403) return { state: "forbidden", data: null, status: 403 };
    if (res.status === 401) return { state: "unauthorized", data: null, status: 401 };
    const data = (await res.json().catch(() => null)) as T | null;
    if (!res.ok) return { state: "error", data, status: res.status };
    return { state: "ready", data, status: res.status };
  } catch {
    return { state: "error", data: null, status: 0 };
  }
}

const NAV: { href: string; key: keyof typeof t.nav; icon: string }[] = [
  { href: "/admin", key: "overview", icon: "M3 12h4l3-8 4 16 3-8h4" },
  { href: "/admin/trafik", key: "traffic", icon: "M4 19V5m0 14h16M8 15l3-4 3 2 5-6" },
  { href: "/admin/talab", key: "demand", icon: "M12 3v18M5 8l7-5 7 5M5 16l7 5 7-5" },
  { href: "/admin/foydalanuvchilar", key: "users", icon: "M16 19c0-2.2-1.8-4-4-4s-4 1.8-4 4M12 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z" },
  { href: "/admin/kompaniyalar", key: "companies", icon: "M4 20V8l8-4 8 4v12M9 20v-5h6v5" },
  { href: "/admin/daromad", key: "revenue", icon: "M12 3v18M16 7.5c0-1.4-1.8-2.5-4-2.5s-4 1.1-4 2.5S9.8 10 12 10s4 1.1 4 2.5S14.2 15 12 15s-4-1.1-4-2.5" },
  { href: "/admin/malumotlar", key: "data", icon: "M4 6c0-1.1 3.6-2 8-2s8 .9 8 2-3.6 2-8 2-8-.9-8-2Zm0 0v12c0 1.1 3.6 2 8 2s8-.9 8-2V6M4 12c0 1.1 3.6 2 8 2s8-.9 8-2" },
  { href: "/admin/sozlamalar", key: "settings", icon: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.8-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.2 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3.2V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.8 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.8h.2a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.6 1.1Z" },
];

const STORE_KEY = "sotibkor_admin_filters";

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [range, setRangeState] = useState<RangePreset>("30d");
  const [model, setModelState] = useState<AttributionModel>("first");
  const [report, setReport] = useState<AnalyticsReport | null>(null);
  const [sample, setSample] = useState(false);
  const [state, setState] = useState<LoadState>("loading");
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) ?? "{}") as { range?: string; model?: string };
      if ((RANGE_PRESETS as readonly string[]).includes(saved.range ?? "")) setRangeState(saved.range as RangePreset);
      if (saved.model === "last") setModelState("last");
    } catch {
      /* e'tiborsiz */
    }
  }, []);

  const persist = (r: RangePreset, m: AttributionModel) => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ range: r, model: m }));
    } catch {
      /* e'tiborsiz */
    }
  };
  const setRange = (r: RangePreset) => {
    setRangeState(r);
    persist(r, model);
  };
  const setModel = (m: AttributionModel) => {
    setModelState(m);
    persist(range, m);
  };

  useEffect(() => {
    let alive = true;
    setState("loading");
    adminFetch<{ sample: boolean; report: AnalyticsReport }>(`/api/admin/analytics?range=${range}&model=${model}`).then((r) => {
      if (!alive) return;
      setState(r.state);
      if (r.data?.report) {
        setReport(r.data.report);
        setSample(!!r.data.sample);
      }
    });
    return () => {
      alive = false;
    };
  }, [range, model, nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);

  return (
    <Ctx.Provider value={{ range, setRange, model, setModel, report, sample, state, reload }}>
      <div className="min-h-screen bg-background text-foreground">
        <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-surface px-4 py-5 lg:flex">
          <Link href="/admin" className="flex items-center gap-2 px-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-[color:var(--accent)] font-display text-sm font-bold text-[#0b0b0d]">S</span>
            <span className="font-display text-base font-semibold tracking-tight">{t.brand}</span>
          </Link>
          <nav className="mt-8 flex flex-col gap-0.5">
            {NAV.map((item) => {
              const active = item.href === "/admin" ? pathname === "/admin" : pathname?.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${
                    active ? "bg-foreground text-background" : "text-muted hover:bg-surface2 hover:text-foreground"
                  }`}
                >
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d={item.icon} />
                  </svg>
                  {t.nav[item.key]}
                </Link>
              );
            })}
          </nav>
          <div className="mt-auto flex items-center justify-between px-2">
            <Link href="/home" className="text-xs text-muted hover:text-foreground">
              ← {t.backToApp}
            </Link>
            <ThemeToggle />
          </div>
        </aside>

        <div className="lg:pl-60">
          <div className="sticky top-0 z-20 border-b border-border bg-background/85 backdrop-blur">
            <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
              <nav className="-mx-1 flex gap-1 overflow-x-auto lg:hidden">
                {NAV.map((item) => (
                  <Link key={item.href} href={item.href} className="whitespace-nowrap rounded-full px-3 py-1 text-xs text-muted hover:text-foreground">
                    {t.nav[item.key]}
                  </Link>
                ))}
              </nav>
              <div className="hidden font-mono text-[11px] uppercase tracking-[0.08em] text-muted lg:block">{t.title}</div>
              <div className="flex flex-wrap items-center gap-2">
                <Tabs
                  value={model}
                  onChange={setModel}
                  options={[
                    { value: "first", label: t.model.first },
                    { value: "last", label: t.model.last },
                  ]}
                />
                <Tabs value={range} onChange={setRange} options={RANGE_PRESETS.map((r) => ({ value: r, label: t.range[r] }))} />
              </div>
            </div>
          </div>
          <main className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6 sm:py-8">
            {sample && (
              <div role="note" className="mb-5 rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
                <span className="font-semibold">{t.sample.title}.</span> <span className="text-muted">{t.sample.desc}</span>
              </div>
            )}
            {children}
          </main>
        </div>
      </div>
    </Ctx.Provider>
  );
}

/** Sahifa holati: yuklanmoqda / ruxsat yo'q / xato. Tayyor bo'lsa children. */
export function AdminGate({ state, onRetry, children }: { state: LoadState; onRetry?: () => void; children: ReactNode }) {
  if (state === "ready") return <>{children}</>;
  if (state === "loading") {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-busy>
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="card h-28 animate-pulse bg-surface2" />
        ))}
        <span className="sr-only">{t.state.loading}</span>
      </div>
    );
  }
  const msg =
    state === "forbidden" ? t.state.forbidden : state === "unauthorized" ? t.state.unauthorized : t.state.error;
  return (
    <div className="card mx-auto max-w-lg p-8 text-center">
      <p className="font-display text-lg font-semibold">{msg}</p>
      {state === "forbidden" && <p className="mt-2 text-sm text-muted">{t.state.forbiddenHint}</p>}
      {state === "unauthorized" && (
        <Link href="/boshlash?next=/admin" className="mt-4 inline-block rounded-full bg-foreground px-5 py-2 text-sm text-background">
          {t.state.signIn}
        </Link>
      )}
      {state === "error" && onRetry && (
        <button type="button" onClick={onRetry} className="mt-4 rounded-full border border-border px-5 py-2 text-sm">
          {t.state.retry}
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-[34px]">{title}</h1>
        {lead && <p className="mt-1 max-w-2xl text-sm text-muted">{lead}</p>}
      </div>
      {action}
    </header>
  );
}
