"use client";

import { useCallback, useEffect, useState } from "react";
import { getMessages } from "@/i18n";
import type { AuditEntry, SecretKey, SecretStatus } from "@/lib/settings/catalog";
import { AdminGate, PageHeader, adminFetch } from "@/components/admin/AdminShell";
import { SecretsPanel } from "@/components/admin/settings/SecretsPanel";
import { AuditPanel } from "@/components/admin/settings/AuditPanel";
import { ProvidersPanel } from "@/components/admin/settings/ProvidersPanel";
import { ComparePanel } from "@/components/admin/settings/ComparePanel";
import type { AppConfig } from "@/lib/settings/config";
import { fill } from "@/components/admin/labels";

const t = getMessages().admin.settings;

interface SettingsResponse {
  sample: boolean;
  storage: { database: boolean; master: boolean };
  secrets: SecretStatus[];
  broken: SecretKey[];
  config: AppConfig;
  configMeta: { updatedAt: string; updatedBy: string | null } | null;
  audit: AuditEntry[];
}

type LoadState = "loading" | "ready" | "error" | "forbidden" | "unauthorized";

export default function SettingsPage() {
  const [data, setData] = useState<SettingsResponse | null>(null);
  const [state, setState] = useState<LoadState>("loading");
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => setNonce((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    adminFetch<SettingsResponse>("/api/admin/settings").then((r) => {
      if (!alive) return;
      setState(r.state);
      if (r.data && Array.isArray(r.data.secrets)) setData(r.data);
    });
    return () => {
      alive = false;
    };
  }, [nonce]);

  const readOnly = !data || data.sample || !data.storage.database || !data.storage.master;

  return (
    <>
      <PageHeader title={t.title} lead={t.lead} />
      <AdminGate state={state} onRetry={reload}>
        {data && (
          <div className="flex flex-col gap-5">
            {(data.sample || !data.storage.database || !data.storage.master || data.broken.length > 0) && (
              <div role="note" className="rounded-2xl border border-warn/30 bg-warn/10 px-4 py-3 text-sm">
                {data.sample
                  ? t.storage.sample
                  : !data.storage.database
                    ? t.storage.noDb
                    : !data.storage.master
                      ? t.storage.noMaster
                      : null}
                {data.broken.length > 0 && (
                  <p>
                    {fill(t.storage.broken, {
                      keys: data.broken.map((k) => t.secrets.names[k]).join(", "),
                    })}
                  </p>
                )}
              </div>
            )}
            <SecretsPanel secrets={data.secrets} readOnly={readOnly} onChanged={reload} />
            <ProvidersPanel
              // Saqlangandan keyin serverdagi yangi qiymat bilan qayta boshlanadi.
              key={data.configMeta?.updatedAt ?? "default"}
              config={data.config}
              meta={data.configMeta}
              secrets={data.secrets}
              readOnly={data.sample || !data.storage.database}
              onSaved={reload}
            />
            <ComparePanel config={data.config} />
            <AuditPanel entries={data.audit} />
          </div>
        )}
      </AdminGate>
    </>
  );
}
