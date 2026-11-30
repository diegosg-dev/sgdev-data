import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { OpenGapPoint } from "../../lib/schema";
import { Legend } from "./shared";
import { useThemePalette } from "../useThemePalette";

const fmtDay = (d: Date) =>
  d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Best closed vs best open arena.ai text rating per published board, gap shaded. */
export default function OpenGapChart({ series }: { series: OpenGapPoint[] }) {
  const palette = useThemePalette();
  const rows = series.map((s) => ({ ...s, d: new Date(`${s.date}T00:00:00Z`) }));
  const long = rows.flatMap((r) => [
    { d: r.d, side: "closed", score: r.closedScore, model: r.closedModel },
    { d: r.d, side: "open", score: r.openScore, model: r.openModel },
  ]);
  const last = rows.at(-1);

  return (
    <div className="space-y-3">
      <Legend
        items={[
          { label: "Best closed model", color: palette.closed, kind: "line" },
          { label: "Best open-weights model", color: palette.open, kind: "line" },
          { label: "Gap", color: palette.grid },
        ]}
      />
      <PlotFigure
        ariaLabel="Line chart of the best closed and best open-weights arena.ai text ratings over time, with the gap between them shaded."
        minHeight={360}
        deps={[series]}
        build={(width, p) => {
          const color = (side: string) => (side === "closed" ? p.closed : p.open);
          return {
            height: width < 640 ? 320 : 380,
            marginLeft: 44,
            marginRight: 16,
            marginBottom: 32,
            x: { type: "utc", label: null },
            y: { label: "↑ arena.ai text rating (style control)", grid: true, nice: true },
            marks: [
              Plot.areaY(rows, { x: "d", y1: "openScore", y2: "closedScore", fill: p.muted, fillOpacity: 0.12 }),
              Plot.line(long, { x: "d", y: "score", z: "side", stroke: (r) => color(r.side), strokeWidth: 2 }),
              ...(last
                ? [
                    Plot.dot(
                      [
                        { d: last.d, score: last.closedScore, side: "closed" },
                        { d: last.d, score: last.openScore, side: "open" },
                      ],
                      { x: "d", y: "score", r: 4, fill: (r) => color(r.side), stroke: p.surface, strokeWidth: 2 },
                    ),
                    Plot.text([last], {
                      x: "d",
                      y: (r) => (r.closedScore + r.openScore) / 2,
                      text: (r) => `${r.gap} pts`,
                      textAnchor: "end",
                      dx: -10,
                      fill: p.text,
                      fontSize: 11,
                      fontWeight: 600,
                    }),
                  ]
                : []),
              Plot.ruleX(rows, Plot.pointerX({ x: "d", stroke: p.muted, strokeOpacity: 0.5 })),
              Plot.tip(
                rows,
                Plot.pointerX({
                  x: "d",
                  y: "closedScore",
                  title: (r) =>
                    `${fmtDay(r.d)}\nClosed: ${r.closedModel} ${r.closedScore}\nOpen: ${r.openModel} ${r.openScore}\nGap: ${r.gap} pts`,
                  fill: p.surface,
                  stroke: p.grid,
                }),
              ),
            ],
          };
        }}
      />
      <div className="space-y-1 pt-2">
        <h3 className="m-0 text-sm font-semibold text-[var(--text)]">The gap itself, in rating points</h3>
        <Legend
          items={[
            { label: "8-board rolling median", color: palette.text, kind: "line" },
            { label: "Each board", color: palette.muted, kind: "line" },
          ]}
        />
        <PlotFigure
          ariaLabel="Line chart of the rating gap between the best closed and best open-weights model over time."
          minHeight={150}
          deps={[series]}
          build={(_w, p) => ({
            height: 170,
            marginLeft: 44,
            marginRight: 16,
            marginBottom: 28,
            x: { type: "utc", label: null },
            y: { label: "↑ points", grid: true, nice: true, domain: [0, Math.max(...rows.map((r) => r.gap))] },
            marks: [
              Plot.line(rows, { x: "d", y: "gap", stroke: p.muted, strokeOpacity: 0.45, strokeWidth: 1 }),
              Plot.lineY(rows, Plot.windowY({ k: 8, reduce: "median", anchor: "end" }, { x: "d", y: "gap", stroke: p.text, strokeWidth: 2 })),
              Plot.ruleY([0], { stroke: p.muted }),
              Plot.ruleX(rows, Plot.pointerX({ x: "d", stroke: p.muted, strokeOpacity: 0.5 })),
              Plot.tip(
                rows,
                Plot.pointerX({
                  x: "d",
                  y: "gap",
                  title: (r) => `${fmtDay(r.d)}\nGap: ${r.gap} pts\n${r.closedModel} vs ${r.openModel}`,
                  fill: p.surface,
                  stroke: p.grid,
                }),
              ),
            ],
          })}
        />
      </div>
    </div>
  );
}
