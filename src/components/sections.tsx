/**
 * Chart sections driven by the page-wide model selection. Each one recomputes its
 * takeaway from the selected data, so the headline always matches the chart.
 */
import { useMemo, type ReactNode } from "react";
import { MODELS, SNAPSHOT_DATE } from "../lib/dataset";
import { useSelection } from "../lib/selection";
import {
  applySelection,
  bestValue,
  COST_THRESHOLDS,
  frontierHistory,
  frontierIds,
  median,
  toPoints,
  type View,
} from "../lib/analysis";
import type { OpenGapData } from "../lib/schema";
import FrontierChart from "./charts/FrontierChart";
import DollarChart from "./charts/DollarChart";
import CostCompareChart from "./charts/CostCompareChart";
import FrontierHistoryChart from "./charts/FrontierHistoryChart";
import { fmtDate, times, usd, withEffort } from "./charts/shared";

function useViews(): View[] {
  const sel = useSelection();
  return useMemo(() => applySelection(MODELS, sel), [sel]);
}

function Heading({ title, lede }: { title: string; lede?: string }) {
  return (
    <div className="space-y-2">
      <h2 className="chart-takeaway m-0 max-w-4xl">{title}</h2>
      {lede && <p className="m-0 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">{lede}</p>}
    </div>
  );
}

function Empty({ children = "No models match your selection. Add some in the model selector above." }: { children?: ReactNode }) {
  return (
    <p className="m-0 border border-dashed border-[var(--grid)] p-6 text-center font-mono text-xs text-[var(--muted)]">
      {children}
    </p>
  );
}

const pct = (x: number) => `${Math.round(x * 100)}%`;

// ---------------------------------------------------------------------------
export function HeadlineTiles({ gap }: { gap: OpenGapData["summary"] }) {
  const views = useViews();
  const top = views[0];
  const value = bestValue(views, 0.9);
  const lagMonths = gap?.lagDays != null ? Math.round(gap.lagDays / 30.44) : null;
  const tile = "space-y-2 bg-[var(--surface)] p-5";
  const eyebrow = "font-mono m-0 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]";
  return (
    <section aria-label="Headline numbers" className="grid gap-px border border-[var(--grid)] bg-[var(--grid)] md:grid-cols-3">
      <div className={tile}>
        <p className={eyebrow}>Smartest selected model</p>
        {top ? (
          <>
            <p className="chart-key-number m-0">{top.rep.intelligence}</p>
            <p className="m-0 text-sm text-[var(--text)]">{withEffort(top.model.name, top.rep.effort)}</p>
            <p className="m-0 text-sm text-[var(--muted)]">{usd(top.rep.costPerTask)} per task</p>
          </>
        ) : (
          <p className="m-0 text-sm text-[var(--muted)]">No models selected</p>
        )}
      </div>
      <div className={tile}>
        <p className={eyebrow}>Best value at 90% of the top</p>
        {value ? (
          <>
            <p className="chart-key-number m-0">{usd(value.variant.costPerTask)}</p>
            <p className="m-0 text-sm text-[var(--text)]">
              {withEffort(value.view.model.name, value.variant.effort)} · {value.variant.intelligence}
            </p>
            <p className="m-0 text-sm text-[var(--muted)]">
              {pct(value.shareOfTop)} of the score for {pct(value.shareOfCost)} of the cost
            </p>
          </>
        ) : (
          <p className="m-0 text-sm text-[var(--muted)]">—</p>
        )}
      </div>
      <div className={tile}>
        <p className={eyebrow}>Open vs closed gap · all models</p>
        {gap ? (
          <>
            <p className="chart-key-number m-0">{gap.gap} pts</p>
            <p className="m-0 text-sm text-[var(--text)]">arena.ai text, down from {gap.gapYearAgo} a year ago</p>
            <p className="m-0 text-sm text-[var(--muted)]">{lagMonths != null ? `Open is ~${lagMonths} months behind` : ""}</p>
          </>
        ) : (
          <p className="m-0 text-sm text-[var(--muted)]">—</p>
        )}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
export function FrontierSection() {
  const sel = useSelection();
  const views = useViews();
  const { points, background, frontier } = useMemo(() => {
    const points = toPoints(views);
    const chosen = new Set(views.map((v) => v.model.key));
    const others = applySelection(MODELS, { ...sel, keys: MODELS.map((m) => m.key).filter((k) => !chosen.has(k)) });
    return { points, background: toPoints(others), frontier: frontierIds(points) };
  }, [views, sel]);

  if (views.length === 0) return <Empty />;
  const top = views[0];
  const value = bestValue(views, 0.9);
  const frontierModels = new Set(points.filter((p) => frontier.has(p.id)).map((p) => p.key)).size;
  const title =
    value && value.variant !== top.rep
      ? `Past ${usd(value.variant.costPerTask)} a task, the last ${(top.rep.intelligence - value.variant.intelligence).toFixed(1)} points cost ${times(top.rep.costPerTask / value.variant.costPerTask)} more.`
      : `${withEffort(top.model.name, top.rep.effort)} leads at ${top.rep.intelligence} for ${usd(top.rep.costPerTask)} a task.`;
  const lede = `${frontier.size} of ${points.length} effort settings, from ${frontierModels} of your ${views.length} models, form the frontier; every other point is beaten on both price and score. Lines join each model's effort settings, low to max.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <FrontierChart points={points} background={background} frontier={frontier} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function DollarSection() {
  const views = useViews();
  if (views.length === 0) return <Empty />;
  const cheapest = [...views].sort((a, b) => a.rep.costPerTask - b.rep.costPerTask)[0];
  const top = views[0];
  const title =
    cheapest === top
      ? `$1 buys ${(1 / top.rep.costPerTask).toFixed(2)} tasks from ${top.model.name}.`
      : `$1 buys ${(1 / cheapest.rep.costPerTask).toFixed(1)} tasks from ${cheapest.model.name}, ${(1 / top.rep.costPerTask).toFixed(2)} from ${top.model.name}.`;
  return (
    <>
      <Heading
        title={title}
        lede="Tasks per dollar at each model's best allowed effort setting. Switch to real agent sessions to see what $1 buys in actual use."
      />
      <DollarChart views={views} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function CostSection() {
  const views = useViews();
  const both = views.filter((v) => v.model.agent?.costPerTask != null && v.model.agent.costPerTask > 0);
  if (both.length === 0) return <Empty>None of the selected models has a measured agent cost on arena.ai.</Empty>;
  const med = median(both.map((v) => v.model.agent!.costPerTask! / v.rep.costPerTask))!;
  const title =
    med < 1
      ? `A real agent session costs a median ${times(1 / med)} less than a benchmark task.`
      : `A real agent session costs a median ${times(med)} more than a benchmark task.`;
  return (
    <>
      <Heading
        title={title}
        lede={`${both.length} of your ${views.length} models have both numbers. A benchmark task is a fixed eval question at the best allowed effort setting; an agent session is real use, at the model's own setting on arena.ai.`}
      />
      <CostCompareChart views={views} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function HistorySection({ indexVersion }: { indexVersion: number | null }) {
  const views = useViews();
  const history = useMemo(() => frontierHistory(views, { endDate: SNAPSHOT_DATE }), [views]);
  if (history.length < 2) return <Empty>Select more models with release dates to see the frontier move.</Empty>;
  const mid = COST_THRESHOLDS[Math.floor(COST_THRESHOLDS.length / 2)];
  const firstMid = history.find((h) => h.cheapest[mid]);
  const lastMid = history.at(-1)!.cheapest[mid];
  const first = history[0];
  const last = history.at(-1)!;
  const title =
    firstMid && lastMid && firstMid.cheapest[mid]!.cost > lastMid.cost
      ? `Reaching intelligence ${mid} got ${times(firstMid.cheapest[mid]!.cost / lastMid.cost)} cheaper since ${fmtDate(firstMid.date)}.`
      : last.closed && first.closed
        ? `The best selected score went from ${first.closed.intelligence} to ${last.closed.intelligence}.`
        : "How the frontier moved.";
  const lede = `Best closed score ${first.closed?.intelligence ?? "—"} → ${last.closed?.intelligence ?? "—"}, best open score ${first.open?.intelligence ?? "—"} → ${last.open?.intelligence ?? "—"}. Rebuilt from release dates: each week counts only your selected models released by then, at today's scores and prices. It starts on ${fmtDate(first.date)}, once enough models exist, because the Intelligence Index v${indexVersion ?? "?"} scores few older models.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <FrontierHistoryChart history={history} thresholds={COST_THRESHOLDS} />
    </>
  );
}
