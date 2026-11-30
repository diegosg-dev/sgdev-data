import { useState } from "react";
import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { Model } from "../../lib/schema";
import { fitLabel, Legend, Toggle, usd, weightsColor, weightsLabel, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

type Basis = "benchmark" | "agent";

interface Row {
  name: string;
  label: string;
  open: boolean | null;
  perDollar: number;
  cost: number;
  intelligence: number;
  effort: string | null;
}

const fmtCount = (n: number) => (n >= 10 ? n.toFixed(0) : n >= 1 ? n.toFixed(1) : n.toFixed(2));

/** How many tasks one dollar pays for, per model. Bars from zero, sorted. */
export default function DollarChart({ models }: { models: Model[] }) {
  const palette = useThemePalette();
  const [basis, setBasis] = useState<Basis>("benchmark");

  const rows: Row[] = models
    .map((m) => {
      const cost = basis === "benchmark" ? m.costPerTask : m.agent?.costPerTask ?? null;
      if (cost == null || cost <= 0) return null;
      const effort = basis === "benchmark" ? m.effort : m.agent?.effort ?? null;
      return {
        name: m.name,
        label: `${m.name} · ${m.intelligence}`,
        open: m.openWeights,
        perDollar: 1 / cost,
        cost,
        intelligence: m.intelligence,
        effort,
      };
    })
    .filter((r): r is Row => r !== null)
    .sort((a, b) => b.perDollar - a.perDollar);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend
          items={[
            { label: "Closed", color: palette.closed },
            { label: "Open weights", color: palette.open },
          ]}
        />
        <Toggle
          label="Cost basis"
          value={basis}
          onChange={setBasis}
          options={[
            { value: "benchmark", label: "Benchmark task · AA" },
            { value: "agent", label: "Agent session · arena.ai" },
          ]}
        />
      </div>
      <PlotFigure
        ariaLabel={`Bar chart of how many ${basis === "benchmark" ? "Intelligence Index tasks" : "agent sessions"} one dollar buys for each model.`}
        minHeight={rows.length * 24 + 60}
        deps={[basis, models]}
        build={(width, p) => {
          const ml = Math.min(230, width * 0.42);
          return {
          height: rows.length * 24 + 50,
          marginLeft: ml,
          marginRight: 56,
          marginTop: 8,
          marginBottom: 34,
          x: {
            label: basis === "benchmark" ? "Intelligence Index tasks per $1 →" : "Median agent sessions per $1 →",
            grid: true,
            nice: true,
          },
          y: { label: null, domain: rows.map((r) => r.label), tickSize: 0, tickFormat: (l: string) => fitLabel(l, ml - 10) },
          marks: [
            Plot.barX(rows, {
              x: "perDollar",
              y: "label",
              fill: (d: Row) => weightsColor(d.open, p),
              insetTop: 5,
              insetBottom: 5,
              // rounded data end, square at the baseline
              rx2: 4,
            }),
            Plot.ruleX([0], { stroke: p.muted }),
            Plot.text(rows, {
              x: "perDollar",
              y: "label",
              text: (d: Row) => fmtCount(d.perDollar),
              textAnchor: "start",
              dx: 6,
              fill: p.text,
              fontSize: 11,
            }),
            Plot.tip(
              rows,
              Plot.pointerY({
                x: "perDollar",
                y: "label",
                title: (d: Row) =>
                  `${withEffort(d.name, d.effort)} · ${weightsLabel(d.open)}\nIntelligence ${d.intelligence}\n${usd(d.cost)} per ${basis === "benchmark" ? "task" : "session"} → ${fmtCount(d.perDollar)} per $1`,
                fill: p.surface,
                stroke: p.grid,
              }),
            ),
          ],
          };
        }}
      />
      <p className="m-0 font-mono text-[11px] text-[var(--muted)]">
        The number after each name is its Intelligence Index score.
        {basis === "agent" ? " Models without a measured agent cost are omitted." : ""}
      </p>
    </div>
  );
}
