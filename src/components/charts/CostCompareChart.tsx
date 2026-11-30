import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { View } from "../../lib/analysis";
import { fitLabel, Legend, logTicks, usd, usdTick, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

interface Row {
  name: string;
  bench: number;
  agent: number;
  benchEffort: string | null;
  agentEffort: string | null;
}

/** Dumbbell: AA benchmark cost per task vs arena.ai median agent-session cost, per model. */
export default function CostCompareChart({ views }: { views: View[] }) {
  const palette = useThemePalette();
  const rows: Row[] = views
    .filter(({ model: m }) => m.agent?.costPerTask != null && m.agent.costPerTask > 0)
    .map(({ model: m, rep }) => ({
      name: m.name,
      bench: rep.costPerTask,
      agent: m.agent!.costPerTask!,
      benchEffort: rep.effort,
      agentEffort: m.agent!.effort,
    }))
    .sort((a, b) => b.bench - a.bench);

  const long = rows.flatMap((r) => [
    { ...r, kind: "Benchmark task (AA)", cost: r.bench, effort: r.benchEffort },
    { ...r, kind: "Agent session (arena.ai)", cost: r.agent, effort: r.agentEffort },
  ]);

  return (
    <div className="space-y-3">
      <Legend
        items={[
          { label: "Benchmark task · Artificial Analysis", color: palette.muted, kind: "ring" },
          { label: "Real agent session (median) · arena.ai", color: palette.accent },
        ]}
      />
      <PlotFigure
        ariaLabel="Dumbbell chart comparing each model's benchmark cost per task with its median real agent-session cost, log scale."
        minHeight={rows.length * 24 + 60}
        deps={[views]}
        build={(width, p) => {
          const ml = Math.min(180, width * 0.36);
          const all = rows.flatMap((r) => [r.bench, r.agent]);
          return {
          height: rows.length * 24 + 50,
          marginLeft: ml,
          marginRight: 24,
          marginTop: 8,
          marginBottom: 34,
          x: {
            type: "log",
            label: "USD per task (log scale) →",
            tickFormat: usdTick,
            ticks: logTicks(Math.min(...all), Math.max(...all)),
            grid: true,
          },
          y: { label: null, domain: rows.map((r) => r.name), tickSize: 0, tickFormat: (l: string) => fitLabel(l, ml - 10) },
          marks: [
            Plot.link(rows, { x1: "bench", x2: "agent", y1: "name", y2: "name", stroke: p.grid, strokeWidth: 2 }),
            Plot.dot(rows, { x: "bench", y: "name", r: 5, stroke: p.muted, strokeWidth: 2, fill: p.surface }),
            Plot.dot(rows, { x: "agent", y: "name", r: 6, fill: p.accent, stroke: p.surface, strokeWidth: 2 }),
            Plot.tip(
              long,
              Plot.pointer({
                x: "cost",
                y: "name",
                title: (d: (typeof long)[number]) =>
                  `${withEffort(d.name, d.effort)}\n${d.kind}: ${usd(d.cost)}\nBenchmark ${usd(d.bench)} · agent ${usd(d.agent)}`,
                fill: p.surface,
                stroke: p.grid,
              }),
            ),
          ],
          };
        }}
      />
    </div>
  );
}
