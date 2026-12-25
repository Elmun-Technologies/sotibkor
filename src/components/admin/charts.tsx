"use client";

/**
 * Admin grafiklari — tashqi kutubxonasiz SVG/HTML. Ranglar tema o'zgaruvchilaridan
 * (yorug'/qorong'i tema avtomatik). Brendbuk: yashil aksent, mono raqamlar.
 */

import { useId, useMemo, useState, type ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { formatCompact, formatNumber, formatPercent, type FunnelStep } from "@/lib/analytics/report";

export function Panel({
  title,
  lead,
  action,
  children,
  className = "",
}: {
  title?: ReactNode;
  lead?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card p-5 sm:p-6 ${className}`}>
      {(title || action) && (
        <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>}
            {lead && <p className="mt-0.5 text-sm text-muted">{lead}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  tone = "neutral",
  spark,
}: {
  label: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  tone?: "neutral" | "good" | "bad";
  spark?: number[];
}) {
  return (
    <div className="card relative overflow-hidden p-5">
      <div className="font-mono text-[11px] uppercase tracking-[0.08em] text-muted">{label}</div>
      <div className="mt-2 font-display text-[28px] font-semibold leading-none tracking-tight tabular-nums">{value}</div>
      {sub != null && (
        <div
          className={`mt-2 text-xs ${tone === "good" ? "text-[color:var(--accent-text)]" : tone === "bad" ? "text-bad" : "text-muted"}`}
        >
          {sub}
        </div>
      )}
      {spark && spark.length > 1 && <Sparkline data={spark} />}
    </div>
  );
}

function Sparkline({ data }: { data: number[] }) {
  const max = Math.max(...data, 1);
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * 100},${30 - (v / max) * 28}`).join(" ");
  return (
    <svg viewBox="0 0 100 30" preserveAspectRatio="none" className="pointer-events-none absolute bottom-0 right-0 h-10 w-28 opacity-70" aria-hidden>
      <polyline points={pts} fill="none" stroke="var(--accent)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Tabs<T extends string>({
  value,
  options,
  onChange,
  size = "sm",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  size?: "sm" | "md";
}) {
  return (
    <div role="tablist" className="inline-flex flex-wrap gap-1 rounded-full border border-border bg-surface2 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          type="button"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full px-3 ${size === "md" ? "py-1.5 text-sm" : "py-1 text-xs"} font-medium transition-colors ${
            value === o.value ? "bg-foreground text-background" : "text-muted hover:text-foreground"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Kunlik grafik: bitta seriya, hover bilan aniq qiymat. */
export function AreaChart({
  labels,
  values,
  format = formatNumber,
  height = 220,
}: {
  labels: string[];
  values: number[];
  format?: (n: number) => string;
  height?: number;
}) {
  const gid = useId();
  const [hover, setHover] = useState<number | null>(null);
  const W = 800;
  const H = height;
  const max = Math.max(...values, 1);
  const n = values.length;
  const x = (i: number) => (n <= 1 ? W / 2 : (i / (n - 1)) * W);
  const y = (v: number) => H - 8 - (v / max) * (H - 28);
  const line = values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
  const area = `0,${H} ${line} ${W},${H}`;
  const total = values.reduce((s, v) => s + v, 0);

  if (!n) return null;
  return (
    <div className="relative" onMouseLeave={() => setHover(null)}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="w-full"
        style={{ height }}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - rect.left) / rect.width) * (n - 1));
          setHover(Math.max(0, Math.min(n - 1, i)));
        }}
        role="img"
        aria-label={`${format(total)}`}
      >
        <defs>
          <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.32" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0.25, 0.5, 0.75].map((f) => (
          <line key={f} x1="0" x2={W} y1={H - 8 - f * (H - 28)} y2={H - 8 - f * (H - 28)} stroke="var(--border)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />
        ))}
        <polygon points={area} fill={`url(#${gid})`} />
        <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2.2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
        {hover !== null && (
          <line x1={x(hover)} x2={x(hover)} y1="0" y2={H} stroke="var(--fg)" strokeOpacity="0.25" vectorEffect="non-scaling-stroke" />
        )}
      </svg>
      {hover !== null && (
        <div
          className="pointer-events-none absolute top-1 -translate-x-1/2 whitespace-nowrap rounded-lg border border-border bg-surface px-2.5 py-1.5 text-xs shadow-soft"
          style={{ left: `${(x(hover) / W) * 100}%` }}
        >
          <div className="font-mono text-muted">{labels[hover]}</div>
          <div className="font-semibold tabular-nums">{format(values[hover])}</div>
        </div>
      )}
      <div className="mt-2 flex justify-between font-mono text-[11px] text-faint">
        <span>{labels[0]}</span>
        <span>{labels[n - 1]}</span>
      </div>
    </div>
  );
}

export interface BarItem {
  key: string;
  label: ReactNode;
  value: number;
  meta?: ReactNode;
  onClick?: () => void;
}

/** Gorizontal ustunli ro'yxat (manbalar, sohalar, tariflar ...). */
export function BarList({
  items,
  format = formatNumber,
  empty,
  max: maxProp,
}: {
  items: BarItem[];
  format?: (n: number) => string;
  empty?: ReactNode;
  max?: number;
}) {
  const reduce = useReducedMotion();
  const max = maxProp ?? Math.max(...items.map((i) => i.value), 1);
  if (!items.length) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="flex flex-col gap-1.5">
      {items.map((item, idx) => {
        const pct = Math.max(1.5, (item.value / max) * 100);
        const body = (
          <>
            <motion.span
              aria-hidden
              className="absolute inset-y-0 left-0 rounded-lg bg-[color:var(--accent-soft)]"
              initial={reduce ? false : { width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.5, delay: Math.min(idx * 0.03, 0.3), ease: [0.2, 0.8, 0.2, 1] }}
            />
            <span className="relative flex min-w-0 items-center gap-2 truncate text-sm">
              <span className="truncate">{item.label}</span>
              {item.meta && <span className="shrink-0 text-xs text-muted">{item.meta}</span>}
            </span>
            <span className="relative font-mono text-sm tabular-nums">{format(item.value)}</span>
          </>
        );
        const cls = "relative flex w-full items-center justify-between gap-3 overflow-hidden rounded-lg px-3 py-2 text-left";
        return (
          <li key={item.key}>
            {item.onClick ? (
              <button type="button" onClick={item.onClick} className={`${cls} transition-colors hover:bg-surface2`}>
                {body}
              </button>
            ) : (
              <div className={cls}>{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Voronka: har bosqich ustuni, oldingi bosqichdan o'tish foizi va yo'qotish. */
export function FunnelChart({
  steps,
  labels,
  words,
}: {
  steps: FunnelStep[];
  labels: Record<FunnelStep["key"], string>;
  words: { step: string; overall: string; dropped: string };
}) {
  const reduce = useReducedMotion();
  const first = steps[0]?.count || 1;
  return (
    <ol className="grid gap-3 sm:grid-cols-5">
      {steps.map((s, i) => {
        const h = Math.max(4, (s.count / first) * 100);
        return (
          <li key={s.key} className="flex flex-col">
            <div className="relative flex h-40 items-end overflow-hidden rounded-xl bg-surface2">
              <motion.div
                className="w-full rounded-xl"
                style={{ background: i === 0 ? "var(--fg)" : "var(--accent)", opacity: i === 0 ? 0.9 : 1 - i * 0.12 }}
                initial={reduce ? false : { height: 0 }}
                animate={{ height: `${h}%` }}
                transition={{ duration: 0.6, delay: i * 0.08, ease: [0.2, 0.8, 0.2, 1] }}
              />
            </div>
            <div className="mt-3 text-sm font-medium">{labels[s.key]}</div>
            <div className="font-display text-2xl font-semibold tabular-nums">{formatNumber(s.count)}</div>
            {i > 0 && (
              <div className="mt-0.5 space-y-0.5 text-xs text-muted">
                <div>
                  <span className="font-mono text-foreground">{formatPercent(s.stepRate)}</span> {words.step}
                </div>
                <div>
                  <span className="font-mono">{formatPercent(s.overallRate)}</span> {words.overall}
                </div>
                {s.dropped > 0 && (
                  <div className="text-bad">
                    −{formatNumber(s.dropped)} {words.dropped}
                  </div>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** Oylik ustunlar (MRR). */
export function MonthBars({
  rows,
  format = (n: number) => formatCompact(n),
  monthLabel,
}: {
  rows: { label: string; value: number }[];
  format?: (n: number) => string;
  monthLabel?: (s: string) => string;
}) {
  const reduce = useReducedMotion();
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <div className="flex h-56 items-end gap-1.5 sm:gap-2">
      {rows.map((r, i) => (
        <div key={r.label} className="group flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <span className="font-mono text-[10px] text-muted opacity-0 transition-opacity group-hover:opacity-100">{format(r.value)}</span>
          <motion.div
            className="w-full rounded-t-lg"
            style={{ background: i === rows.length - 1 ? "var(--accent)" : "color-mix(in srgb, var(--fg) 18%, transparent)" }}
            initial={reduce ? false : { height: 0 }}
            animate={{ height: `${Math.max(2, (r.value / max) * 100)}%` }}
            transition={{ duration: 0.5, delay: i * 0.03 }}
            title={format(r.value)}
          />
          <span className="font-mono text-[10px] text-faint">{monthLabel ? monthLabel(r.label) : r.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Kogorta issiqlik jadvali. */
export function CohortTable({
  rows,
  weekLabel,
  sizeLabel,
}: {
  rows: { week: string; size: number; cells: (number | null)[] }[];
  weekLabel: string;
  sizeLabel: string;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-separate border-spacing-1 text-xs">
        <thead>
          <tr className="text-left font-mono text-faint">
            <th className="px-2 font-normal">{weekLabel}</th>
            <th className="px-2 font-normal">{sizeLabel}</th>
            {Array.from({ length: 8 }, (_, i) => (
              <th key={i} className="px-2 text-center font-normal">
                {i}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.week}>
              <td className="whitespace-nowrap px-2 font-mono">{r.week}</td>
              <td className="px-2 font-mono tabular-nums">{r.size}</td>
              {r.cells.map((c, i) => (
                <td
                  key={i}
                  className="rounded-md px-2 py-1.5 text-center font-mono tabular-nums"
                  style={
                    c === null
                      ? undefined
                      : {
                          background: `color-mix(in srgb, var(--accent) ${Math.round(Math.min(100, c) * 0.85)}%, transparent)`,
                          color: c > 55 ? "#0b0b0d" : undefined,
                        }
                  }
                >
                  {c === null ? "" : `${Math.round(c)}%`}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface Column<T> {
  key: string;
  label: ReactNode;
  render: (row: T) => ReactNode;
  sort?: (row: T) => number | string;
  align?: "left" | "right";
  className?: string;
}

/** Saralanadigan jadval. */
export function DataTable<T>({
  rows,
  columns,
  rowKey,
  initialSort,
  empty,
  onRowClick,
}: {
  rows: T[];
  columns: Column<T>[];
  rowKey: (row: T) => string;
  initialSort?: { key: string; dir: "asc" | "desc" };
  empty?: ReactNode;
  onRowClick?: (row: T) => void;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sort) return rows;
    const get = col.sort;
    return [...rows].sort((a, b) => {
      const va = get(a);
      const vb = get(b);
      const cmp = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [rows, columns, sort]);

  if (!rows.length) return <p className="py-6 text-center text-sm text-muted">{empty}</p>;
  return (
    <div className="-mx-2 overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border text-left">
            {columns.map((c) => (
              <th key={c.key} className={`px-2 pb-2 font-mono text-[11px] font-normal uppercase tracking-[0.06em] text-muted ${c.align === "right" ? "text-right" : ""}`}>
                {c.sort ? (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 hover:text-foreground"
                    onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key && s.dir === "desc" ? "asc" : "desc" }))}
                  >
                    {c.label}
                    {sort?.key === c.key && <span aria-hidden>{sort.dir === "desc" ? "↓" : "↑"}</span>}
                  </button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={rowKey(row)}
              className={`border-b border-border/60 last:border-0 ${onRowClick ? "cursor-pointer hover:bg-surface2" : ""}`}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} className={`px-2 py-2.5 align-top ${c.align === "right" ? "text-right font-mono tabular-nums" : ""} ${c.className ?? ""}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
