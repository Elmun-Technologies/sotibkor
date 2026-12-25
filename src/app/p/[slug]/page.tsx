/**
 * /p/<slug> — sotuvchining ochiq portfoliosi (ish beruvchi uchun).
 * Server component: ma'lumot service key bilan o'qiladi, faqat is_public = true.
 * Qidiruv tizimlariga indekslanmaydi (maxfiylik).
 */

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getMessages } from "@/i18n";
import { CURRICULUM } from "@/lib/curriculum";
import { isPortfolioSlug } from "@/lib/portfolio";
import { getPublicPortfolio } from "@/lib/db/portfolio";

export const dynamic = "force-dynamic";

const t = getMessages();
const P = t.portfolio;
const UNITS = t.dars.units as Record<string, { title: string }>;
const SOHALAR = t.sohalar as Record<string, string>;

export const metadata: Metadata = {
  title: `${P.publicPageTitle} · Sotibkor`,
  robots: { index: false, follow: false },
};

function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-2xl bg-[var(--surface-2,#F5F5F7)] p-4">
      <p className="text-2xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-xs text-muted">{label}</p>
    </div>
  );
}

export default async function PublicPortfolioPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isPortfolioSlug(slug)) notFound();
  const p = await getPublicPortfolio(slug);
  if (!p) notFound();
  const v = p.verified;
  const dash = P.noData;
  const verifiedUnits = new Set(v.verifiedUnits ?? []);
  const levels = CURRICULUM.filter((u) => p.courseLevels.includes(u.id) || verifiedUnits.has(u.id));
  const att = p.salesAttestation;

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted">{P.publicPageTitle}</p>
      <h1 className="display mt-2 text-5xl">{p.displayName || dash}</h1>
      {(p.headline || p.city) && (
        <p className="mt-2 text-lg text-muted">{[p.headline, p.city].filter(Boolean).join(" · ")}</p>
      )}

      <section className="card mt-8 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xl font-semibold">{P.verifiedTitle}</h2>
          <span className="rounded-full bg-[var(--accent-soft,#DDF9E9)] px-3 py-1 text-xs font-semibold">✓ {P.verifiedBadge}</span>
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
          <p className="mt-4 text-sm">
            <span className="text-muted">{P.sohas}: </span>
            {v.sohas.map((s) => SOHALAR[s] ?? s).join(", ")}
          </p>
        )}
        {v.topStrengths.length > 0 && (
          <p className="mt-2 text-sm">
            <span className="text-muted">{P.strengths}: </span>
            {v.topStrengths.join("; ")}
          </p>
        )}
      </section>

      {levels.length > 0 && (
        <section className="card mt-6 p-6">
          <h2 className="text-xl font-semibold">{P.courseTitle}</h2>
          <ul className="mt-3 flex flex-col gap-2">
            {levels.map((u) => {
              const ok = verifiedUnits.has(u.id);
              return (
                <li key={u.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className={`rounded-full px-3 py-1 ${ok ? "bg-[var(--accent-soft,#DDF9E9)] font-medium" : "border border-border"}`}>
                    {ok ? "✓ " : ""}
                    {UNITS[u.id]?.title ?? u.id}
                  </span>
                  <span className="text-xs text-muted">{ok ? P.unitVerified : P.unitSelf}</span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {(p.sales.deals !== null || p.sales.customers !== null || p.sales.products) && (
        <section className="card mt-6 p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold">{P.salesTitle}</h2>
            {att && (
              <span className="rounded-full bg-[var(--accent-soft,#DDF9E9)] px-3 py-1 text-xs font-semibold">
                ✓ {P.attestedBy.replace("{org}", att.orgName).replace("{date}", att.attestedAt.slice(0, 10))}
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">{att ? P.attestedHint : P.selfReported}</p>
          <div className="mt-4 grid grid-cols-2 gap-3">
            <Stat label={P.deals} value={p.sales.deals ?? dash} />
            <Stat label={P.customers} value={p.sales.customers ?? dash} />
          </div>
          {(p.sales.period || p.sales.products) && (
            <p className="mt-3 text-sm">{[p.sales.products, p.sales.period].filter(Boolean).join(" · ")}</p>
          )}
        </section>
      )}

      <p className="mt-10 text-xs text-muted">
        {P.updated}: {p.updatedAt.slice(0, 10)} · {P.poweredBy}
      </p>
    </main>
  );
}
