import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { BudgetPick, LadderRow } from "../../lib/analysis";
import { budgetLabel, fitLabel, Legend, usd, weightsColor, weightsLabel, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

interface Props {
  ladder: LadderRow[];
  ranked: BudgetPick[];
  budget: number;
  /** Closed and open side by side instead of the overall best */
  split: boolean;
  /** Best score at any price, drawn as a reference line */
  topScore: number;
}

interface Bar {
  budget: string;
  side: "all" | "closed" | "open";
  intelligence: number;
  name: string;
  effort: string | null;
  cost: number;
  open: boolean | null;
  selected: boolean;
}

const SIDE_LABEL = { all: "Best", closed: "Closed", open: "Open weights" } as const;
const MAX_RANKED = 12;

/** Left: the smartest setting each per-task budget buys. Right: everything the chosen budget buys. */
export default function BudgetChart({ ladder, ranked, budget, split, topScore }: Props) {
  const palette = useThemePalette();
  const sides = split ? (["closed", "open"] as const) : (["all"] as const);
  const bars: Bar[] = ladder.flatMap((row) =>
    sides.flatMap((side) => {
      const pick = row[side];
      if (!pick) return [];
      return [
        {
          budget: budgetLabel(row.budget),
          side,
          intelligence: pick.variant.intelligence,
          name: pick.view.model.name,
          effort: pick.variant.effort,
          cost: pick.variant.costPerTask,
          open: pick.view.model.openWeights,
          selected: row.budget === budget,
        },
      ];
    }),
  );
  const budgets = ladder.map((r) => budgetLabel(r.budget));
  const shown = ranked.slice(0, MAX_RANKED);
  const rowH = 26;

  return (
    <div className="space-y-3">
      <Legend
        items={[
          { label: "Closed", color: palette.closed },
          { label: "Open weights", color: palette.open },
          { label: "Licence unknown", color: palette.muted },
          { label: "Best at any price", color: palette.muted, kind: "line" },
        ]}
      />
      <div className="grid gap-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="space-y-2">
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Smartest setting each budget buys</h3>
          <PlotFigure
            ariaLabel={`Column chart of the highest Intelligence Index reachable at each per-task budget${split ? ", closed and open-weights models side by side" : ""}.`}
            minHeight={340}
            deps={[ladder, budget, split, topScore]}
            build={(width, p) => ({
              height: 340,
              marginLeft: 36,
              marginRight: 8,
              marginTop: 18,
              marginBottom: 36,
              fx: { domain: budgets, label: "Budget per task →", padding: split ? 0.12 : 0.08, labelAnchor: "right" },
              x: { domain: sides as unknown as string[], axis: null, padding: split ? 0.12 : 0.22 },
              y: { label: "↑ Intelligence Index", grid: true, domain: [0, Math.ceil((topScore + 4) / 10) * 10] },
              marks: [
                Plot.ruleY([topScore], { stroke: p.muted, strokeWidth: 1 }),
                Plot.barY(bars, {
                  fx: "budget",
                  x: "side",
                  y: "intelligence",
                  fill: (d: Bar) => weightsColor(d.open, p),
                  fillOpacity: (d: Bar) => (d.selected ? 1 : 0.35),
                  ry2: 3,
                }),
                Plot.ruleY([0], { stroke: p.muted }),
                Plot.text(
                  bars.filter((b) => b.selected),
                  {
                    fx: "budget",
                    x: "side",
                    y: "intelligence",
                    text: (d: Bar) => `${d.intelligence}`,
                    dy: -8,
                    fill: p.text,
                    fontSize: width < 520 && split ? 9 : 11,
                    fontWeight: 600,
                  },
                ),
                Plot.tip(
                  bars,
                  Plot.pointer({
                    fx: "budget",
                    x: "side",
                    y: "intelligence",
                    title: (d: Bar) =>
                      `Up to ${d.budget} a task · ${SIDE_LABEL[d.side]}\n${withEffort(d.name, d.effort)}\nIntelligence ${d.intelligence} · ${usd(d.cost)} per task`,
                    fill: p.surface,
                    stroke: p.grid,
                  }),
                ),
              ],
            })}
          />
        </div>

        <div className="space-y-2">
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
            What {budgetLabel(budget)} a task buys
            <span className="font-mono ml-2 text-[11px] font-normal text-[var(--muted)]">
              {ranked.length > MAX_RANKED ? `top ${MAX_RANKED} of ${ranked.length} models` : `${ranked.length} models`}
            </span>
          </h3>
          {shown.length === 0 ? (
            <p className="m-0 border border-dashed border-[var(--grid)] p-6 text-center font-mono text-xs text-[var(--muted)]">
              No selected model has a setting this cheap. Pick a bigger budget.
            </p>
          ) : (
            <PlotFigure
              ariaLabel={`Bar chart of the selected models' best Intelligence Index within ${budgetLabel(budget)} per task.`}
              minHeight={shown.length * rowH + 50}
              deps={[ranked, budget, topScore]}
              build={(width, p) => {
                const ml = Math.min(190, width * 0.4);
                const label = (d: BudgetPick) => withEffort(d.view.model.name, d.variant.effort);
                return {
                  height: shown.length * rowH + 46,
                  marginLeft: ml,
                  marginRight: 92,
                  marginTop: 8,
                  marginBottom: 34,
                  x: { label: "Intelligence Index →", grid: true, domain: [0, Math.ceil((topScore + 4) / 10) * 10] },
                  y: { label: null, domain: shown.map(label), tickSize: 0, tickFormat: (l: string) => fitLabel(l, ml - 10) },
                  marks: [
                    Plot.ruleX([topScore], { stroke: p.muted, strokeWidth: 1 }),
                    Plot.barX(shown, {
                      x: (d: BudgetPick) => d.variant.intelligence,
                      y: label,
                      fill: (d: BudgetPick) => weightsColor(d.view.model.openWeights, p),
                      insetTop: 6,
                      insetBottom: 6,
                      rx2: 3,
                    }),
                    Plot.ruleX([0], { stroke: p.muted }),
                    Plot.text(shown, {
                      x: (d: BudgetPick) => d.variant.intelligence,
                      y: label,
                      text: (d: BudgetPick) => `${d.variant.intelligence} · ${usd(d.variant.costPerTask)}`,
                      textAnchor: "start",
                      dx: 6,
                      fill: p.text,
                      fontSize: 11,
                    }),
                    Plot.tip(
                      shown,
                      Plot.pointerY({
                        x: (d: BudgetPick) => d.variant.intelligence,
                        y: label,
                        title: (d: BudgetPick) =>
                          `${label(d)} · ${weightsLabel(d.view.model.openWeights)}\nIntelligence ${d.variant.intelligence} (${Math.round((d.variant.intelligence / topScore) * 100)}% of the best)\n${usd(d.variant.costPerTask)} per task → ${(1 / d.variant.costPerTask).toFixed(1)} tasks per $1`,
                        fill: p.surface,
                        stroke: p.grid,
                      }),
                    ),
                  ],
                };
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
