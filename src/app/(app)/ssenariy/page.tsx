"use client";

import { track } from "@/lib/analytics/client";
import { pushDelete, pushScenario, syncScenarios } from "@/lib/scenarioSync";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { getMessages } from "@/i18n";
import { PageShell, Card, Button, AppLoading, Reveal } from "@/components/ui";
import { useAuthGate } from "@/lib/useAuthGate";
import { PERSONA_KEYS, SOHA_KEYS, type PersonaKey, type SohaKey } from "@/lib/content";
import {
  LIMITS,
  NICHE_CATEGORIES,
  deleteScenario,
  getScenarios,
  newScenarioId,
  saveScenario,
  NICHES,
  scenarioFromNiche,
  searchNiches,
  type Scenario,
} from "@/lib/scenario";

const t = getMessages();
const f = t.ssenariy.form;

type Tab = "mine" | "library";

function emptyScenario(): Scenario {
  return {
    id: newScenarioId(),
    title: "",
    industry: "",
    product: "",
    price: "",
    usp: "",
    customer: "",
    objections: [],
    goal: "",
    persona: "yumshoq-lekin-olmaydi",
    soha: "bozor",
  };
}

const inputCls =
  "w-full rounded-xl border border-border bg-[var(--surface)] px-4 py-3 text-[15px] outline-none transition focus:border-foreground/40";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </label>
  );
}

function Editor({
  initial,
  onCancel,
  onSaved,
}: {
  initial: Scenario;
  onCancel: () => void;
  onSaved: (s: Scenario, train: boolean) => void;
}) {
  const [s, setS] = useState<Scenario>(initial);
  const [objText, setObjText] = useState(initial.objections.join("\n"));
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Scenario>(k: K, v: Scenario[K]) => setS((p) => ({ ...p, [k]: v }));

  const submit = (train: boolean) => {
    if (s.industry.trim().length < 2 || s.product.trim().length < 2) {
      setError(f.required);
      return;
    }
    const objections = objText
      .split("\n")
      .map((o) => o.trim())
      .filter(Boolean)
      .slice(0, LIMITS.objections);
    try {
      const saved = saveScenario({ ...s, objections, title: s.title.trim() || s.industry });
      onSaved(saved, train);
    } catch {
      setError(f.required);
    }
  };

  return (
    <Card className="flex flex-col gap-5">
      <h2 className="display text-3xl">{f.heading}</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={f.industry} hint={f.industryHint}>
          <input className={inputCls} maxLength={LIMITS.industry} value={s.industry} onChange={(e) => set("industry", e.target.value)} />
        </Field>
        <Field label={f.title} hint={f.titleHint}>
          <input className={inputCls} maxLength={LIMITS.title} value={s.title} onChange={(e) => set("title", e.target.value)} />
        </Field>
        <Field label={f.product} hint={f.productHint}>
          <input className={inputCls} maxLength={LIMITS.product} value={s.product} onChange={(e) => set("product", e.target.value)} />
        </Field>
        <Field label={f.price} hint={f.priceHint}>
          <input className={inputCls} maxLength={LIMITS.price} value={s.price} onChange={(e) => set("price", e.target.value)} />
        </Field>
        <Field label={f.usp} hint={f.uspHint}>
          <textarea className={`${inputCls} min-h-24`} maxLength={LIMITS.usp} value={s.usp} onChange={(e) => set("usp", e.target.value)} />
        </Field>
        <Field label={f.customer} hint={f.customerHint}>
          <textarea className={`${inputCls} min-h-24`} maxLength={LIMITS.customer} value={s.customer} onChange={(e) => set("customer", e.target.value)} />
        </Field>
        <Field label={f.objections} hint={f.objectionsHint}>
          <textarea className={`${inputCls} min-h-32`} value={objText} onChange={(e) => setObjText(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-4">
          <Field label={f.goal} hint={f.goalHint}>
            <input className={inputCls} maxLength={LIMITS.goal} value={s.goal} onChange={(e) => set("goal", e.target.value)} />
          </Field>
          <Field label={f.persona}>
            <select className={inputCls} value={s.persona} onChange={(e) => set("persona", e.target.value as PersonaKey)}>
              {PERSONA_KEYS.map((k) => (
                <option key={k} value={k}>
                  {t.personalar[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label={f.soha}>
            <select className={inputCls} value={s.soha} onChange={(e) => set("soha", e.target.value as SohaKey)}>
              {SOHA_KEYS.map((k) => (
                <option key={k} value={k}>
                  {t.sohalar[k]}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </div>
      {error && <p className="text-sm text-[color:var(--bad)]">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => submit(true)}>{f.saveAndTrain}</Button>
        <Button variant="ghost" onClick={() => submit(false)}>
          {f.save}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {f.cancel}
        </Button>
      </div>
    </Card>
  );
}

export default function SsenariyPage() {
  const ready = useAuthGate(undefined, { requireOnboarded: false });
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("mine");
  const [list, setList] = useState<Scenario[]>([]);
  const [editing, setEditing] = useState<Scenario | null>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("");

  useEffect(() => {
    if (!ready) return;
    setList(getScenarios());
    void syncScenarios().then(setList);
  }, [ready]);

  const niches = useMemo(() => searchNiches(query, category || undefined), [query, category]);

  if (!ready) return <AppLoading />;

  const train = (s: Scenario) => router.push(`/trener?ssenariy=${encodeURIComponent(s.id)}`);

  if (editing) {
    return (
      <PageShell title={t.ssenariy.title}>
        <Editor
          initial={editing}
          onCancel={() => setEditing(null)}
          onSaved={(s, go) => {
            track("scenario_created", { niche: s.nicheKey ?? "custom", category: NICHES.find((n) => n.key === s.nicheKey)?.category });
            pushScenario(s);
            setList(getScenarios());
            setEditing(null);
            setTab("mine");
            if (go) train(s);
          }}
        />
      </PageShell>
    );
  }

  const tabBtn = (key: Tab, label: string) => (
    <button
      type="button"
      onClick={() => setTab(key)}
      className={`rounded-full px-4 py-2 text-sm font-medium transition ${
        tab === key ? "bg-ink text-onink" : "border border-border"
      }`}
    >
      {label}
    </button>
  );

  return (
    <PageShell title={t.ssenariy.title} lead={t.ssenariy.subtitle}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          {tabBtn("mine", t.ssenariy.tabMine)}
          {tabBtn("library", t.ssenariy.tabLibrary)}
        </div>
        <Button onClick={() => setEditing(emptyScenario())}>{t.ssenariy.newScenario}</Button>
      </div>

      {tab === "mine" &&
        (list.length === 0 ? (
          <Card className="flex flex-col items-start gap-3">
            <h2 className="display text-2xl">{t.ssenariy.emptyTitle}</h2>
            <p className="text-muted">{t.ssenariy.emptyText}</p>
            <Button variant="ghost" onClick={() => setTab("library")}>
              {t.ssenariy.tabLibrary}
            </Button>
          </Card>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {list.map((s, i) => (
              <Reveal key={s.id} delay={i * 0.04}>
                <Card className="flex h-full flex-col gap-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">{s.industry}</p>
                  <h3 className="text-xl font-semibold">{s.title}</h3>
                  <p className="text-sm text-muted">{s.product}</p>
                  {s.goal && <p className="text-sm">🎯 {s.goal}</p>}
                  <p className="text-xs text-muted">
                    {t.personalar[s.persona]} · {s.objections.length} {t.ssenariy.objectionsCount}
                  </p>
                  <div className="mt-auto flex flex-wrap gap-2 pt-2">
                    <Button onClick={() => train(s)}>{t.ssenariy.train}</Button>
                    <Button variant="ghost" onClick={() => setEditing(s)}>
                      {t.ssenariy.edit}
                    </Button>
                    <Button
                      variant="danger"
                      onClick={() => {
                        if (window.confirm(t.ssenariy.deleteConfirm)) {
                          deleteScenario(s.id);
                          pushDelete(s.id);
                          setList(getScenarios());
                        }
                      }}
                    >
                      {t.ssenariy.delete}
                    </Button>
                  </div>
                </Card>
              </Reveal>
            ))}
          </div>
        ))}

      {tab === "library" && (
        <div className="flex flex-col gap-5">
          <input
            className={inputCls}
            placeholder={t.ssenariy.searchPlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="flex flex-wrap gap-2">
            {[["", t.ssenariy.allCategories] as const, ...Object.entries(NICHE_CATEGORIES)].map(([key, label]) => (
              <button
                key={key || "all"}
                type="button"
                onClick={() => setCategory(key)}
                className={`rounded-full px-3 py-1.5 text-sm transition ${
                  category === key ? "bg-ink text-onink" : "border border-border"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {niches.length === 0 ? (
            <p className="text-muted">{t.ssenariy.nothingFound}</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {niches.map((n) => (
                <Card key={n.key} interactive className="flex h-full flex-col gap-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                    {NICHE_CATEGORIES[n.category] ?? n.category}
                  </p>
                  <h3 className="text-lg font-semibold">{n.title}</h3>
                  <p className="text-sm text-muted">{n.product}</p>
                  <p className="text-sm">{n.customer}</p>
                  <div className="mt-auto pt-3">
                    <Button
                      variant="ghost"
                      onClick={() => {
                        track("niche_selected", { niche: n.key, category: n.category });
                        setEditing(scenarioFromNiche(n, newScenarioId()));
                      }}
                    >
                      {t.ssenariy.useTemplate}
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
      <p className="mt-8 text-xs text-muted">{t.ssenariy.privacyNote}</p>
    </PageShell>
  );
}
