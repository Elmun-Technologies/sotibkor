"use client";

/**
 * Ish beruvchi paneli: kompaniya yaratish, taklif havolalari, jamoalar,
 * xodimlar ro'yxati va ularning haqiqiy natijalari (/api/org).
 * Baza ulanmagan bo'lsa hech narsa chizmaydi — sahifa demo rejimda qoladi.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { getMessages } from "@/i18n";
import { Button, Card, Eyebrow } from "@/components/ui";
import {
  ORG_PERIODS,
  inactiveMembers,
  inviteUrl,
  orgTotals,
  type OrgMember,
  type OrgPeriod,
  type OrgReport,
} from "@/lib/org";

const t = getMessages();
const o = t.org;
const INPUT =
  "w-full rounded-lg2 border border-border bg-surface2 px-4 py-3 text-[15px] outline-none transition placeholder:text-faint focus:border-foreground/40";

export type OrgState = "loading" | "unavailable" | "none" | "staff" | "manager";

function errorText(code: string | undefined): string {
  const map = o.errors as Record<string, string>;
  return (code && map[code]) || map.generic;
}

async function call(url: string, init?: RequestInit): Promise<{ ok: boolean; data: Record<string, unknown> }> {
  try {
    const res = await fetch(url, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
      cache: "no-store",
    });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    return { ok: res.ok, data };
  } catch {
    return { ok: false, data: {} };
  }
}

function fmtDate(iso: string | null): string {
  if (!iso) return o.never;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? o.never : d.toLocaleDateString("uz-UZ", { day: "numeric", month: "short" });
}

export function OrgPanel({ onChange }: { onChange: (state: OrgState, report: OrgReport | null) => void }) {
  const [state, setState] = useState<OrgState>("loading");
  const [report, setReport] = useState<OrgReport | null>(null);
  const [days, setDays] = useState<OrgPeriod>(30);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (period: OrgPeriod) => {
    const { ok, data } = await call(`/api/org?days=${period}`);
    if (!ok) {
      setState("unavailable");
      onChange("unavailable", null);
      return;
    }
    const r = (data.report as OrgReport | null) ?? null;
    const next: OrgState = !r ? "none" : r.manager ? "manager" : "staff";
    setReport(r);
    setState(next);
    onChange(next, r);
  }, [onChange]);

  useEffect(() => {
    void load(days);
  }, [load, days]);

  const act = async (url: string, init: RequestInit) => {
    setBusy(true);
    setError("");
    const { ok, data } = await call(url, init);
    setBusy(false);
    if (!ok) {
      setError(errorText(data.error as string | undefined));
      return false;
    }
    await load(days);
    return true;
  };

  if (state === "loading" || state === "unavailable") return null;

  if (state === "none") return <CreateOrg busy={busy} error={error} onCreate={(body) => act("/api/org", { method: "POST", body: JSON.stringify(body) })} />;

  if (state === "staff" && report) {
    return (
      <Card className="mb-6 flex flex-col gap-3">
        <h2 className="text-lg font-semibold text-foreground">{o.staffTitle.replace("{org}", report.org.name)}</h2>
        <p className="text-sm text-muted">{o.staffLead}</p>
        {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}
        <div>
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              if (window.confirm(o.leaveConfirm)) void act("/api/org", { method: "DELETE" });
            }}
          >
            {o.leave}
          </Button>
        </div>
      </Card>
    );
  }

  if (!report) return null;
  return <Manager report={report} days={days} setDays={setDays} busy={busy} error={error} act={act} />;
}

function CreateOrg({
  busy,
  error,
  onCreate,
}: {
  busy: boolean;
  error: string;
  onCreate: (b: { name: string; industry: string; size: string }) => Promise<boolean>;
}) {
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [size, setSize] = useState("11-50");
  return (
    <Card className="mb-6 flex flex-col gap-4">
      <div>
        <h2 className="text-lg font-semibold text-foreground">{o.createTitle}</h2>
        <p className="mt-1 text-sm text-muted">{o.createLead}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-sm text-foreground">{o.createName}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={o.createNamePh} maxLength={120} className={INPUT} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm text-foreground">{o.createIndustry}</span>
          <input value={industry} onChange={(e) => setIndustry(e.target.value)} placeholder={o.createIndustryPh} maxLength={80} className={INPUT} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm text-foreground">{o.createSize}</span>
          <select value={size} onChange={(e) => setSize(e.target.value)} className={INPUT}>
            {Object.entries(o.sizes).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </label>
      </div>
      {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}
      <div>
        <Button disabled={busy || name.trim().length < 2} onClick={() => void onCreate({ name, industry, size })}>
          {o.createBtn}
        </Button>
      </div>
    </Card>
  );
}

function Manager({
  report,
  days,
  setDays,
  busy,
  error,
  act,
}: {
  report: OrgReport;
  days: OrgPeriod;
  setDays: (d: OrgPeriod) => void;
  busy: boolean;
  error: string;
  act: (url: string, init: RequestInit) => Promise<boolean>;
}) {
  const members = useMemo(() => report.members ?? [], [report]);
  const teams = report.teams ?? [];
  const totals = useMemo(() => orgTotals(members), [members]);
  const inactive = useMemo(() => inactiveMembers(members), [members]);
  const teamName = (id: string | null) => teams.find((x) => x.id === id)?.name ?? o.inviteNoTeam;
  const isOwnerView = report.myRole === "owner";
  const [inviteTeam, setInviteTeam] = useState("");
  const [newTeam, setNewTeam] = useState("");
  const [copied, setCopied] = useState("");
  const daily = report.daily ?? [];
  const maxDaily = Math.max(1, ...daily.map((d) => d.finished));

  const copy = async (code: string) => {
    try {
      await navigator.clipboard.writeText(inviteUrl(window.location.origin, code));
      setCopied(code);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* clipboard yo'q */
    }
  };

  const kpis: [string, string][] = [
    [o.kpiMembers, String(totals.members)],
    [o.kpiTrained, String(totals.trained)],
    [o.kpiFinished, String(totals.finished)],
    [o.kpiAvg, totals.finished ? String(totals.avg) : "—"],
    [o.kpiMinutes, String(totals.minutes)],
  ];

  return (
    <section className="mb-6 flex flex-col gap-6">
      <Card className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Eyebrow>{report.org.industry || o.createTitle}</Eyebrow>
            <h2 className="mt-1 font-display text-2xl text-foreground">{report.org.name}</h2>
            <p className="mt-1 text-sm text-muted">
              {o.headerLead.replace("{members}", String(totals.members)).replace("{trained}", String(totals.trained))}
            </p>
          </div>
          <div className="flex gap-1 rounded-full border border-border p-1" role="tablist" aria-label={o.period}>
            {ORG_PERIODS.map((d) => (
              <button
                key={d}
                role="tab"
                aria-selected={d === days}
                onClick={() => setDays(d)}
                className={`rounded-full px-3 py-1.5 text-sm transition ${d === days ? "bg-ink text-onink" : "text-muted hover:text-foreground"}`}
              >
                {o.periodDays.replace("{n}", String(d))}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {kpis.map(([label, value]) => (
            <div key={label} className="rounded-lg2 border border-hair p-3">
              <Eyebrow>{label}</Eyebrow>
              <div className="mt-1 font-display text-2xl tabular-nums text-foreground">{value}</div>
            </div>
          ))}
        </div>
        {daily.length > 1 && (
          <div>
            <Eyebrow>{o.dailyTitle}</Eyebrow>
            <div className="mt-2 flex h-20 items-end gap-1" aria-hidden>
              {daily.map((d) => (
                <div
                  key={d.day}
                  title={`${d.day}: ${d.finished}`}
                  className="flex-1 rounded-t bg-accent/70"
                  style={{ height: `${Math.max(4, (d.finished / maxDaily) * 100)}%` }}
                />
              ))}
            </div>
          </div>
        )}
        <p className="text-xs text-faint">{o.privacyNote}</p>
      </Card>

      {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-foreground">{o.inviteTitle}</h3>
          <p className="text-sm text-muted">{o.inviteLead}</p>
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-[160px] flex-1">
              <span className="mb-1.5 block text-sm text-foreground">{o.inviteTeam}</span>
              <select value={inviteTeam} onChange={(e) => setInviteTeam(e.target.value)} className={INPUT}>
                <option value="">{o.inviteNoTeam}</option>
                {teams.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              disabled={busy}
              onClick={() => void act("/api/org/invites", { method: "POST", body: JSON.stringify({ teamId: inviteTeam || null }) })}
            >
              {o.inviteCreate}
            </Button>
          </div>
          {(report.invites ?? []).length === 0 ? (
            <p className="text-sm text-muted">{o.inviteEmpty}</p>
          ) : (
            <ul className="divide-y divide-hair">
              {(report.invites ?? []).map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-sm text-foreground">/taklif/{inv.code}</div>
                    <div className="text-xs text-muted">
                      {teamName(inv.teamId)} · {o.inviteUses.replace("{uses}", String(inv.uses)).replace("{max}", String(inv.maxUses))} ·{" "}
                      {o.inviteExpires.replace("{date}", fmtDate(inv.expiresAt))}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button variant="ghost" className="px-4 py-2 text-sm" onClick={() => void copy(inv.code)}>
                      {copied === inv.code ? o.inviteCopied : o.inviteCopy}
                    </Button>
                    <Button
                      variant="danger"
                      className="px-4 py-2 text-sm"
                      disabled={busy}
                      onClick={() => void act(`/api/org/invites?id=${inv.id}`, { method: "DELETE" })}
                    >
                      {o.inviteRevoke}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="flex flex-col gap-3">
          <h3 className="text-base font-semibold text-foreground">{o.inactiveTitle}</h3>
          <p className="text-sm text-muted">{o.inactiveLead}</p>
          {inactive.length === 0 ? (
            <p className="text-sm text-[color:var(--good)]">{o.inactiveNone}</p>
          ) : (
            <ul className="divide-y divide-hair">
              {inactive.map((m) => (
                <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                  <span className="text-foreground">{m.name}</span>
                  <span className="text-muted">{fmtDate(m.lastActive)}</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="mt-3 text-base font-semibold text-foreground">{o.teamsTitle}</h3>
          <div className="flex flex-wrap gap-2">
            {teams.map((x) => (
              <span key={x.id} className="rounded-full border border-border px-3 py-1 text-sm text-foreground">
                {x.name} · {members.filter((m) => m.teamId === x.id).length}
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <input value={newTeam} onChange={(e) => setNewTeam(e.target.value)} placeholder={o.teamNamePh} maxLength={80} className={INPUT} />
            <Button
              variant="ghost"
              disabled={busy || newTeam.trim().length < 2}
              onClick={async () => {
                if (await act("/api/org/teams", { method: "POST", body: JSON.stringify({ name: newTeam }) })) setNewTeam("");
              }}
            >
              {o.teamAdd}
            </Button>
          </div>
        </Card>
      </div>

      <Card className="overflow-x-auto p-0">
        <h3 className="px-4 pt-4 text-base font-semibold text-foreground">{o.membersTitle}</h3>
        <table className="mt-2 w-full min-w-[900px] text-left text-sm">
          <thead className="text-xs text-muted">
            <tr className="border-b border-hair">
              <th className="px-4 py-3 font-medium">{o.colName}</th>
              <th className="px-3 py-3 font-medium">{o.colTeam}</th>
              <th className="px-3 py-3 text-right font-medium">{o.colFinished}</th>
              <th className="px-3 py-3 text-right font-medium">{o.colAvg}</th>
              <th className="px-3 py-3 text-right font-medium">{o.colBest}</th>
              <th className="px-3 py-3 font-medium">{o.colSales}</th>
              <th className="px-3 py-3 font-medium">{o.colLast}</th>
              <th className="px-3 py-3 font-medium">{o.colActions}</th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <MemberRow key={m.id} m={m} teams={teams} busy={busy} act={act} ownerView={isOwnerView} />
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

function SalesCell({
  m,
  busy,
  act,
}: {
  m: OrgMember;
  busy: boolean;
  act: (url: string, init: RequestInit) => Promise<boolean>;
}) {
  const s = m.sales;
  if (!s) return <span className="text-muted">—</span>;
  const value = o.salesValue.replace("{deals}", String(s.deals ?? "—")).replace("{customers}", String(s.customers ?? "—"));
  const attest = () => {
    const msg = o.attestConfirm
      .replace("{name}", m.name)
      .replace("{value}", value)
      .replace("{period}", s.period ? ` (${s.period})` : "");
    if (window.confirm(msg)) void act("/api/org/attest", { method: "POST", body: JSON.stringify({ memberId: m.id }) });
  };
  return (
    <div className="flex flex-col gap-1">
      <span className="tabular-nums text-foreground">{value}</span>
      {s.attestedCurrent ? (
        <span className="flex items-center gap-2 text-xs">
          <span className="text-[color:var(--good)]">✓ {o.attested}</span>
          <button
            className="text-muted hover:text-foreground"
            disabled={busy}
            onClick={() => void act(`/api/org/attest?id=${m.id}`, { method: "DELETE" })}
          >
            {o.attestRevoke}
          </button>
        </span>
      ) : (
        <button className="self-start text-xs underline underline-offset-2" disabled={busy} onClick={attest}>
          {s.attestedAt ? o.attestStale : o.attest}
        </button>
      )}
    </div>
  );
}

function MemberRow({
  m,
  teams,
  busy,
  act,
  ownerView,
}: {
  m: OrgMember;
  teams: { id: string; name: string }[];
  busy: boolean;
  act: (url: string, init: RequestInit) => Promise<boolean>;
  ownerView: boolean;
}) {
  const patch = (body: Record<string, unknown>) =>
    act("/api/org/members", { method: "PATCH", body: JSON.stringify({ memberId: m.id, ...body }) });
  return (
    <tr className="border-b border-hair last:border-0">
      <td className="px-4 py-3">
        <div className="font-medium text-foreground">
          {m.name}
          {m.role !== "member" && (
            <span className="ml-2 rounded-full bg-accent/15 px-2 py-0.5 text-xs text-foreground">
              {m.role === "owner" ? o.roleOwner : o.roleManager}
            </span>
          )}
        </div>
        {m.email && <div className="text-xs text-muted">{m.email}</div>}
      </td>
      <td className="px-3 py-3">
        <select
          value={m.teamId ?? ""}
          disabled={busy}
          onChange={(e) => void patch({ teamId: e.target.value || null })}
          className="rounded-lg2 border border-border bg-surface2 px-2 py-1.5 text-sm"
          aria-label={o.colTeam}
        >
          <option value="">{o.inviteNoTeam}</option>
          {teams.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </td>
      <td className="px-3 py-3 text-right tabular-nums">{m.finished}</td>
      <td className="px-3 py-3 text-right tabular-nums">{m.finished ? m.avg : "—"}</td>
      <td className="px-3 py-3 text-right tabular-nums">{m.best ?? "—"}</td>
      <td className="px-3 py-3">
        <SalesCell m={m} busy={busy} act={act} />
      </td>
      <td className="px-3 py-3 text-muted">{fmtDate(m.lastActive)}</td>
      <td className="px-3 py-3">
        <div className="flex flex-wrap justify-end gap-2">
          {m.portfolioSlug && (
            <a href={`/p/${m.portfolioSlug}`} target="_blank" rel="noreferrer" className="text-sm underline underline-offset-2">
              {o.portfolio}
            </a>
          )}
          {ownerView && m.role !== "owner" && (
            <button className="text-sm text-muted hover:text-foreground" disabled={busy} onClick={() => void patch({ role: m.role === "manager" ? "member" : "manager" })}>
              {m.role === "manager" ? o.makeMember : o.makeManager}
            </button>
          )}
          {m.role !== "owner" && (
            <button
              className="text-sm text-[color:var(--bad)]"
              disabled={busy}
              onClick={() => {
                if (window.confirm(o.removeConfirm.replace("{name}", m.name)))
                  void act(`/api/org/members?id=${m.id}`, { method: "DELETE" });
              }}
            >
              {o.remove}
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}
