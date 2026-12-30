/**
 * GET /api/admin/settings — kalitlar holati (manba, oxirgi 4 belgi), ish sozlamalari
 * (provayderlar, modellar, ovozlar, narxlar) va audit jurnali.
 * Hech qachon kalit qiymatini qaytarmaydi.
 */

import { requireAdmin } from "@/lib/adminAuth";
import { hasSupabase } from "@/lib/config";
import { masterSecret } from "@/lib/settings/crypto";
import { appConfigMeta, brokenSecrets, getAppConfig, listAudit, secretStatuses } from "@/lib/settings/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const access = await requireAdmin();
  if (!access.ok) return access.response;
  try {
    const [secrets, broken, config, configMeta, audit] = await Promise.all([
      secretStatuses(),
      brokenSecrets(),
      getAppConfig(),
      appConfigMeta(),
      access.mode === "live" ? listAudit(50) : Promise.resolve([]),
    ]);
    return Response.json(
      {
        sample: access.mode === "sample",
        storage: { database: hasSupabase(), master: !!masterSecret() },
        secrets,
        broken,
        config,
        configMeta,
        audit,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    console.error("[api/admin/settings]", err instanceof Error ? err.message : err);
    return Response.json({ error: "settings_failed" }, { status: 502 });
  }
}
