import fs from "node:fs";
import path from "node:path";
import type { ChartsData, Model, ModelsData, OpenGapData, SiteMeta, Variant } from "./schema";

const DATA_DIR = path.resolve(process.cwd(), "public", "data");

function readJson<T>(filename: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf8")) as T;
}

export const loadMeta = () => readJson<SiteMeta>("meta.json");
export const loadModels = () => readJson<ModelsData>("models.json");
export const loadOpenGap = () => readJson<OpenGapData>("open-gap.json");
export const loadCharts = () => readJson<ChartsData>("charts.json");

export interface ValuePick {
  model: Model;
  variant: Variant;
  /** share of the top intelligence score, 0–1 */
  shareOfTop: number;
  /** share of the top model's cost per task, 0–1 */
  shareOfCost: number;
}

/**
 * Cheapest effort setting of any model that reaches `share` of the top model's score.
 * Derived purely from fetched numbers.
 */
export function bestValue(models: Model[], share = 0.9): ValuePick | null {
  const top = models[0];
  if (!top) return null;
  const bar = top.intelligence * share;
  let pick: { model: Model; variant: Variant } | null = null;
  for (const model of models) {
    for (const variant of model.variants) {
      if (variant.intelligence < bar) continue;
      if (!pick || variant.costPerTask < pick.variant.costPerTask) pick = { model, variant };
    }
  }
  if (!pick) return null;
  return {
    ...pick,
    shareOfTop: pick.variant.intelligence / top.intelligence,
    shareOfCost: pick.variant.costPerTask / top.costPerTask,
  };
}

export const usd = (n: number | null | undefined) => {
  if (n == null) return "—";
  if (n >= 10) return `$${n.toFixed(1)}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(n >= 0.1 ? 2 : 3)}`;
};

export const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
