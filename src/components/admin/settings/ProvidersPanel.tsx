"use client";

/**
 * Ish sozlamalari: persona va baholovchi LLM, STT, TTS, jonli STT, har persona
 * ovozi, xizmat sozlamalari va narxlar. Butun sozlama bitta "Saqlash" bilan
 * yuboriladi; server tekshiradi va farqini jurnalga yozadi.
 */

import { useState, type ReactNode } from "react";
import { getMessages } from "@/i18n";
import {
  AISHA_MOODS,
  ELEVENLABS_STT_MODELS,
  ELEVENLABS_TTS_MODELS,
  LLM_PROVIDERS,
  MODEL_SUGGESTIONS,
  REALTIME_PROVIDERS,
  STT_PROVIDERS,
  TTS_PROVIDERS,
  VOICELAB_TTS_MODELS,
  VOICE_PROVIDERS,
  VOICE_ROLES,
  type AppConfig,
  type LlmProvider,
  type Prices,
  type VoiceProvider,
} from "@/lib/settings/config";
import type { ProviderId, SecretStatus } from "@/lib/settings/catalog";
import { adminFetch } from "@/components/admin/AdminShell";
import { Panel } from "@/components/admin/charts";
import { fill, personaLabel, shortDate } from "@/components/admin/labels";

const t = getMessages().admin.settings;
const p = t.providers;

const input = "w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-foreground/40";
const label = "flex flex-col gap-1 text-xs text-muted";

function name(id: string): string {
  return (p.names as Record<string, string>)[id] ?? id;
}

function Field({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <label className={label}>
      <span>{title}</span>
      {children}
      {hint && <span className="text-[11px] text-warn">{hint}</span>}
    </label>
  );
}

function Section({ title, lead, children }: { title: string; lead?: string; children: ReactNode }) {
  return (
    <div className="border-t border-hair pt-5 first:border-t-0 first:pt-0">
      <h3 className="font-display text-base font-semibold">{title}</h3>
      {lead && <p className="mt-0.5 text-xs text-muted">{lead}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</div>
    </div>
  );
}

export function ProvidersPanel({
  config,
  meta,
  secrets,
  readOnly,
  onSaved,
}: {
  config: AppConfig;
  meta: { updatedAt: string; updatedBy: string | null } | null;
  secrets: SecretStatus[];
  readOnly: boolean;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [voiceTab, setVoiceTab] = useState<VoiceProvider>(
    config.tts.provider === "browser" ? "aisha" : config.tts.provider,
  );
  const [voiceList, setVoiceList] = useState<Partial<Record<VoiceProvider, { id: string; name: string }[]>>>({});
  const [voiceMsg, setVoiceMsg] = useState<string | null>(null);

  const hasKey = (provider: ProviderId) => secrets.some((s) => s.provider === provider && s.source !== "none");
  const keyHint = (provider: string) =>
    provider !== "browser" && provider !== "off" && !hasKey(provider as ProviderId) ? p.noKey : undefined;

  const update = (fn: (c: AppConfig) => void) =>
    setDraft((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const r = await adminFetch<{ config?: AppConfig; error?: string }>("/api/admin/settings/config", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(draft),
    });
    setBusy(false);
    if (r.state === "ready") {
      setMsg({ ok: true, text: p.saved });
      onSaved();
    } else {
      setMsg({ ok: false, text: (p.errors as Record<string, string>)[r.data?.error ?? ""] ?? p.errors.default });
    }
  };

  const loadVoices = async () => {
    setVoiceMsg(p.loadingVoices);
    const r = await adminFetch<{ voices?: { id: string; name: string }[]; error?: string }>(
      `/api/admin/settings/voices?provider=${voiceTab}`,
    );
    if (r.data?.voices) {
      const voices = r.data.voices;
      setVoiceList((v) => ({ ...v, [voiceTab]: voices }));
      setVoiceMsg(fill(p.voicesLoaded, { n: voices.length }));
    } else {
      const code = r.data?.error ?? "network";
      setVoiceMsg(fill(p.voicesFailed, { error: (t.secrets.probeErrors as Record<string, string>)[code] ?? code }));
    }
  };

  const llmFields = (role: "persona" | "score", title: string) => (
    <>
      <Field title={`${title} · ${p.provider}`} hint={keyHint(draft[role].provider)}>
        <select
          className={input}
          value={draft[role].provider}
          disabled={readOnly}
          onChange={(e) =>
            update((c) => {
              const prov = e.target.value as LlmProvider;
              c[role].provider = prov;
              if (!MODEL_SUGGESTIONS[prov].includes(c[role].model)) c[role].model = MODEL_SUGGESTIONS[prov][0];
            })
          }
        >
          {LLM_PROVIDERS.map((x) => (
            <option key={x} value={x}>
              {name(x)}
            </option>
          ))}
        </select>
      </Field>
      <Field title={`${title} · ${p.model}`}>
        <input
          className={`${input} font-mono`}
          list={`models-${role}`}
          value={draft[role].model}
          disabled={readOnly}
          onChange={(e) => update((c) => {
                c[role].model = e.target.value.trim();
              })}
        />
        <datalist id={`models-${role}`}>
          {MODEL_SUGGESTIONS[draft[role].provider].map((m) => (
            <option key={m} value={m} />
          ))}
        </datalist>
      </Field>
      <div className="hidden lg:block" />
    </>
  );

  const ttsNeedsVoice = (draft.tts.provider === "elevenlabs" || draft.tts.provider === "voicelab") &&
    !draft.tts.voices[draft.tts.provider].default;

  return (
    <Panel title={p.title} lead={p.lead}>
      <div className="flex flex-col gap-5">
        <Section title={p.llmTitle}>
          {llmFields("persona", p.persona)}
          {llmFields("score", p.score)}
        </Section>

        <Section title={p.voiceTitle}>
          <Field title={p.stt} hint={keyHint(draft.stt.provider)}>
            <select
              className={input}
              value={draft.stt.provider}
              disabled={readOnly}
              onChange={(e) => update((c) => {
                c.stt.provider = e.target.value as AppConfig["stt"]["provider"];
              })}
            >
              {STT_PROVIDERS.map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field title={p.tts} hint={keyHint(draft.tts.provider) ?? (ttsNeedsVoice ? p.noVoice : undefined)}>
            <select
              className={input}
              value={draft.tts.provider}
              disabled={readOnly}
              onChange={(e) => {
                const next = e.target.value as AppConfig["tts"]["provider"];
                update((c) => {
                  c.tts.provider = next;
                });
                if (next !== "browser") setVoiceTab(next);
              }}
            >
              {TTS_PROVIDERS.map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                </option>
              ))}
            </select>
          </Field>
          <Field title={p.realtime} hint={draft.realtime.provider === "aisha" ? keyHint("aisha") : undefined}>
            <select
              className={input}
              value={draft.realtime.provider}
              disabled={readOnly}
              onChange={(e) =>
                update((c) => {
                c.realtime.provider = e.target.value as AppConfig["realtime"]["provider"];
              })
              }
            >
              {REALTIME_PROVIDERS.map((x) => (
                <option key={x} value={x}>
                  {name(x)}
                </option>
              ))}
            </select>
            <span className="text-[11px]">{p.realtimeHint}</span>
          </Field>
        </Section>

        <div className="border-t border-hair pt-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="font-display text-base font-semibold">{p.voicesTitle}</h3>
              <p className="mt-0.5 max-w-2xl text-xs text-muted">{p.voicesLead}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted">{p.ttsFor}</span>
              {VOICE_PROVIDERS.map((vp) => (
                <button
                  key={vp}
                  type="button"
                  onClick={() => {
                    setVoiceTab(vp);
                    setVoiceMsg(null);
                  }}
                  className={`rounded-full px-3 py-1 text-xs ${voiceTab === vp ? "bg-foreground text-background" : "border border-border"}`}
                >
                  {name(vp)}
                </button>
              ))}
              <button
                type="button"
                onClick={loadVoices}
                className="rounded-full border border-border px-3 py-1 text-xs"
              >
                {p.loadVoices}
              </button>
            </div>
          </div>
          {voiceMsg && <p className="mt-2 text-xs text-muted">{voiceMsg}</p>}
          <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {VOICE_ROLES.map((role) => (
              <Field key={role} title={role === "default" ? p.roleDefault : personaLabel(role)}>
                <input
                  className={`${input} font-mono`}
                  list={`voices-${voiceTab}`}
                  value={draft.tts.voices[voiceTab][role] ?? ""}
                  placeholder={role === "default" ? (voiceTab === "aisha" ? "Gulnoza" : "voice_id") : "—"}
                  disabled={readOnly}
                  onChange={(e) =>
                    update((c) => {
                      const v = e.target.value.trim();
                      if (v) c.tts.voices[voiceTab][role] = v;
                      else delete c.tts.voices[voiceTab][role];
                    })
                  }
                />
              </Field>
            ))}
            <datalist id={`voices-${voiceTab}`}>
              {(voiceList[voiceTab] ?? []).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </datalist>
          </div>
        </div>

        <Section title={p.tuningTitle}>
          <Field title={p.aishaMood}>
            <select
              className={input}
              value={draft.aisha.mood}
              disabled={readOnly}
              onChange={(e) => update((c) => {
                c.aisha.mood = e.target.value as AppConfig["aisha"]["mood"];
              })}
            >
              {AISHA_MOODS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field title={p.speed}>
            <input
              className={input}
              type="number"
              min={0.5}
              max={2}
              step={0.1}
              value={draft.aisha.speed ?? ""}
              disabled={readOnly}
              onChange={(e) =>
                update((c) => {
                c.aisha.speed = e.target.value === "" ? null : Number(e.target.value);
              })
              }
            />
          </Field>
          <Field title={p.elevenTts}>
            <select
              className={input}
              value={draft.elevenlabs.ttsModel}
              disabled={readOnly}
              onChange={(e) => update((c) => {
                c.elevenlabs.ttsModel = e.target.value;
              })}
            >
              {ELEVENLABS_TTS_MODELS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field title={p.elevenStt}>
            <select
              className={input}
              value={draft.elevenlabs.sttModel}
              disabled={readOnly}
              onChange={(e) => update((c) => {
                c.elevenlabs.sttModel = e.target.value;
              })}
            >
              {ELEVENLABS_STT_MODELS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
          <Field title={p.voicelabTts}>
            <select
              className={input}
              value={draft.voicelab.ttsModel}
              disabled={readOnly}
              onChange={(e) => update((c) => {
                c.voicelab.ttsModel = e.target.value;
              })}
            >
              {VOICELAB_TTS_MODELS.map((m) => (
                <option key={m || "auto"} value={m}>
                  {m || p.voicelabAuto}
                </option>
              ))}
            </select>
          </Field>
        </Section>

        <Section title={p.pricesTitle} lead={p.pricesLead}>
          {(Object.keys(draft.prices) as (keyof Prices)[]).map((k) => (
            <Field key={k} title={p.prices[k]}>
              <input
                className={`${input} font-mono`}
                type="number"
                min={0}
                step="any"
                value={draft.prices[k]}
                disabled={readOnly}
                onChange={(e) => update((c) => {
                c.prices[k] = Number(e.target.value);
              })}
              />
            </Field>
          ))}
        </Section>

        <div className="flex flex-wrap items-center gap-3 border-t border-hair pt-5">
          <button
            type="button"
            onClick={save}
            disabled={readOnly || busy}
            className="rounded-full bg-foreground px-5 py-2 text-sm font-medium text-background disabled:opacity-40"
          >
            {busy ? p.saving : p.save}
          </button>
          {msg && (
            <span role="status" className={`text-xs ${msg.ok ? "text-good" : "text-bad"}`}>
              {msg.text}
            </span>
          )}
          {meta && (
            <span className="text-xs text-muted">
              {fill(p.lastSaved, { who: meta.updatedBy ?? "—", when: shortDate(meta.updatedAt) })}
            </span>
          )}
        </div>
      </div>
    </Panel>
  );
}
