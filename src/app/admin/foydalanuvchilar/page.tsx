"use client";

import { useEffect, useMemo, useState } from "react";
import { getMessages } from "@/i18n";
import { formatNumber, retentionMatrix, type AdminUserRow, type AdminUsersPage } from "@/lib/analytics/report";
import { AdminGate, PageHeader, adminFetch, useAdmin } from "@/components/admin/AdminShell";
import { CohortTable, DataTable, KpiCard, Panel, type Column } from "@/components/admin/charts";
import { fill, money, nicheLabel, planLabel, roleLabel, shortDate } from "@/components/admin/labels";

const t = getMessages().admin;

export default function AdminUsersPage() {
  const { report } = useAdmin();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [state, setState] = useState<"loading" | "ready" | "error" | "forbidden" | "unauthorized">("loading");
  const [data, setData] = useState<(AdminUsersPage & { pageSize: number }) | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => {
      setQuery(q.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    let alive = true;
    setState("loading");
    adminFetch<AdminUsersPage & { pageSize: number }>(`/api/admin/users?q=${encodeURIComponent(query)}&page=${page}`).then((r) => {
      if (!alive) return;
      setState(r.state);
      if (r.data) setData(r.data);
    });
    return () => {
      alive = false;
    };
  }, [query, page, nonce]);

  const cohorts = useMemo(() => (report ? retentionMatrix(report.retention) : []), [report]);

  const columns: Column<AdminUserRow>[] = [
    {
      key: "name",
      label: t.users.col.name,
      render: (u) => (
        <div className="min-w-[180px]">
          <div className="font-medium">{u.name ?? "—"}</div>
          <div className="text-xs text-muted">{u.email}</div>
        </div>
      ),
    },
    {
      key: "company",
      label: t.users.col.company,
      render: (u) => (
        <div>
          <div>{u.company ?? "—"}</div>
          {u.team && <div className="text-xs text-muted">{u.team}</div>}
        </div>
      ),
      sort: (u) => u.company ?? "",
    },
    { key: "role", label: t.users.col.role, render: (u) => roleLabel(u.role), sort: (u) => u.role },
    {
      key: "source",
      label: t.users.col.source,
      render: (u) =>
        u.source ? (
          <div className="font-mono text-xs">
            {u.source} / {u.medium}
            {u.campaign && <div className="text-muted">{u.campaign}</div>}
          </div>
        ) : (
          "—"
        ),
      sort: (u) => u.source ?? "",
    },
    { key: "trainings", label: t.users.col.trainings, render: (u) => formatNumber(u.trainings), sort: (u) => u.trainings, align: "right" },
    { key: "score", label: t.users.col.avgScore, render: (u) => u.avgScore ?? "—", sort: (u) => u.avgScore ?? -1, align: "right" },
    { key: "niche", label: t.users.col.niche, render: (u) => (u.topNiche ? nicheLabel(u.topNiche) : "—"), sort: (u) => u.topNiche ?? "" },
    { key: "plan", label: t.users.col.plan, render: (u) => planLabel(u.plan), sort: (u) => u.plan },
    { key: "revenue", label: t.users.col.revenue, render: (u) => money(u.revenue), sort: (u) => u.revenue, align: "right" },
    { key: "created", label: t.users.col.created, render: (u) => shortDate(u.createdAt), sort: (u) => u.createdAt, align: "right" },
    { key: "active", label: t.users.col.active, render: (u) => shortDate(u.lastActive), sort: (u) => u.lastActive ?? "", align: "right" },
  ];

  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <>
      <PageHeader title={t.users.title} lead={t.users.lead} />
      <div className="flex flex-col gap-5">
        {report && (
          <div className="grid gap-4 sm:grid-cols-3">
            <KpiCard label={t.kpi.totalUsers} value={formatNumber(report.totals.totalUsers)} />
            <KpiCard label={t.kpi.signups} value={formatNumber(report.totals.signups)} />
            <KpiCard label={t.kpi.activeUsers} value={formatNumber(report.totals.activeUsers)} sub={t.kpi.activeHint} />
          </div>
        )}
        {cohorts.length > 0 && (
          <Panel title={t.users.retention} lead={t.users.retentionLead}>
            <CohortTable rows={cohorts} weekLabel={t.users.week} sizeLabel={t.users.size} />
          </Panel>
        )}
        <Panel
          title={data ? fill(t.users.total, { n: formatNumber(data.total) }) : t.users.title}
          action={
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder={t.users.search}
              aria-label={t.users.search}
              className="w-64 rounded-full border border-border bg-surface px-4 py-2 text-sm outline-none focus:border-foreground/40"
            />
          }
        >
          <AdminGate state={state} onRetry={() => setNonce((n) => n + 1)}>
            {data && (
              <>
                <DataTable rows={data.rows} columns={columns} rowKey={(u) => u.id} empty={t.state.empty} />
                {pages > 1 && (
                  <div className="mt-4 flex items-center justify-end gap-2 text-sm">
                    <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="rounded-full border border-border px-3 py-1 disabled:opacity-40">
                      {t.users.prev}
                    </button>
                    <span className="font-mono text-xs text-muted">
                      {page} / {pages}
                    </span>
                    <button type="button" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className="rounded-full border border-border px-3 py-1 disabled:opacity-40">
                      {t.users.next}
                    </button>
                  </div>
                )}
              </>
            )}
          </AdminGate>
        </Panel>
      </div>
    </>
  );
}
