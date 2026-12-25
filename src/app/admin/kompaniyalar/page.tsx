"use client";

import { getMessages } from "@/i18n";
import { formatNumber, type CompanyRow, type TeamRow } from "@/lib/analytics/report";
import { AdminGate, PageHeader } from "@/components/admin/AdminShell";
import { useCompanies } from "@/components/admin/useCompanies";
import { DataTable, KpiCard, Panel, type Column } from "@/components/admin/charts";
import { money, shortDate } from "@/components/admin/labels";

const t = getMessages().admin;

export default function AdminCompaniesPage() {
  const { state, data, reload } = useCompanies();

  const cols: Column<CompanyRow>[] = [
    { key: "name", label: t.companies.col.name, render: (c) => <span className="font-medium">{c.name}</span>, sort: (c) => c.name },
    { key: "members", label: t.companies.col.members, render: (c) => formatNumber(c.members), sort: (c) => c.members, align: "right" },
    { key: "leads", label: t.companies.col.leads, render: (c) => formatNumber(c.leads), sort: (c) => c.leads, align: "right" },
    { key: "teams", label: t.companies.col.teams, render: (c) => formatNumber(c.teams), sort: (c) => c.teams, align: "right" },
    { key: "active", label: t.companies.col.active, render: (c) => `${formatNumber(c.activeMembers30d)} / ${formatNumber(c.members)}`, sort: (c) => c.activeMembers30d, align: "right" },
    { key: "trainings", label: t.companies.col.trainings, render: (c) => formatNumber(c.trainings30d), sort: (c) => c.trainings30d, align: "right" },
    { key: "score", label: t.companies.col.avgScore, render: (c) => c.avgScore ?? "—", sort: (c) => c.avgScore ?? -1, align: "right" },
    { key: "revenue", label: t.companies.col.revenue, render: (c) => money(c.revenue), sort: (c) => c.revenue, align: "right" },
    { key: "source", label: t.companies.col.source, render: (c) => <span className="font-mono text-xs">{c.source ?? "—"}</span>, sort: (c) => c.source ?? "" },
    { key: "since", label: t.companies.col.since, render: (c) => shortDate(c.firstSeen), sort: (c) => c.firstSeen, align: "right" },
  ];

  const teamCols: Column<TeamRow>[] = [
    { key: "company", label: t.companies.col.company, render: (r) => r.company, sort: (r) => r.company },
    { key: "team", label: t.companies.col.team, render: (r) => <span className="font-medium">{r.team}</span>, sort: (r) => r.team },
    { key: "members", label: t.companies.col.members, render: (r) => formatNumber(r.members), sort: (r) => r.members, align: "right" },
    { key: "trainings", label: t.companies.col.trainings, render: (r) => formatNumber(r.trainings30d), sort: (r) => r.trainings30d, align: "right" },
    { key: "score", label: t.companies.col.avgScore, render: (r) => r.avg_score ?? "—", sort: (r) => r.avg_score ?? -1, align: "right" },
  ];

  return (
    <>
      <PageHeader title={t.companies.title} lead={t.companies.lead} />
      <AdminGate state={state} onRetry={reload}>
        {data && (
          <div className="flex flex-col gap-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <KpiCard label={t.kpi.companies} value={formatNumber(data.companies.length)} />
              <KpiCard label={t.companies.teams} value={formatNumber(data.teams.length)} />
              <KpiCard label={t.kpi.revenue} value={money(data.companies.reduce((s, c) => s + c.revenue, 0))} />
            </div>
            <Panel>
              <DataTable rows={data.companies} columns={cols} rowKey={(c) => c.key} initialSort={{ key: "members", dir: "desc" }} empty={t.state.empty} />
            </Panel>
            <Panel title={t.companies.teams}>
              <DataTable rows={data.teams} columns={teamCols} rowKey={(r) => `${r.company}/${r.team}`} initialSort={{ key: "members", dir: "desc" }} empty={t.state.empty} />
            </Panel>
          </div>
        )}
      </AdminGate>
    </>
  );
}
