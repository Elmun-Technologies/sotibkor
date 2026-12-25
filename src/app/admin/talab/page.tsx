"use client";

import { useMemo } from "react";
import { getMessages } from "@/i18n";
import { demandSplit, formatNumber, formatPercent, rate, type LessonRow, type NicheRow } from "@/lib/analytics/report";
import { EVENTS } from "@/lib/analytics/events";
import { SOHA_KEYS } from "@/lib/content";
import { NICHES } from "@/lib/scenario";
import { CURRICULUM } from "@/lib/curriculum";
import { AdminGate, PageHeader, useAdmin } from "@/components/admin/AdminShell";
import { BarList, DataTable, Panel, type Column } from "@/components/admin/charts";
import { eventLabel, lessonLabel, nicheLabel, personaLabel } from "@/components/admin/labels";

const t = getMessages().admin;
const LESSON_IDS = CURRICULUM.flatMap((u) => u.lessons.map((l) => l.id));

function SplitLists({ high, low, label }: { high: { key: string; value: number }[]; low: { key: string; value: number }[]; label: (k: string) => string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-[color:var(--accent-text)]">{t.demand.high}</div>
        <BarList empty={t.state.empty} items={high.map((d) => ({ key: d.key, label: label(d.key), value: d.value }))} />
      </div>
      <div>
        <div className="mb-2 font-mono text-[11px] uppercase tracking-[0.08em] text-bad">{t.demand.low}</div>
        <ul className="flex flex-wrap gap-1.5">
          {low.map((d) => (
            <li key={d.key} className="rounded-full border border-border px-2.5 py-1 text-xs">
              {label(d.key)} <span className="font-mono text-muted">{formatNumber(d.value)}</span>
            </li>
          ))}
          {!low.length && <li className="text-sm text-muted">—</li>}
        </ul>
      </div>
    </div>
  );
}

export default function AdminDemandPage() {
  const { report, state, reload } = useAdmin();

  const d = useMemo(() => {
    if (!report) return null;
    return {
      features: demandSplit(
        report.events.filter((e) => e.name !== "page_view").map((e) => ({ key: e.name, value: e.people })),
        Object.keys(EVENTS).filter((k) => k !== "page_view"),
      ),
      niches: demandSplit(report.niches.map((n) => ({ key: n.key, value: n.trainings })), SOHA_KEYS),
      scenario: demandSplit(report.scenarioNiches.map((n) => ({ key: n.key, value: n.people })), NICHES.map((n) => n.key)),
    };
  }, [report]);

  const nicheCols: Column<NicheRow>[] = [
    { key: "name", label: t.demand.col.name, render: (r) => nicheLabel(r.key), sort: (r) => nicheLabel(r.key) },
    { key: "trainings", label: t.demand.col.trainings, render: (r) => formatNumber(r.trainings), sort: (r) => r.trainings, align: "right" },
    { key: "people", label: t.demand.col.people, render: (r) => formatNumber(r.people), sort: (r) => r.people, align: "right" },
    { key: "finished", label: t.demand.col.finished, render: (r) => formatPercent(rate(r.finished, r.trainings)), sort: (r) => rate(r.finished, r.trainings) ?? -1, align: "right" },
    { key: "avg", label: t.demand.col.avgScore, render: (r) => r.avg_score ?? "—", sort: (r) => r.avg_score ?? -1, align: "right" },
  ];

  const lessonRows: LessonRow[] = useMemo(() => {
    if (!report) return [];
    const byKey = new Map(report.lessons.map((l) => [l.key, l]));
    return LESSON_IDS.map((id) => byKey.get(id) ?? { key: id, opened: 0, quiz_passed: 0, passed: 0 });
  }, [report]);

  const lessonCols: Column<LessonRow>[] = [
    { key: "name", label: t.demand.col.name, render: (r) => lessonLabel(r.key) },
    { key: "opened", label: t.demand.col.opened, render: (r) => formatNumber(r.opened), sort: (r) => r.opened, align: "right" },
    { key: "quiz", label: t.demand.col.quiz, render: (r) => formatNumber(r.quiz_passed), sort: (r) => r.quiz_passed, align: "right" },
    { key: "passed", label: t.demand.col.passed, render: (r) => formatNumber(r.passed), sort: (r) => r.passed, align: "right" },
    {
      key: "rate",
      label: t.demand.col.passRate,
      render: (r) => {
        const v = rate(r.passed, r.opened);
        return <span className={v !== null && v < 40 ? "text-bad" : ""}>{formatPercent(v)}</span>;
      },
      sort: (r) => rate(r.passed, r.opened) ?? -1,
      align: "right",
    },
  ];

  return (
    <>
      <PageHeader title={t.demand.title} lead={t.demand.lead} />
      <AdminGate state={state} onRetry={reload}>
        {report && d && (
          <div className="flex flex-col gap-5">
            <Panel title={t.demand.features}>
              <SplitLists high={d.features.top} low={d.features.low} label={eventLabel} />
            </Panel>

            <Panel title={t.demand.niches}>
              <SplitLists high={d.niches.top} low={d.niches.low} label={nicheLabel} />
              <div className="mt-5">
                <DataTable rows={report.niches} columns={nicheCols} rowKey={(r) => r.key} initialSort={{ key: "trainings", dir: "desc" }} empty={t.state.empty} />
              </div>
            </Panel>

            <Panel title={t.demand.scenarioNiches}>
              <SplitLists high={d.scenario.top} low={d.scenario.low.slice(0, 40)} label={nicheLabel} />
            </Panel>

            <Panel title={t.demand.lessons}>
              <DataTable rows={lessonRows} columns={lessonCols} rowKey={(r) => r.key} empty={t.state.empty} />
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title={t.demand.personas}>
                <BarList
                  empty={t.state.empty}
                  items={report.personas.map((p) => ({
                    key: p.key,
                    label: personaLabel(p.key),
                    value: p.trainings,
                    meta: p.avg_score !== null ? `${p.avg_score} ${t.kpi.avgScore}` : undefined,
                  }))}
                />
              </Panel>
              <Panel title={t.demand.pages}>
                <BarList
                  empty={t.state.empty}
                  items={report.pages.slice(0, 15).map((p) => ({
                    key: p.path,
                    label: <span className="font-mono text-xs">{p.path}</span>,
                    value: p.views,
                    meta: `${formatNumber(p.people)} ${t.units.people}`,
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
