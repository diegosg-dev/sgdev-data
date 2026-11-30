import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { HistoryPoint } from "../../lib/analysis";
import { budgetLabel, Legend, logTicks, usd, usdTick, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

/** Right panel: the price of a score bar, or the score a budget buys. */
export type HistoryMode = "reach" | "budget";

interface Props {
  history: HistoryPoint[];
  thresholds: number[];
  budgets: number[];
  mode: HistoryMode;
}

interface Track {
  date: Date;
  /** threshold or budget */
  level: number;
  value: number;
  cost: number;
  name: string;
}

const fmtDay = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

const lastOf = <T,>(rows: T[], key: (r: T) => unknown) => {
  const m = new Map<unknown, T>();
  for (const r of rows) m.set(key(r), r);
  return [...m.values()];
};

/** Two small multiples sharing the time axis: best score available, and the price of a score bar (or the score of a budget). */
export default function FrontierHistoryChart({ history, thresholds, budgets, mode }: Props) {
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

  const levels = mode === "reach" ? thresholds : budgets;
  const tracks: Track[] = history.flatMap((h) =>
    levels.flatMap((level) => {
      const date = new Date(`${h.date}T00:00:00Z`);
      if (mode === "reach") {
        const c = h.cheapest[level];
        return c ? [{ date, level, value: c.cost, cost: c.cost, name: withEffort(c.name, c.effort) }] : [];
      }
      const s = h.smartest[level];
      return s ? [{ date, level, value: s.intelligence, cost: s.cost, name: withEffort(s.name, s.effort) }] : [];
    }),
  );
  const levelLabel = (l: number) => (mode === "reach" ? `Intelligence ≥ ${l}` : `Up to ${budgetLabel(l)} a task`);
  const rampFor = (ramp: string[], l: number) => ramp[Math.min(levels.indexOf(l), ramp.length - 1)];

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
          <h3 className="m-0 text-sm font-semibold text-[var(--text)]">
            {mode === "reach" ? "Cheapest way to reach a score" : "Smartest setting a budget buys"}
          </h3>
          <Legend items={levels.map((l) => ({ label: levelLabel(l), color: rampFor(palette.ramp, l), kind: "line" as const }))} />
        </div>
        <PlotFigure
          ariaLabel={
            mode === "reach"
              ? "Step chart of the lowest cost per task to reach Intelligence Index thresholds over time, log scale."
              : "Step chart of the highest Intelligence Index available within per-task budgets over time."
          }
          minHeight={300}
          deps={[history, mode, levels]}
          build={(_w, p) => {
            const ramp = (l: number) => rampFor(p.ramp, l);
            const values = tracks.map((t) => t.value);
            return {
              height: 300,
              marginLeft: 48,
              marginRight: 16,
              marginBottom: 32,
              x: { type: "utc", label: null, ticks: 5 },
              y:
                mode === "reach"
                  ? {
                      type: "log",
                      label: "↑ USD per task (log scale)",
                      grid: true,
                      tickFormat: usdTick,
                      ticks: values.length ? logTicks(Math.min(...values), Math.max(...values)) : undefined,
                    }
                  : { label: "↑ Intelligence Index", grid: true, nice: true },
              marks: [
                Plot.line(tracks, {
                  x: "date",
                  y: "value",
                  z: "level",
                  stroke: (d: Track) => ramp(d.level),
                  strokeWidth: 2,
                  curve: "step-after",
                }),
                Plot.dot(lastOf(tracks, (r) => r.level), {
                  x: "date",
                  y: "value",
                  r: 4,
                  fill: (d: Track) => ramp(d.level),
                  stroke: p.surface,
                  strokeWidth: 2,
                }),
                Plot.text(lastOf(tracks, (r) => r.level), {
                  x: "date",
                  y: "value",
                  text: (d: Track) => (mode === "reach" ? usd(d.value) : `${d.value}`),
                  textAnchor: "end",
                  dx: -8,
                  dy: -9,
                  fill: p.text,
                  fontSize: 11,
                }),
                Plot.tip(
                  tracks,
                  Plot.pointer({
                    x: "date",
                    y: "value",
                    title: (d: Track) =>
                      `${fmtDay(d.date)} · ${levelLabel(d.level)}\n${d.name}\n${mode === "reach" ? "" : `Intelligence ${d.value} · `}${usd(d.cost)} per task`,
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
