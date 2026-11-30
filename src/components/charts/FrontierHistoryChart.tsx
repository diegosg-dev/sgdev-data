import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { FrontierHistoryPoint } from "../../lib/schema";
import { Legend, logTicks, usd, usdTick, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

interface Props {
  history: FrontierHistoryPoint[];
  thresholds: number[];
}

const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

/** Two small multiples sharing the time axis: best score available, and the price of a score bar. */
export default function FrontierHistoryChart({ history, thresholds }: Props) {
  const palette = useThemePalette();

  const smartest = history.flatMap((h) =>
    (["closed", "open"] as const)
      .filter((side) => h[side])
      .map((side) => ({
        date: new Date(`${h.date}T00:00:00Z`),
        side,
        intelligence: h[side]!.intelligence,
        name: h[side]!.name,
      })),
  );
  const cheapest = history.flatMap((h) =>
    thresholds
      .filter((t) => h.cheapest[t])
      .map((t) => ({
        date: new Date(`${h.date}T00:00:00Z`),
        threshold: t,
        cost: h.cheapest[t]!.cost,
        name: withEffort(h.cheapest[t]!.name, h.cheapest[t]!.effort),
      })),
  );
  const lastOf = <T extends { date: Date }>(rows: T[], key: (r: T) => unknown) => {
    const m = new Map<unknown, T>();
    for (const r of rows) m.set(key(r), r);
    return [...m.values()];
  };
  const rampFor = (t: number) => palette.ramp[Math.min(thresholds.indexOf(t), palette.ramp.length - 1)];

  return (
    <div className="grid gap-8 lg:grid-cols-2">
      <div className="space-y-3">
        <div className="space-y-1">
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Smartest model available</h3>
          <Legend
            items={[
              { label: "Closed", color: palette.closed, kind: "line" },
              { label: "Open weights", color: palette.open, kind: "line" },
            ]}
          />
        </div>
        <PlotFigure
          ariaLabel="Step chart of the highest Intelligence Index available over time, for closed and open-weights models."
          minHeight={300}
          deps={[history]}
          build={(_w, p) => {
            const color = (side: string) => (side === "closed" ? p.closed : p.open);
            return {
              height: 300,
              marginLeft: 36,
              marginRight: 16,
              marginBottom: 32,
              x: { type: "utc", label: null, ticks: 5 },
              y: { label: "↑ Intelligence Index", grid: true, nice: true },
              marks: [
                Plot.line(smartest, {
                  x: "date",
                  y: "intelligence",
                  z: "side",
                  stroke: (d) => color(d.side),
                  strokeWidth: 2,
                  curve: "step-after",
                }),
                Plot.dot(lastOf(smartest, (r) => r.side), {
                  x: "date",
                  y: "intelligence",
                  r: 4,
                  fill: (d) => color(d.side),
                  stroke: p.surface,
                  strokeWidth: 2,
                }),
                Plot.text(lastOf(smartest, (r) => r.side), {
                  x: "date",
                  y: "intelligence",
                  text: (d) => `${d.intelligence}`,
                  textAnchor: "end",
                  dx: -8,
                  dy: -10,
                  fill: p.text,
                  fontSize: 11,
                }),
                Plot.tip(
                  smartest,
                  Plot.pointer({
                    x: "date",
                    y: "intelligence",
                    title: (d) =>
                      `${fmtDay(d.date)} · ${d.side === "closed" ? "Closed" : "Open weights"}\n${d.name}: ${d.intelligence}`,
                    fill: p.surface,
                    stroke: p.grid,
                  }),
                ),
              ],
            };
          }}
        />
      </div>

      <div className="space-y-3">
        <div className="space-y-1">
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">Cheapest way to reach a score</h3>
          <Legend items={thresholds.map((t) => ({ label: `Intelligence ≥ ${t}`, color: rampFor(t), kind: "line" as const }))} />
        </div>
        <PlotFigure
          ariaLabel="Step chart of the lowest cost per task to reach Intelligence Index thresholds over time, log scale."
          minHeight={300}
          deps={[history, thresholds]}
          build={(_w, p) => {
            const ramp = (t: number) => p.ramp[Math.min(thresholds.indexOf(t), p.ramp.length - 1)];
            return {
              height: 300,
              marginLeft: 48,
              marginRight: 16,
              marginBottom: 32,
              x: { type: "utc", label: null, ticks: 5 },
              y: {
                type: "log",
                label: "↑ USD per task (log scale)",
                grid: true,
                tickFormat: usdTick,
                ticks: logTicks(Math.min(...cheapest.map((c) => c.cost)), Math.max(...cheapest.map((c) => c.cost))),
              },
              marks: [
                Plot.line(cheapest, {
                  x: "date",
                  y: "cost",
                  z: "threshold",
                  stroke: (d) => ramp(d.threshold),
                  strokeWidth: 2,
                  curve: "step-after",
                }),
                Plot.dot(lastOf(cheapest, (r) => r.threshold), {
                  x: "date",
                  y: "cost",
                  r: 4,
                  fill: (d) => ramp(d.threshold),
                  stroke: p.surface,
                  strokeWidth: 2,
                }),
                Plot.text(lastOf(cheapest, (r) => r.threshold), {
                  x: "date",
                  y: "cost",
                  text: (d) => usd(d.cost),
                  textAnchor: "end",
                  dx: -8,
                  dy: -9,
                  fill: p.text,
                  fontSize: 11,
                }),
                Plot.tip(
                  cheapest,
                  Plot.pointer({
                    x: "date",
                    y: "cost",
                    title: (d) => `${fmtDay(d.date)} · Intelligence ≥ ${d.threshold}\n${d.name}: ${usd(d.cost)} per task`,
                    fill: p.surface,
                    stroke: p.grid,
                  }),
                ),
              ],
            };
          }}
        />
      </div>
    </div>
  );
}
