import * as Plot from "@observablehq/plot";
import PlotFigure from "../PlotFigure";
import type { Point } from "../../lib/analysis";
import { effortRank, Legend, logTicks, MONO_CHAR_PX, usd, usdTick, weightsColor, weightsLabel, withEffort } from "./shared";
import { useThemePalette } from "../useThemePalette";

/** A frontier point with its x value already chosen (cost per task or list price). */
export type PlotPoint = Point & { x: number };
export type CostAxis = "task" | "list";

interface Props {
  /** Selected models, allowed effort settings */
  points: PlotPoint[];
  /** Everything else (grey context) */
  background: PlotPoint[];
  frontier: Set<string>;
  axis: CostAxis;
  /** Join each model's effort settings into a ladder */
  ladders: boolean;
}

const AXIS_LABEL: Record<CostAxis, string> = {
  task: "Cost to run one Intelligence Index task (USD, log scale) →",
  list: "List price per 1M tokens, 3 input : 1 output (USD, log scale) →",
};

/**
 * Intelligence vs cost (log x). Each selected model's effort settings are joined into a
 * ladder; the frontier is the step line nothing beats on both axes.
 */
export default function FrontierChart({ points, background, frontier, axis, ladders }: Props) {
  const palette = useThemePalette();
  const ladderRows = [...points].sort((a, b) => a.key.localeCompare(b.key) || effortRank(a.effort) - effortRank(b.effort));
  const front = points.filter((p) => frontier.has(p.id)).sort((a, b) => a.x - b.x);
  const all = [...points, ...background];
  const xs = all.map((p) => p.x);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);

  // One label per frontier model (its best frontier point), plus the best open model.
  const labelByKey = new Map<string, PlotPoint>();
  for (const p of front) {
    const prev = labelByKey.get(p.key);
    if (!prev || p.intelligence > prev.intelligence) labelByKey.set(p.key, p);
  }
  const frontierLabels = [...labelByKey.values()];
  const bestOpen = points
    .filter((p) => p.open === true && !labelByKey.has(p.key))
    .sort((a, b) => b.intelligence - a.intelligence)[0];

  const tipText = (d: PlotPoint) =>
    `${withEffort(d.name, d.effort)}\n${d.creator} · ${weightsLabel(d.open)}\nIntelligence ${d.intelligence}\n${usd(d.cost)} per task · ${usd(d.listPrice)} per 1M tokens${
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
        ariaLabel={`Scatter plot of Artificial Analysis Intelligence Index against ${axis === "task" ? "cost per task" : "list price per million tokens"} on a log scale, with the frontier of the selected models as a step line.`}
        minHeight={420}
        deps={[points, background, frontier, axis, ladders]}
        build={(width, p) => {
          const ml = 40;
          const mr = 24;
          // Approximate pixel x of a value, to flip labels that would run off either edge.
          const xPx = (c: number) =>
            ml + ((Math.log(c) - Math.log(xMin)) / (Math.log(xMax) - Math.log(xMin) || 1)) * (width - ml - mr);
          const labelW = (s: string) => s.length * MONO_CHAR_PX;
          const leftLabel = (d: PlotPoint) => xPx(d.x) - 9 - labelW(withEffort(d.name, d.effort)) > 2;
          const openText = (d: PlotPoint) => `${d.name} · best open`;
          const openFitsRight = (d: PlotPoint) => xPx(d.x) + 9 + labelW(openText(d)) < width - 2;
          const label = (data: PlotPoint[], left: boolean) =>
            Plot.text(data, {
              x: "x",
              y: "intelligence",
              text: (d: PlotPoint) => withEffort(d.name, d.effort),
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
            x: { type: "log", label: AXIS_LABEL[axis], tickFormat: usdTick, ticks: logTicks(xMin, xMax), grid: true },
            y: { label: "↑ Intelligence Index", grid: true, nice: true },
            marks: [
              Plot.dot(background, { x: "x", y: "intelligence", r: 3, fill: p.grid }),
              ...(ladders
                ? [
                    Plot.line(ladderRows, {
                      x: "x",
                      y: "intelligence",
                      z: "key",
                      stroke: (d: PlotPoint) => weightsColor(d.open, p),
                      strokeOpacity: 0.3,
                      strokeWidth: 1.5,
                    }),
                  ]
                : []),
              Plot.line(front, { x: "x", y: "intelligence", curve: "step-after", stroke: p.accent, strokeWidth: 2 }),
              Plot.dot(points, {
                x: "x",
                y: "intelligence",
                r: 4.5,
                fill: (d: PlotPoint) => weightsColor(d.open, p),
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
                      x: "x",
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
              Plot.tip(all, Plot.pointer({ x: "x", y: "intelligence", title: tipText, fill: p.surface, stroke: p.grid })),
            ],
          };
        }}
      />
    </div>
  );
}
