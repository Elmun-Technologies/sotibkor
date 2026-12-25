"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { getMessages } from "@/i18n";
import {
  biggestDrop,
  formatCompact,
  formatNumber,
  formatPercent,
  funnelSteps,
  rate,
  revenueSummary,
  rollupSources,
} from "@/lib/analytics/report";
import { AdminGate, PageHeader, useAdmin } from "@/components/admin/AdminShell";
import { AreaChart, BarList, FunnelChart, KpiCard, Panel, Tabs } from "@/components/admin/charts";
import { fill, money, nicheLabel } from "@/components/admin/labels";

const t = getMessages().admin;

type Series = "visitors" | "signups" | "trainings" | "revenue";

export default function AdminOverviewPage() {
  const { report, state, reload } = useAdmin();
  const [series, setSeries] = useState<Series>("visitors");

  const derived = useMemo(() => {
    if (!report) return null;
    const steps = funnelSteps(report.funnel);
    return {
      steps,
      drop: biggestDrop(steps),
      revenue: revenueSummary(report),
      sources: rollupSources(report.sources, "source").sort((a, b) => b.visitors - a.visitors).slice(0, 7),
    };
  }, [report]);

  return (
    <>
      <PageHeader title={t.overview.title} lead={t.overview.lead} />
      <AdminGate state={state} onRetry={reload}>
        {report && derived && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <KpiCard
                label={t.kpi.visitors}
                value={formatNumber(report.totals.visitors)}
                sub={t.kpi.visitorsHint}
                spark={report.daily.map((d) => d.visitors)}
              />
              <KpiCard
                label={t.kpi.signups}
                value={formatNumber(report.totals.signups)}
                sub={`${formatPercent(rate(report.funnel.signedUp, report.funnel.visitors))} ${t.kpi.signupRate}`}
                tone="good"
                spark={report.daily.map((d) => d.signups)}
              />
              <KpiCard
                label={t.kpi.trainings}
                value={formatNumber(report.totals.trainings)}
                sub={`${report.totals.avgScore ?? "—"} ${t.kpi.avgScore} · ${formatNumber(report.totals.activeUsers)} ${t.kpi.activeUsers.toLowerCase()}`}
                spark={report.daily.map((d) => d.trainings)}
              />
              <KpiCard
                label={t.kpi.revenue}
                value={money(report.totals.revenue)}
                sub={`${formatNumber(report.totals.payers)} ${t.kpi.payers} · ${t.kpi.mrr} ${money(derived.revenue.mrr)}`}
                tone={derived.revenue.mrrGrowth !== null && derived.revenue.mrrGrowth < 0 ? "bad" : "good"}
                spark={report.daily.map((d) => d.revenue)}
              />
            </div>

            <Panel
              title={t.overview.trend}
              action={
                <Tabs
                  value={series}
                  onChange={setSeries}
                  options={(["visitors", "signups", "trainings", "revenue"] as Series[]).map((s) => ({ value: s, label: t.series[s] }))}
                />
              }
            >
              <AreaChart
                labels={report.daily.map((d) => d.day)}
                values={report.daily.map((d) => d[series])}
                format={series === "revenue" ? money : formatNumber}
              />
            </Panel>

            <Panel title={t.overview.funnel} lead={t.overview.funnelLead}>
              <FunnelChart
                steps={derived.steps}
                labels={t.funnel}
                words={{ step: t.funnel.step, overall: t.funnel.overall, dropped: t.funnel.dropped }}
              />
              {derived.drop && derived.drop.dropped > 0 && (
                <p className="mt-5 rounded-xl border border-bad/25 bg-bad/5 px-4 py-3 text-sm">
                  <span className="font-semibold">{t.overview.bottleneck}: </span>
                  {fill(t.overview.bottleneckText, {
                    from: t.funnel[derived.steps[derived.steps.indexOf(derived.drop) - 1].key],
                    to: t.funnel[derived.drop.key],
                    dropped: formatNumber(derived.drop.dropped),
                    rate: formatPercent(derived.drop.stepRate),
                  })}
                </p>
              )}
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel
                title={t.overview.topSources}
                action={<Link href="/admin/trafik" className="text-sm text-muted hover:text-foreground">{t.overview.seeAll} →</Link>}
              >
                <BarList
                  empty={t.state.empty}
                  items={derived.sources.map((s) => ({
                    key: s.key,
                    label: s.label,
                    value: s.visitors,
                    meta: `${formatPercent(s.signupRate)} · ${formatCompact(s.revenue, t.units)}`,
                  }))}
                />
              </Panel>
              <Panel
                title={t.overview.topNiches}
                action={<Link href="/admin/talab" className="text-sm text-muted hover:text-foreground">{t.overview.seeAll} →</Link>}
              >
                <BarList
                  empty={t.state.empty}
                  items={report.niches.slice(0, 7).map((n) => ({
                    key: n.key,
                    label: nicheLabel(n.key),
                    value: n.trainings,
                    meta: n.avg_score !== null ? `${n.avg_score} ${t.kpi.avgScore}` : undefined,
                  }))}
                />
              </Panel>
            </div>
          </div>
        )}
      </AdminGate>
    </>
  );
}
