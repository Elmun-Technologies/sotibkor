"use client";

/**
 * Provayder kalitlari: holat (panelda / server env / yo'q), oxirgi 4 belgi,
 * kiritish-almashtirish, o'chirish va "Sinash" (eng kichik haqiqiy so'rov).
 * Kiritilgan qiymat saqlangach darrov maydondan tozalanadi va qayta ko'rsatilmaydi.
 */

import { useState, type FormEvent } from "react";
import { getMessages } from "@/i18n";
import { SECRET_DEFS, type SecretKey, type SecretStatus } from "@/lib/settings/catalog";
import { adminFetch } from "@/components/admin/AdminShell";
import { Panel } from "@/components/admin/charts";
import { fill, shortDate } from "@/components/admin/labels";

const t = getMessages().admin.settings;

interface ProbeResult {
  ok: boolean;
  latencyMs: number;
  status: number | null;
  error?: string;
}

function probeText(r: ProbeResult): string {
  if (r.ok) return fill(t.secrets.ok, { ms: r.latencyMs });
  const known = (t.secrets.probeErrors as Record<string, string>)[r.error ?? ""];
  return fill(t.secrets.fail, { error: known ?? r.error ?? "?" });
}

function SecretRow({ status, readOnly, onChanged }: { status: SecretStatus; readOnly: boolean; onChanged: () => void }) {
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<"save" | "remove" | "test" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const errText = (code?: string) =>
    (t.secrets.errors as Record<string, string>)[code ?? ""] ?? t.secrets.errors.default;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy("save");
    setMsg(null);
    const r = await adminFetch<{ last4?: string; error?: string }>("/api/admin/settings/secrets", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: status.key, value }),
    });
    setBusy(null);
    setValue("");
    if (r.state === "ready") {
      setMsg({ ok: true, text: fill(t.secrets.saved, { last4: r.data?.last4 ?? "" }) });
      onChanged();
    } else setMsg({ ok: false, text: errText(r.data?.error) });
  };

  const remove = async () => {
    if (!window.confirm(t.secrets.removeConfirm)) return;
    setBusy("remove");
    setMsg(null);
    const r = await adminFetch<{ error?: string }>(`/api/admin/settings/secrets?key=${status.key}`, { method: "DELETE" });
    setBusy(null);
    if (r.state === "ready") {
      setMsg({ ok: true, text: t.secrets.removed });
      onChanged();
    } else setMsg({ ok: false, text: errText(r.data?.error) });
  };

  const test = async () => {
    setBusy("test");
    setMsg(null);
    const r = await adminFetch<ProbeResult>("/api/admin/settings/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key: status.key }),
    });
    setBusy(null);
    if (r.data && typeof r.data.ok === "boolean") {
      setMsg({ ok: r.data.ok, text: probeText(r.data) });
      onChanged();
    } else setMsg({ ok: false, text: t.secrets.errors.default });
  };

  const badge =
    status.source === "db"
      ? "bg-good/15 text-good"
      : status.source === "env"
        ? "bg-warn/15 text-warn"
        : "bg-surface2 text-muted";
  const input = "min-w-0 flex-1 rounded-xl border border-border bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-foreground/40";

  return (
    <li className="grid gap-3 border-t border-hair py-4 first:border-t-0 first:pt-0 lg:grid-cols-[minmax(0,15rem)_1fr] lg:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{t.secrets.names[status.key as SecretKey]}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] ${badge}`}>{t.secrets.source[status.source]}</span>
        </div>
        <div className="mt-1 font-mono text-xs text-muted">
          {status.last4 ? `••••${status.last4}` : status.env}
          {status.updatedAt && (
            <span className="ml-2 font-sans">
              {fill(t.secrets.updated, { who: status.updatedBy ?? "—", when: shortDate(status.updatedAt) })}
            </span>
          )}
        </div>
        <a
          href={SECRET_DEFS[status.key].consoleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-xs text-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          {t.secrets.getKey} ↗
        </a>
      </div>
      <div className="flex flex-col gap-2">
        <form onSubmit={save} className="flex flex-wrap items-center gap-2">
          <input
            className={input}
            type="password"
            autoComplete="off"
            spellCheck={false}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={t.secrets.placeholder}
            aria-label={`${t.secrets.names[status.key as SecretKey]} — ${t.secrets.placeholder}`}
            disabled={readOnly || busy !== null}
          />
          <button
            type="submit"
            disabled={readOnly || busy !== null || !value.trim()}
            className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
          >
            {status.source === "db" ? t.secrets.replace : t.secrets.save}
          </button>
          <button
            type="button"
            onClick={test}
            disabled={busy !== null || status.source === "none"}
            className="rounded-full border border-border px-4 py-2 text-sm disabled:opacity-40"
          >
            {busy === "test" ? t.secrets.testing : t.secrets.test}
          </button>
          {status.source === "db" && (
            <button
              type="button"
              onClick={remove}
              disabled={readOnly || busy !== null}
              className="rounded-full px-3 py-2 text-sm text-bad hover:bg-bad/10 disabled:opacity-40"
            >
              {t.secrets.remove}
            </button>
          )}
        </form>
        {msg && (
          <p role="status" className={`text-xs ${msg.ok ? "text-good" : "text-bad"}`}>
            {msg.text}
          </p>
        )}
      </div>
    </li>
  );
}

export function SecretsPanel({
  secrets,
  readOnly,
  onChanged,
}: {
  secrets: SecretStatus[];
  readOnly: boolean;
  onChanged: () => void;
}) {
  return (
    <Panel title={t.secrets.title} lead={t.secrets.lead}>
      <ul>
        {secrets.map((s) => (
          <SecretRow key={s.key} status={s} readOnly={readOnly} onChanged={onChanged} />
        ))}
      </ul>
    </Panel>
  );
}
