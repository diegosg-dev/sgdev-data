/**
 * Pure functions that turn the published model list + a user selection into chart data.
 * No runtime imports (types only), so `node --test` can load this file directly.
 */
import type { Model, Variant } from "./schema";

export const EFFORT_BUCKETS = ["Default", "Non-reasoning", "Reasoning", "Low", "Medium", "High", "Xhigh", "Max"] as const;
export type EffortBucket = (typeof EFFORT_BUCKETS)[number];

export const WEIGHTS = ["closed", "open", "unknown"] as const;
export type Weights = (typeof WEIGHTS)[number];

export const DEFAULT_TOP_N = 50;
export const COST_THRESHOLDS = [40, 50, 60];

/** Normalise an AA effort label ("Max, Based on GLM-5.3", "0902", null…) into a filter bucket. */
export function effortBucket(effort: string | null | undefined): EffortBucket {
  const first = String(effort ?? "").split(",")[0].trim().toLowerCase();
  return EFFORT_BUCKETS.find((b) => b.toLowerCase() === first) ?? "Default";
}

export const weightsOf = (open: boolean | null): Weights =>
  open === true ? "open" : open === false ? "closed" : "unknown";

export interface Selection {
  /** Selected model family keys */
  keys: string[];
  efforts: EffortBucket[];
  weights: Weights[];
}

/** Top N models by best intelligence, every effort level, every licence. */
export function defaultSelection(models: Model[], n = DEFAULT_TOP_N): Selection {
  const keys = [...models].sort((a, b) => b.intelligence - a.intelligence).slice(0, n).map((m) => m.key);
  return { keys, efforts: [...EFFORT_BUCKETS], weights: [...WEIGHTS] };
}

/** A selected model with only its allowed effort settings; `rep` is the best-scoring one. */
export interface View {
  model: Model;
  variants: Variant[];
  rep: Variant;
}

export function applySelection(models: Model[], sel: Selection): View[] {
  const keys = new Set(sel.keys);
  const efforts = new Set(sel.efforts);
  const weights = new Set(sel.weights);
  const out: View[] = [];
  for (const model of models) {
    if (!keys.has(model.key) || !weights.has(weightsOf(model.openWeights))) continue;
    const variants = model.variants.filter((v) => efforts.has(effortBucket(v.effort)));
    if (variants.length === 0) continue;
    const rep = variants.reduce((a, b) =>
      b.intelligence > a.intelligence || (b.intelligence === a.intelligence && b.costPerTask < a.costPerTask) ? b : a,
    );
    out.push({ model, variants, rep });
  }
  return out.sort((a, b) => b.rep.intelligence - a.rep.intelligence);
}

export interface Point {
  id: string;
  key: string;
  name: string;
  creator: string;
  open: boolean | null;
  effort: string | null;
  intelligence: number;
  cost: number;
  tokensPerSecond: number | null;
  release: string | null;
}

export const pointId = (key: string, effort: string | null) => `${key}|${effort ?? ""}`;

export function toPoints(views: View[]): Point[] {
  return views.flatMap(({ model, variants }) =>
    variants.map((v) => ({
      id: pointId(model.key, v.effort),
      key: model.key,
      name: model.name,
      creator: model.creator,
      open: model.openWeights,
      effort: v.effort,
      intelligence: v.intelligence,
      cost: v.costPerTask,
      tokensPerSecond: v.tokensPerSecond ?? null,
      release: model.releaseDate,
    })),
  );
}

/** Pareto frontier: walking cheapest → priciest, keep each point smarter than every cheaper one. */
export function frontierIds(points: Pick<Point, "id" | "cost" | "intelligence">[]): Set<string> {
  const sorted = [...points].sort((a, b) => a.cost - b.cost || b.intelligence - a.intelligence);
  const ids = new Set<string>();
  let best = -Infinity;
  for (const p of sorted) {
    if (p.intelligence > best) {
      ids.add(p.id);
      best = p.intelligence;
    }
  }
  return ids;
}

export interface ValuePick {
  view: View;
  variant: Variant;
  top: View;
  shareOfTop: number;
  shareOfCost: number;
}

/** Cheapest allowed effort setting of any selected model reaching `share` of the top score. */
export function bestValue(views: View[], share = 0.9): ValuePick | null {
  const top = views[0];
  if (!top) return null;
  const bar = top.rep.intelligence * share;
  let pick: { view: View; variant: Variant } | null = null;
  for (const view of views) {
    for (const variant of view.variants) {
      if (variant.intelligence < bar) continue;
      if (!pick || variant.costPerTask < pick.variant.costPerTask) pick = { view, variant };
    }
  }
  if (!pick) return null;
  return {
    ...pick,
    top,
    shareOfTop: pick.variant.intelligence / top.rep.intelligence,
    shareOfCost: pick.variant.costPerTask / top.rep.costPerTask,
  };
}

export interface HistoryPoint {
  date: string;
  closed: { intelligence: number; name: string } | null;
  open: { intelligence: number; name: string } | null;
  cheapest: Record<number, { cost: number; name: string; effort: string | null } | null>;
}

const DAY = 86_400_000;
const isoDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/**
 * Weekly frontier history rebuilt from release dates: each week counts only selected
 * models released by then, at today's scores and prices. Starts once `minModels` exist.
 */
export function frontierHistory(
  views: View[],
  { thresholds = COST_THRESHOLDS, endDate, minModels = 12 }: { thresholds?: number[]; endDate?: string; minModels?: number } = {},
): HistoryPoint[] {
  const dated = views.filter((v) => v.model.releaseDate);
  if (dated.length === 0) return [];
  const times = dated.map((v) => Date.parse(v.model.releaseDate!)).sort((a, b) => a - b);
  const start = times[Math.min(minModels, times.length) - 1];
  const end = endDate ? Date.parse(endDate) : times.at(-1)!;
  const out: HistoryPoint[] = [];
  for (let t = start; ; t += 7 * DAY) {
    const day = Math.min(t, end);
    const avail = dated.filter((v) => Date.parse(v.model.releaseDate!) <= day);
    const best = (open: boolean) => {
      const pool = avail.filter((v) => v.model.openWeights === open);
      if (pool.length === 0) return null;
      const top = pool.reduce((a, b) => (b.rep.intelligence > a.rep.intelligence ? b : a));
      return { intelligence: top.rep.intelligence, name: top.model.name };
    };
    const cheapest: HistoryPoint["cheapest"] = {};
    for (const th of thresholds) {
      let pick: { cost: number; name: string; effort: string | null } | null = null;
      for (const v of avail) {
        for (const variant of v.variants) {
          if (variant.intelligence >= th && (!pick || variant.costPerTask < pick.cost)) {
            pick = { cost: variant.costPerTask, name: v.model.name, effort: variant.effort };
          }
        }
      }
      cheapest[th] = pick;
    }
    out.push({ date: isoDay(day), closed: best(false), open: best(true), cheapest });
    if (day >= end) break;
  }
  return out;
}

export const median = (xs: number[]): number | null => {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
