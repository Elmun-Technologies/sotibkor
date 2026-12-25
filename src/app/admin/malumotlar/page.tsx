"use client";

import { getMessages } from "@/i18n";
import { EVENTS } from "@/lib/analytics/events";
import { formatPercent, rate } from "@/lib/analytics/report";
import { AdminGate, PageHeader } from "@/components/admin/AdminShell";
import { useCompanies } from "@/components/admin/useCompanies";
import { BarList, Panel } from "@/components/admin/charts";
import { eventLabel } from "@/components/admin/labels";

const t = getMessages().admin;
const FIELDS = ["withSource", "withCompany", "withTeam", "withProduct", "withSpheres", "onboarded"] as const;

export default function AdminDataPage() {
  const { state, data, reload } = useCompanies();

  return (
    <>
      <PageHeader title={t.data.title} lead={t.data.lead} />
      <div className="flex flex-col gap-5">
        <Panel title={t.data.completeness} lead={t.data.completenessLead}>
          <AdminGate state={state} onRetry={reload}>
            {data && (
              <BarList
                max={100}
                format={(n) => formatPercent(n)}
                items={FIELDS.map((f) => ({
                  key: f,
                  label: t.data.fields[f],
                  value: rate(data.completeness[f], data.completeness.users) ?? 0,
                  meta: `${data.completeness[f]} / ${data.completeness.users}`,
                }))}
              />
            )}
          </AdminGate>
        </Panel>

        <div className="grid gap-4 md:grid-cols-2">
          {t.data.entities.map((e) => (
            <section key={e.name} className="card p-5">
              <h2 className="font-display text-lg font-semibold">{e.name}</h2>
              <p className="mt-1 text-sm text-muted">{e.how}</p>
              <p className="mt-3 font-mono text-[11px] leading-relaxed text-faint">{e.fields}</p>
            </section>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <Panel title={t.data.eventsTitle}>
            <ul className="divide-y divide-border text-sm">
              {Object.entries(EVENTS).map(([name, props]) => (
                <li key={name} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                  <span>{eventLabel(name)}</span>
                  <span className="font-mono text-[11px] text-faint">
                    {name}
                    {props.length ? ` · ${props.join(", ")}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title={t.data.privacy}>
            <ul className="list-disc space-y-2 pl-5 text-sm text-muted">
              {t.data.privacyItems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </>
  );
}
