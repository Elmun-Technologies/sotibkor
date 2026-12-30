"use client";

/**
 * Ovoz xizmatlarini solishtirish jadvali (rasmiy manbalar bilan) va A/B sinov:
 * bir xil o'zbekcha gapni Aisha, ElevenLabs va VoiceLab'da eshitib ko'rish.
 */

import { useEffect, useRef, useState } from "react";
import { getMessages } from "@/i18n";
import { VOICE_PROVIDERS, voiceFor, type AppConfig, type VoiceProvider } from "@/lib/settings/config";
import { VOICE_COMPARE_SOURCES } from "@/lib/settings/voiceSources";
import { Panel } from "@/components/admin/charts";
import { fill } from "@/components/admin/labels";

const t = getMessages().admin.settings;
const c = t.compare;

const COLS = ["uzbek", "stt", "realtime", "tts", "price", "notes"] as const;

function host(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function AbRow({ provider, text, config }: { provider: VoiceProvider; text: string; config: AppConfig }) {
  const [voice, setVoice] = useState(voiceFor(config, provider, "default") ?? "");
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<{ ok: boolean; text: string } | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const urlRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  const play = async () => {
    setBusy(true);
    setInfo(null);
    try {
      const res = await fetch("/api/admin/settings/ab", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ provider, text, voice }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        const code = data?.error ?? "default";
        setInfo({ ok: false, text: (c.ab.errors as Record<string, string>)[code] ?? code });
        return;
      }
      const blob = await res.blob();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = URL.createObjectURL(blob);
      setSrc(urlRef.current);
      const micros = Number(res.headers.get("X-Cost-Micros") || 0);
      setInfo({
        ok: true,
        text: fill(c.ab.result, {
          ms: res.headers.get("X-Latency-Ms") ?? "?",
          chars: res.headers.get("X-Chars") ?? "?",
          cost: (micros / 1e6).toFixed(4),
        }),
      });
    } catch {
      setInfo({ ok: false, text: c.ab.errors.default });
    } finally {
      setBusy(false);
    }
  };

  const name = (t.providers.names as Record<string, string>)[provider] ?? provider;
  return (
    <div className="grid gap-2 rounded-2xl border border-border p-4 lg:grid-cols-[10rem_minmax(0,14rem)_auto_1fr] lg:items-center">
      <span className="font-medium">{name}</span>
      <label className="flex flex-col gap-1 text-xs text-muted">
        <span className="sr-only">{c.ab.voice}</span>
        <input
          className="w-full rounded-xl border border-border bg-surface px-3 py-2 font-mono text-sm outline-none focus:border-foreground/40"
          value={voice}
          placeholder={c.ab.voice}
          onChange={(e) => setVoice(e.target.value.trim())}
        />
      </label>
      <button
        type="button"
        onClick={play}
        disabled={busy || !text.trim()}
        className="rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background disabled:opacity-40"
      >
        {busy ? c.ab.playing : c.ab.play}
      </button>
      <div className="flex min-w-0 flex-wrap items-center gap-3">
        {src && <audio controls autoPlay src={src} className="h-9 max-w-full" />}
        {info && (
          <span role="status" className={`font-mono text-xs ${info.ok ? "text-muted" : "text-bad"}`}>
            {info.text}
          </span>
        )}
      </div>
    </div>
  );
}

export function ComparePanel({ config }: { config: AppConfig }) {
  const [text, setText] = useState(c.ab.sample);
  return (
    <>
      <Panel title={c.title} lead={c.lead}>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[960px] border-separate border-spacing-x-2 text-left text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="py-2 font-medium">{c.cols.name}</th>
                {COLS.map((k) => (
                  <th key={k} className="py-2 font-medium">
                    {c.cols[k]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {c.rows.map((row) => (
                <tr key={row.key} className="align-top">
                  <td className="border-t border-hair py-3 font-medium">
                    {row.name}
                    <div className="mt-1 flex flex-col gap-0.5">
                      {(VOICE_COMPARE_SOURCES[row.key] ?? []).map((u) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-normal text-muted underline-offset-2 hover:text-foreground hover:underline"
                        >
                          {host(u)} ↗
                        </a>
                      ))}
                    </div>
                  </td>
                  {COLS.map((k) => (
                    <td key={k} className="border-t border-hair py-3 text-[13px] leading-snug">
                      {row[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-5 rounded-2xl bg-surface2 p-4">
          <h3 className="font-display text-base font-semibold">{c.recommendTitle}</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {c.recommend.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </div>
      </Panel>

      <Panel title={c.ab.title} lead={c.ab.lead}>
        <label className="flex flex-col gap-1 text-xs text-muted">
          {c.ab.text}
          <textarea
            className="min-h-20 w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-foreground outline-none focus:border-foreground/40"
            maxLength={300}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <div className="mt-4 flex flex-col gap-3">
          {VOICE_PROVIDERS.map((vp) => (
            <AbRow key={vp} provider={vp} text={text} config={config} />
          ))}
        </div>
      </Panel>
    </>
  );
}
