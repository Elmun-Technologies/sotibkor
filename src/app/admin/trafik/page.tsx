"use client";

import { useMemo, useState } from "react";
import { getMessages } from "@/i18n";
import {
  formatNumber,
  formatPercent,
  rollupSources,
  type SourceLevel,
  type SourceRollup,
} from "@/lib/analytics/report";
import { AdminGate, PageHeader, useAdmin } from "@/components/admin/AdminShell";
import { BarList, DataTable, Panel, Tabs, type Column } from "@/components/admin/charts";
import { money } from "@/components/admin/labels";

const t = getMessages().admin;
const LEVELS: SourceLevel[] = ["source", "medium", "campaign", "content", "term"];
const NEXT: Partial<Record<SourceLevel, SourceLevel>> = { source: "campaign", medium: "source", campaign: "content", content: "term" };

export default function AdminTrafficPage() {
  const { report, state, reload, model } = useAdmin();
  const [level, setLevel] = useState<SourceLevel>("source");
  const [filter, setFilter] = useState<Partial<Record<SourceLevel, string>>>({});

  const rows = useMemo(() => (report ? rollupSources(report.sources, level, filter) : []), [report, level, filter]);

  const drill = (row: SourceRollup) => {
    const next = NEXT[level];
    if (!next) return;
    const add: Partial<Record<SourceLevel, string>> =
      level === "source" ? (() => {
        const [source, medium] = row.key.split("\u0000");
        return { source, medium };
      })() : { [level]: row.key };
    setFilter((f) => ({ ...f, ...add }));
    setLevel(next);
  };

  const columns: Column<SourceRollup>[] = [
    { key: "name", label: t.traffic.col.name, render: (r) => <span className="font-medium">{r.label}</span>, sort: (r) => r.label },
    { key: "visitors", label: t.traffic.col.visitors, render: (r) => formatNumber(r.visitors), sort: (r) => r.visitors, align: "right" },
    { key: "signups", label: t.traffic.col.signups, render: (r) => formatNumber(r.signups), sort: (r) => r.signups, align: "right" },
    { key: "signupRate", label: t.traffic.col.signupRate, render: (r) => formatPercent(r.signupRate), sort: (r) => r.signupRate ?? -1, align: "right" },
    { key: "trained", label: t.traffic.col.trained, render: (r) => formatNumber(r.trained), sort: (r) => r.trained, align: "right" },
    { key: "payers", label: t.traffic.col.payers, render: (r) => formatNumber(r.payers), sort: (r) => r.payers, align: "right" },
    { key: "payRate", label: t.traffic.col.payRate, render: (r) => formatPercent(r.payRate), sort: (r) => r.payRate ?? -1, align: "right" },
    { key: "revenue", label: t.traffic.col.revenue, render: (r) => money(r.revenue), sort: (r) => r.revenue, align: "right" },
    { key: "rpv", label: t.traffic.col.rpv, render: (r) => money(r.revenuePerVisitor), sort: (r) => r.revenuePerVisitor ?? -1, align: "right" },
  ];

  const filterChips = Object.entries(filter).filter(([, v]) => v !== undefined);

  return (
    <>
      <PageHeader title={t.traffic.title} lead={t.traffic.lead} />
      <AdminGate state={state} onRetry={reload}>
        {report && (
          <div className="flex flex-col gap-5">
            <Panel
              title={`${t.traffic.levels[level]} · ${t.model[model]}`}
              lead={NEXT[level] ? t.traffic.drill : undefined}
              action={
                <Tabs
                  value={level}
                  onChange={(l) => setLevel(l)}
                  options={LEVELS.map((l) => ({ value: l, label: t.traffic.levels[l] }))}
                />
              }
            >
              {filterChips.length > 0 && (
                <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="text-muted">{t.traffic.filtered}:</span>
                  {filterChips.map(([k, v]) => (
                    <span key={k} className="rounded-full bg-[color:var(--accent-soft)] px-2.5 py-1 font-mono">
                      {k}={v || "—"}
                    </span>
                  ))}
                  <button type="button" className="text-muted underline hover:text-foreground" onClick={() => setFilter({})}>
                    {t.traffic.clear}
                  </button>
                </div>
              )}
              <DataTable
                rows={rows}
                columns={columns}
                rowKey={(r) => r.key}
                initialSort={{ key: "visitors", dir: "desc" }}
                empty={t.state.empty}
                onRowClick={NEXT[level] ? drill : undefined}
              />
              <p className="mt-4 rounded-xl bg-surface2 px-3 py-2 font-mono text-[11px] text-muted">
                <span className="font-sans font-medium text-foreground">{t.traffic.utmHelp}: </span>
                {t.traffic.utmHelpText}
              </p>
            </Panel>

            <div className="grid gap-5 lg:grid-cols-2">
              <Panel title={t.traffic.referrers}>
                <BarList
                  empty={t.state.empty}
                  items={report.referrers.map((r) => ({
                    key: r.referrer,
                    label: r.referrer,
                    value: r.visitors,
                    meta: `${formatNumber(r.signups)} ${t.traffic.col.signups.toLowerCase()}`,
                  }))}
                />
              </Panel>
              <Panel title={t.traffic.landings}>
                <BarList
                  empty={t.state.empty}
                  items={report.landings.map((r) => ({
                    key: r.path,
                    label: <span className="font-mono text-xs">{r.path}</span>,
                    value: r.visitors,
                    meta: formatPercent(r.visitors ? Math.round((r.signups / r.visitors) * 1000) / 10 : null),
                  }))}
                />
              </Panel>
              <Panel title={t.traffic.devices}>
                <BarList
                  empty={t.state.empty}
                  items={report.devices.map((r) => ({
                    key: r.key,
                    label: r.key,
                    value: r.visitors,
                    meta: formatPercent(r.visitors ? Math.round((r.signups / r.visitors) * 1000) / 10 : null),
                  }))}
                />
              </Panel>
              <Panel title={t.traffic.browsers}>
                <BarList empty={t.state.empty} items={report.browsers.map((r) => ({ key: r.key, label: r.key, value: r.visitors }))} />
              </Panel>
            </div>
          </div>
        )}
      </AdminGate>
    </>
  );
}
