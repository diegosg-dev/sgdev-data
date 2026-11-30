import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { Point } from "../../lib/analysis";
import { effortRank, Legend, logTicks, MONO_CHAR_PX, usd, usdTick, weightsColor, weightsLabel, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

interface Props {
  /** Selected models, allowed effort settings */
  points: Point[];
  /** Everything else (grey context) */
  background: Point[];
  frontier: Set<string>;
}

/**
 * Intelligence vs cost per task (log x). Each selected model's effort settings are
 * joined into a ladder; the frontier is the step line nothing beats on both axes.
 */
export default function FrontierChart({ points, background, frontier }: Props) {
  const palette = useThemePalette();
  const ladders = [...points].sort((a, b) => a.key.localeCompare(b.key) || effortRank(a.effort) - effortRank(b.effort));
  const front = points.filter((p) => frontier.has(p.id)).sort((a, b) => a.cost - b.cost);
  const all = [...points, ...background];
  const costs = all.map((p) => p.cost);
  const xMin = Math.min(...costs);
  const xMax = Math.max(...costs);

  // One label per frontier model (its best frontier point), plus the best open model.
  const labelByKey = new Map<string, Point>();
  for (const p of front) {
    const prev = labelByKey.get(p.key);
    if (!prev || p.intelligence > prev.intelligence) labelByKey.set(p.key, p);
  }
  const frontierLabels = [...labelByKey.values()];
  const bestOpen = points
    .filter((p) => p.open === true && !labelByKey.has(p.key))
    .sort((a, b) => b.intelligence - a.intelligence)[0];

  const tipText = (d: Point) =>
    `${withEffort(d.name, d.effort)}\n${d.creator} · ${weightsLabel(d.open)}\nIntelligence ${d.intelligence}\n${usd(d.cost)} per task${
      frontier.has(d.id) ? "\nOn the frontier" : ""
    }`;

  return (
    <div className="space-y-3">
      <Legend
        items={[
          { label: "Closed", color: palette.closed },
          { label: "Open weights", color: palette.open },
          { label: "Licence unknown", color: palette.muted },
          { label: "Not selected", color: palette.grid },
          { label: "Frontier of your selection", color: palette.accent, kind: "line" },
        ]}
      />
      <PlotFigure
        ariaLabel="Scatter plot of Artificial Analysis Intelligence Index against cost per task on a log scale, with the cost frontier of the selected models as a step line."
        minHeight={420}
        deps={[points, background, frontier]}
        build={(width, p) => {
          const ml = 40;
          const mr = 24;
          // Approximate pixel x of a cost, to flip labels that would run off either edge.
          const xPx = (c: number) =>
            ml + ((Math.log(c) - Math.log(xMin)) / (Math.log(xMax) - Math.log(xMin) || 1)) * (width - ml - mr);
          const labelW = (s: string) => s.length * MONO_CHAR_PX;
          const leftLabel = (d: Point) => xPx(d.cost) - 9 - labelW(withEffort(d.name, d.effort)) > 2;
          const openText = (d: Point) => `${d.name} · best open`;
          const openFitsRight = (d: Point) => xPx(d.cost) + 9 + labelW(openText(d)) < width - 2;
          const label = (data: Point[], left: boolean) =>
            Plot.text(data, {
              x: "cost",
              y: "intelligence",
              text: (d: Point) => withEffort(d.name, d.effort),
              textAnchor: left ? "end" : "start",
              dx: left ? -9 : 2,
              dy: left ? -9 : -14,
              fill: p.text,
              stroke: p.surface,
              strokeWidth: 4,
              fontSize: 11,
            });
          return {
            height: width < 640 ? 380 : 500,
            marginLeft: ml,
            marginRight: mr,
            marginTop: 16,
            marginBottom: 40,
            x: {
              type: "log",
              label: "Cost to run one Intelligence Index task (USD, log scale) →",
              tickFormat: usdTick,
              ticks: logTicks(xMin, xMax),
              grid: true,
            },
            y: { label: "↑ Intelligence Index", grid: true, nice: true },
            marks: [
              Plot.dot(background, { x: "cost", y: "intelligence", r: 3, fill: p.grid }),
              Plot.line(ladders, {
                x: "cost",
                y: "intelligence",
                z: "key",
                stroke: (d: Point) => weightsColor(d.open, p),
                strokeOpacity: 0.3,
                strokeWidth: 1.5,
              }),
              Plot.line(front, { x: "cost", y: "intelligence", curve: "step-after", stroke: p.accent, strokeWidth: 2 }),
              Plot.dot(points, {
                x: "cost",
                y: "intelligence",
                r: 4.5,
                fill: (d: Point) => weightsColor(d.open, p),
                stroke: p.surface,
                strokeWidth: 2,
              }),
              // Labels sit up-left of the frontier, where by definition no point exists;
              // near the left edge they flip to up-right.
              label(frontierLabels.filter(leftLabel), true),
              label(frontierLabels.filter((d) => !leftLabel(d)), false),
              ...(bestOpen && openFitsRight(bestOpen)
                ? [
                    Plot.text([bestOpen], {
                      x: "cost",
                      y: "intelligence",
                      text: openText,
                      textAnchor: "start",
                      dx: 9,
                      fill: p.text,
                      stroke: p.surface,
                      strokeWidth: 4,
                      fontSize: 11,
                    }),
                  ]
                : []),
              Plot.tip(all, Plot.pointer({ x: "cost", y: "intelligence", title: tipText, fill: p.surface, stroke: p.grid })),
            ],
          };
        }}
      />
    </div>
  );
}
