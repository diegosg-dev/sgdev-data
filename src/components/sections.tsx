/**
 * Chart sections driven by the page-wide model selection. Each one recomputes its
 * takeaway from the selected data, so the headline always matches the chart.
 * Every section keeps its view settings in the same strip (ChartControls): settings
 * change how a chart shows the data, never which models are in it.
 */
import { useMemo, useState, type ReactNode } from "react";
import { MODELS, SNAPSHOT_DATE } from "../lib/dataset";
import { useSelection } from "../lib/selection";
import {
  applySelection,
  bestValue,
  BUDGETS,
  budgetLadder,
  COST_THRESHOLDS,
  DEFAULT_BUDGET,
  frontierHistory,
  frontierIds,
  HISTORY_BUDGETS,
  median,
  rankedWithin,
  toPoints,
  type Point,
  type View,
} from "../lib/analysis";
import type { OpenGapBoard, OpenGapData } from "../lib/schema";
import { OPEN_GAP_BOARDS } from "../lib/schema";
import FrontierChart, { type CostAxis, type PlotPoint } from "./charts/FrontierChart";
import BudgetChart from "./charts/BudgetChart";
import CostCompareChart, { type CostSort } from "./charts/CostCompareChart";
import FrontierHistoryChart, { type HistoryMode } from "./charts/FrontierHistoryChart";
import OpenGapChart from "./charts/OpenGapChart";
import { budgetLabel, ChartControls, Setting, Toggle, times, usd, withEffort } from "./charts/shared";
import { fmtDate } from "./charts/shared";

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
  const [axis, setAxis] = useState<CostAxis>("task");
  const [ladders, setLadders] = useState(true);
  const { points, background, frontier } = useMemo(() => {
    // The x channel carries the chosen cost; models without a list price drop out of that view.
    const withX = (ps: Point[]) =>
      ps
        .map((p) => ({ ...p, x: axis === "task" ? p.cost : p.listPrice }))
        .filter((p): p is PlotPoint => p.x != null);
    const points = withX(toPoints(views));
    const chosen = new Set(views.map((v) => v.model.key));
    const others = applySelection(MODELS, { ...sel, keys: MODELS.map((m) => m.key).filter((k) => !chosen.has(k)) });
    return { points, background: withX(toPoints(others)), frontier: frontierIds(points) };
  }, [views, sel, axis]);

  if (views.length === 0) return <Empty />;
  const top = views[0];
  const value = bestValue(views, 0.9);
  const frontierModels = new Set(points.filter((p) => frontier.has(p.id)).map((p) => p.key)).size;
  const title =
    value && value.variant !== top.rep
      ? `Past ${usd(value.variant.costPerTask)} a task, the last ${(top.rep.intelligence - value.variant.intelligence).toFixed(1)} points cost ${times(top.rep.costPerTask / value.variant.costPerTask)} more.`
      : `${withEffort(top.model.name, top.rep.effort)} leads at ${top.rep.intelligence} for ${usd(top.rep.costPerTask)} a task.`;
  const lede = `${frontier.size} of ${points.length} effort settings, from ${frontierModels} of your ${views.length} models, form the frontier; every other point is beaten on both price and score. The x axis is what Artificial Analysis paid to run one index task; switch it to list price per 1M tokens to compare sticker prices instead.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <ChartControls>
        <Setting label="X axis">
          <Toggle
            value={axis}
            options={[
              { value: "task", label: "Per task" },
              { value: "list", label: "Per 1M tokens" },
            ]}
            onChange={setAxis}
            label="Cost axis"
          />
        </Setting>
        <Setting label="Effort ladders">
          <Toggle
            value={ladders ? "on" : "off"}
            options={[
              { value: "on", label: "On" },
              { value: "off", label: "Off" },
            ]}
            onChange={(v) => setLadders(v === "on")}
            label="Effort ladders"
          />
        </Setting>
      </ChartControls>
      <FrontierChart points={points} background={background} frontier={frontier} axis={axis} ladders={ladders} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function BudgetSection() {
  const views = useViews();
  const [budget, setBudget] = useState<number>(DEFAULT_BUDGET);
  const [split, setSplit] = useState(false);
  const ladder = useMemo(() => budgetLadder(views), [views]);
  const ranked = useMemo(() => rankedWithin(views, budget), [views, budget]);

  if (views.length === 0) return <Empty />;
  const top = views[0];
  const pick = ladder.find((r) => r.budget === budget)?.all ?? null;
  const title = pick
    ? `Up to ${budgetLabel(budget)} a task buys ${withEffort(pick.view.model.name, pick.variant.effort)}: intelligence ${pick.variant.intelligence}, ${pct(pick.variant.intelligence / top.rep.intelligence)} of the best.`
    : `No selected model costs at most ${budgetLabel(budget)} a task. Pick a bigger budget.`;
  const lede = `The ladder shows the smartest setting each per-task budget buys${split ? ", closed and open side by side" : ""}; the ranked list shows every selected model that fits ${budgetLabel(budget)} a task, each at its best allowed effort setting. The dashed line is the best score at any price.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <ChartControls>
        <Setting label="Budget per task">
          <Toggle
            value={budget}
            options={BUDGETS.map((b) => ({ value: b, label: budgetLabel(b) }))}
            onChange={setBudget}
            label="Budget per task"
          />
        </Setting>
        <Setting label="Compare">
          <Toggle
            value={split ? "split" : "all"}
            options={[
              { value: "all", label: "Overall" },
              { value: "split", label: "Closed vs open" },
            ]}
            onChange={(v) => setSplit(v === "split")}
            label="Compare sides"
          />
        </Setting>
      </ChartControls>
      <BudgetChart ladder={ladder} ranked={ranked} budget={budget} split={split} topScore={top.rep.intelligence} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function CostSection() {
  const views = useViews();
  const [sort, setSort] = useState<CostSort>("intelligence");
  const [rows, setRows] = useState(10);

  const both = views.filter((v) => v.model.agent?.costPerTask != null && v.model.agent.costPerTask > 0);
  if (both.length === 0) return <Empty>None of the selected models has a measured agent cost on arena.ai.</Empty>;
  const med = median(both.map((v) => v.model.agent!.costPerTask! / v.rep.costPerTask))!;
  const title =
    med < 1
      ? `A real agent session costs a median ${times(1 / med)} less than a benchmark task.`
      : `A real agent session costs a median ${times(med)} more than a benchmark task.`;
  const lede = `${both.length} of your ${views.length} models have both numbers. A benchmark task is a fixed eval question at the best allowed effort setting; an agent session is real use, at the model's own setting on arena.ai. The row limit keeps the smartest models; the sort picks what the dumbbells order by.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <ChartControls>
        <Setting label="Sort rows">
          <Toggle
            value={sort}
            options={[
              { value: "intelligence", label: "Smartest" },
              { value: "benchmark", label: "Bench cost" },
              { value: "ratio", label: "Real-use saving" },
            ]}
            onChange={setSort}
            label="Sort rows"
          />
        </Setting>
        <Setting label="Rows">
          <Toggle
            value={rows}
            options={[
              { value: 10, label: "10" },
              { value: 25, label: "25" },
              { value: 0, label: "All" },
            ]}
            onChange={setRows}
            label="Rows"
          />
        </Setting>
      </ChartControls>
      <CostCompareChart views={views} sort={sort} limit={rows === 0 ? null : rows} />
    </>
  );
}

// ---------------------------------------------------------------------------
export function HistorySection({ indexVersion }: { indexVersion: number | null }) {
  const views = useViews();
  const [mode, setMode] = useState<HistoryMode>("reach");
  const history = useMemo(() => frontierHistory(views, { endDate: SNAPSHOT_DATE }), [views]);
  if (history.length < 2) return <Empty>Select more models with release dates to see the frontier move.</Empty>;
  const mid = COST_THRESHOLDS[Math.floor(COST_THRESHOLDS.length / 2)];
  const firstMid = history.find((h) => h.cheapest[mid]);
  const lastMid = history.at(-1)!.cheapest[mid];
  const first = history[0];
  const last = history.at(-1)!;
  const reachTitle =
    firstMid && lastMid && firstMid.cheapest[mid]!.cost > lastMid.cost
      ? `Reaching intelligence ${mid} got ${times(firstMid.cheapest[mid]!.cost / lastMid.cost)} cheaper since ${fmtDate(firstMid.date)}.`
      : last.closed && first.closed
        ? `The best selected score went from ${first.closed.intelligence} to ${last.closed.intelligence}.`
        : "How the frontier moved.";
  const firstBudget = history.find((h) => h.smartest[DEFAULT_BUDGET]);
  const lastBudget = history.at(-1)!.smartest[DEFAULT_BUDGET];
  const budgetTitle =
    firstBudget && lastBudget && lastBudget.intelligence > firstBudget.intelligence
      ? `${budgetLabel(DEFAULT_BUDGET)} a task buys intelligence ${lastBudget.intelligence} today, up ${(lastBudget.intelligence - firstBudget.intelligence).toFixed(1)} since ${fmtDate(firstBudget.date)}.`
      : "How the frontier moved.";
  const title = mode === "reach" ? reachTitle : budgetTitle;
  const lede = `Best closed score ${first.closed?.intelligence ?? "—"} → ${last.closed?.intelligence ?? "—"}, best open score ${first.open?.intelligence ?? "—"} → ${last.open?.intelligence ?? "—"}. The right panel tracks the ${mode === "reach" ? "cheapest way to reach a score" : `smartest setting within ${HISTORY_BUDGETS.map(budgetLabel).join(", ")} a task`}. Rebuilt from release dates: each week counts only your selected models released by then, at today's scores and prices. It starts on ${fmtDate(first.date)}, once enough models exist, because the Intelligence Index v${indexVersion ?? "?"} scores few older models.`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <ChartControls>
        <Setting label="Right panel">
          <Toggle
            value={mode}
            options={[
              { value: "reach", label: "Price of a score" },
              { value: "budget", label: "Score of a budget" },
            ]}
            onChange={setMode}
            label="Right panel mode"
          />
        </Setting>
      </ChartControls>
      <FrontierHistoryChart history={history} thresholds={COST_THRESHOLDS} budgets={HISTORY_BUDGETS} mode={mode} />
    </>
  );
}

// ---------------------------------------------------------------------------
const BOARD_LABEL: Record<OpenGapBoard, string> = {
  overall: "Overall",
  coding: "Coding",
  math: "Math",
  hardPrompts: "Hard prompts",
};

/** Open vs closed weights, per arena.ai text category. Whole leaderboard, selection-free. */
export function OpenGapSection({ boards }: { boards: OpenGapData["boards"] }) {
  const [board, setBoard] = useState<OpenGapBoard>("overall");
  const entries = OPEN_GAP_BOARDS.filter((k) => (boards[k]?.series.length ?? 0) > 0);
  const current = entries.includes(board) ? board : (entries[0] ?? "overall");
  const data = boards[current];

  if (!data) return <Empty>No arena.ai leaderboard history available.</Empty>;
  const gap = data.summary;
  const lagMonths = gap?.lagDays != null ? Math.round(gap.lagDays / 30.44) : null;
  const title = gap
    ? `Open weights trail by ${gap.gap} points on the ${BOARD_LABEL[current]} board, down from ${gap.gapYearAgo} a year ago.`
    : `Open vs closed on the ${BOARD_LABEL[current]} board.`;
  const lede = `Best open-weights vs best closed model on each published arena.ai ${BOARD_LABEL[current].toLowerCase()} leaderboard. The gap is measured within one board, so it is on one rating scale.${
    gap?.lagSince
      ? ` Closed models first scored today's best open rating on ${fmtDate(gap.lagSince)}, about ${lagMonths} months ago (that comparison spans boards, which can drift).`
      : ""
  }`;
  return (
    <>
      <Heading title={title} lede={lede} />
      <ChartControls>
        <Setting label="Board">
          <Toggle
            value={current}
            options={entries.map((k) => ({ value: k, label: BOARD_LABEL[k] }))}
            onChange={setBoard}
            label="arena.ai board"
          />
        </Setting>
      </ChartControls>
      <OpenGapChart series={data.series} />
    </>
  );
}
