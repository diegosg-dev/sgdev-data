import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { ChartPoint } from "../../lib/schema";
import { effortRank, Legend, logTicks, MONO_CHAR_PX, usd, usdTick, weightsColor, weightsLabel, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

interface Props {
  points: ChartPoint[];
}

/**
 * Intelligence vs cost per task (log x). Each curated model's effort settings are
 * joined into a ladder; the frontier is the step line nothing beats on both axes.
 */
export default function FrontierChart({ points }: Props) {
  const palette = useThemePalette();
  const shown = points.filter((p) => p.shown);
  // Ladders join each model's settings in effort order (low → max), not by cost.
  const ladders = [...shown].sort((a, b) => a.key.localeCompare(b.key) || effortRank(a.effort) - effortRank(b.effort));
  const costs = points.map((p) => p.cost);
  const xMin = Math.min(...costs);
  const xMax = Math.max(...costs);
  const others = points.filter((p) => !p.shown);
  const frontier = points.filter((p) => p.frontier).sort((a, b) => a.cost - b.cost);

  // One label per frontier family, on its best frontier point, plus the best open model.
  const labelByKey = new Map<string, ChartPoint>();
  for (const p of frontier) {
    const prev = labelByKey.get(p.key);
    if (!prev || p.intelligence > prev.intelligence) labelByKey.set(p.key, p);
  }
  const frontierLabels = [...labelByKey.values()];
  const bestOpen = shown
    .filter((p) => p.open === true)
    .sort((a, b) => b.intelligence - a.intelligence)[0];

  const tipText = (d: ChartPoint) =>
    `${withEffort(d.name, d.effort)}\n${d.creator} · ${weightsLabel(d.open)}\nIntelligence ${d.intelligence}\n${usd(d.cost)} per task${d.frontier ? "\nOn the frontier" : ""}`;

  return (
    <div className="space-y-3">
      <Legend
        items={[
          { label: "Closed", color: palette.closed },
          { label: "Open weights", color: palette.open },
          { label: "Other scored models", color: palette.grid },
          { label: "Frontier", color: palette.accent, kind: "line" },
        ]}
      />
      <PlotFigure
        ariaLabel="Scatter plot of Artificial Analysis Intelligence Index against cost per task on a log scale, with the cost frontier as a step line."
        minHeight={420}
        deps={[points]}
        build={(width, p) => {
          const ml = 40;
          const mr = 24;
          // Approximate pixel x of a cost, to flip labels that would run off either edge.
          const xPx = (c: number) =>
            ml + ((Math.log(c) - Math.log(xMin)) / (Math.log(xMax) - Math.log(xMin))) * (width - ml - mr);
          const labelW = (s: string) => s.length * MONO_CHAR_PX;
          const leftLabel = (d: ChartPoint) => xPx(d.cost) - 9 - labelW(withEffort(d.name, d.effort)) > 2;
          const openText = (d: ChartPoint) => `${d.name} · best open`;
          const openFitsRight = (d: ChartPoint) => xPx(d.cost) + 9 + labelW(openText(d)) < width - 2;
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
            Plot.dot(others, { x: "cost", y: "intelligence", r: 3.5, fill: p.grid }),
            Plot.line(ladders, {
              x: "cost",
              y: "intelligence",
              z: "key",
              stroke: (d: ChartPoint) => weightsColor(d.open, p),
              strokeOpacity: 0.3,
              strokeWidth: 1.5,
            }),
            Plot.line(frontier, {
              x: "cost",
              y: "intelligence",
              curve: "step-after",
              stroke: p.accent,
              strokeWidth: 2,
            }),
            Plot.dot(shown, {
              x: "cost",
              y: "intelligence",
              r: 4.5,
              fill: (d: ChartPoint) => weightsColor(d.open, p),
              stroke: p.surface,
              strokeWidth: 2,
            }),
            // Labels sit up-left of the frontier, where by definition no point exists;
            // near the left edge they flip to up-right.
            Plot.text(frontierLabels.filter(leftLabel), {
              x: "cost",
              y: "intelligence",
              text: (d: ChartPoint) => withEffort(d.name, d.effort),
              textAnchor: "end",
              dx: -9,
              dy: -9,
              fill: p.text,
              stroke: p.surface,
              strokeWidth: 4,
              fontSize: 11,
            }),
            Plot.text(frontierLabels.filter((d) => !leftLabel(d)), {
              x: "cost",
              y: "intelligence",
              text: (d: ChartPoint) => withEffort(d.name, d.effort),
              textAnchor: "start",
              dx: 2,
              dy: -14,
              fill: p.text,
              stroke: p.surface,
              strokeWidth: 4,
              fontSize: 11,
            }),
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
            Plot.tip(
              points,
              Plot.pointer({
                x: "cost",
                y: "intelligence",
                title: tipText,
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
