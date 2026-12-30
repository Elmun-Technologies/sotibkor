"use client";

import { getMessages } from "@/i18n";
import type { AuditEntry } from "@/lib/settings/catalog";
import { DataTable, Panel, type Column } from "@/components/admin/charts";

const t = getMessages().admin.settings;

function when(iso: string): string {
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return "—";
  return d.toLocaleString("uz-UZ", { dateStyle: "short", timeStyle: "short" });
}

function detailText(e: AuditEntry): string {
  const d = e.detail ?? {};
  const parts: string[] = [];
  if (typeof d.last4 === "string" && d.last4) parts.push(`••••${d.last4}`);
  if (typeof d.ok === "boolean") parts.push(d.ok ? "ok" : String(d.error ?? "xato"));
  if (typeof d.latencyMs === "number") parts.push(`${d.latencyMs} ms`);
  if (typeof d.summary === "string") parts.push(d.summary);
  return parts.join(" · ") || "—";
}

export function AuditPanel({ entries }: { entries: AuditEntry[] }) {
  const columns: Column<AuditEntry>[] = [
    { key: "when", label: t.audit.when, render: (e) => when(e.createdAt), sort: (e) => e.createdAt },
    { key: "who", label: t.audit.who, render: (e) => e.actorEmail ?? "—" },
    { key: "action", label: t.audit.action, render: (e) => t.audit.actions[e.action] ?? e.action },
    {
      key: "target",
      label: t.audit.target,
      render: (e) => (t.secrets.names as Record<string, string>)[e.target] ?? e.target,
    },
    { key: "detail", label: t.audit.detail, render: (e) => <span className="font-mono text-xs">{detailText(e)}</span> },
  ];
  return (
    <Panel title={t.audit.title} lead={t.audit.lead}>
      <DataTable
        rows={entries}
        columns={columns}
        rowKey={(e) => String(e.id)}
        initialSort={{ key: "when", dir: "desc" }}
        empty={t.audit.empty}
      />
    </Panel>
  );
}
