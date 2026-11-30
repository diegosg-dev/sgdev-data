import type { ReactNode } from "react";
import type { ThemePalette } from "../useThemePalette";

export const usd = (n: number | null | undefined): string => {
  if (n == null || !Number.isFinite(n)) return "—";
  if (n >= 100) return `$${Math.round(n)}`;
  if (n >= 10) return `$${n.toFixed(1)}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(3)}`;
};

/** Tick formatter for log-scale USD axes: only clean 1/2/5 steps get a label. */
export const usdTick = (n: number): string => {
  const lead = Number(n.toPrecision(1)) / 10 ** Math.floor(Math.log10(n));
  if (![1, 2, 5].includes(Math.round(lead))) return "";
  if (n >= 1) return `$${n}`;
  return `$${Number(n.toPrecision(1))}`;
};

export const weightsLabel = (open: boolean | null) =>
  open === true ? "Open weights" : open === false ? "Closed" : "Licence unknown";

export const weightsColor = (open: boolean | null, p: ThemePalette) =>
  open === true ? p.open : open === false ? p.closed : p.muted;

export const withEffort = (name: string, effort: string | null | undefined) =>
  effort ? `${name} (${effort})` : name;

export interface LegendItem {
  label: string;
  color: string;
  kind?: "dot" | "line" | "ring";
}

/** HTML legend: colored mark beside text-token label (text never wears the series color). */
export function Legend({ items }: { items: LegendItem[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 font-mono text-[11px] text-[var(--muted)]">
      {items.map((it) => (
        <li key={it.label} className="inline-flex items-center gap-1.5">
          {it.kind === "line" ? (
            <span aria-hidden className="inline-block h-[2px] w-4 rounded" style={{ background: it.color }} />
          ) : it.kind === "ring" ? (
            <span
              aria-hidden
              className="inline-block h-2.5 w-2.5 rounded-full"
              style={{ boxShadow: `inset 0 0 0 2px ${it.color}` }}
            />
          ) : (
            <span aria-hidden className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: it.color }} />
          )}
          {it.label}
        </li>
      ))}
    </ul>
  );
}

/** "5¢", "25¢", "$1", "$2.5": per-task budget labels. */
export const budgetLabel = (n: number) => (n < 1 ? `${Math.round(n * 100)}¢` : `$${n}`);

/**
 * The settings strip every chart section uses, in the same place: under the takeaway, above
 * the legend. Settings change how a chart shows the data, never which models are in it
 * (that is the page-wide model selector).
 */
export function ChartControls({ children }: { children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Chart settings"
      className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-[var(--grid)] py-2.5"
    >
      {children}
    </div>
  );
}

/** One labelled setting inside ChartControls. */
export function Setting({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]">{label}</span>
      {children}
    </div>
  );
}

/** Segmented control for a view setting. */
export function Toggle<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap border border-[var(--grid)] font-mono text-[11px]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={
            "min-h-[26px] px-2.5 py-1 uppercase tracking-[0.06em] transition-colors " +
            (value === o.value
              ? "bg-[var(--grid)] text-[var(--text)]"
              : "text-[var(--muted)] hover:bg-[color-mix(in_srgb,var(--grid)_45%,transparent)] hover:text-[var(--text)]")
          }
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Clean 1-2-5 ticks spanning [min, max] for log axes (keeps the grid quiet). */
export function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    for (const m of [1, 2, 5]) {
      const v = Number((m * 10 ** e).toPrecision(2));
      if (v >= min * 0.98 && v <= max * 1.02) out.push(v);
    }
  }
  return out;
}

/** Fit a label into `px` pixels of 11px monospace (~6.7px per char). */
export function fitLabel(text: string, px: number): string {
  const max = Math.max(4, Math.floor(px / 6.7));
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

export const MONO_CHAR_PX = 6.7;

/** Ordinal position of an effort label, so effort ladders join low → max. */
export function effortRank(effort: string | null): number {
  const e = (effort ?? "").toLowerCase();
  const order = ["non-reasoning", "minimal", "low", "medium", "reasoning", "high", "xhigh", "max"];
  const i = order.findIndex((o) => e === o || e.startsWith(o));
  return i < 0 ? 4 : i;
}

export const times = (x: number) => (x >= 10 ? `${Math.round(x)}×` : `${x.toFixed(1)}×`);

export const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
