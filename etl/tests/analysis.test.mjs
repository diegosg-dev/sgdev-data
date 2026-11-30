// Tests for the browser-side analysis (src/lib/analysis.ts). Node >= 23.6 strips TS types natively.
import test from "node:test";
import assert from "node:assert/strict";
import {
  applySelection,
  bestValue,
  defaultSelection,
  effortBucket,
  EFFORT_BUCKETS,
  frontierHistory,
  frontierIds,
  toPoints,
  WEIGHTS,
} from "../../src/lib/analysis.ts";

const v = (effort, intelligence, costPerTask) => ({ effort, intelligence, costPerTask, tokensPerSecond: 100 });
const model = (key, open, releaseDate, variants) => ({
  key,
  name: key.toUpperCase(),
  creator: key.startsWith("o") ? "OpenLab" : "ClosedLab",
  openWeights: open,
  releaseDate,
  intelligence: Math.max(...variants.map((x) => x.intelligence)),
  costPerTask: 1,
  variants,
});

const MODELS = [
  model("big", false, "2026-01-01", [v("Low", 40, 1), v("High", 55, 4), v("Max", 60, 10)]),
  model("mid", false, "2026-01-08", [v(null, 50, 0.5)]),
  model("open", true, "2026-01-15", [v("Max, Based on X", 45, 2)]),
  model("tiny", null, "2026-01-15", [v("Non-reasoning", 10, 0.01)]),
];
const ALL = { keys: MODELS.map((m) => m.key), efforts: [...EFFORT_BUCKETS], weights: [...WEIGHTS] };

test("effortBucket normalises odd labels", () => {
  assert.equal(effortBucket(null), "Default");
  assert.equal(effortBucket("0902"), "Default");
  assert.equal(effortBucket("Max, Based on GLM-5.3"), "Max");
  assert.equal(effortBucket("Non-reasoning"), "Non-reasoning");
  assert.equal(effortBucket("Xhigh"), "Xhigh");
});

test("defaultSelection picks the top N by intelligence with every effort and licence", () => {
  const s = defaultSelection(MODELS, 2);
  assert.deepEqual(s.keys, ["big", "mid"]);
  assert.equal(s.efforts.length, EFFORT_BUCKETS.length);
  assert.equal(s.weights.length, WEIGHTS.length);
});

test("applySelection filters models, licences and effort levels; rep is best allowed setting", () => {
  const views = applySelection(MODELS, ALL);
  assert.deepEqual(views.map((x) => x.model.key), ["big", "mid", "open", "tiny"]);
  assert.equal(views[0].rep.effort, "Max");

  const noMax = applySelection(MODELS, { ...ALL, efforts: EFFORT_BUCKETS.filter((b) => b !== "Max") });
  assert.equal(noMax.find((x) => x.model.key === "big").rep.effort, "High");
  assert.ok(!noMax.some((x) => x.model.key === "open"), "a model with no allowed settings drops out");

  const openOnly = applySelection(MODELS, { ...ALL, weights: ["open"] });
  assert.deepEqual(openOnly.map((x) => x.model.key), ["open"]);

  const two = applySelection(MODELS, { ...ALL, keys: ["mid", "tiny"] });
  assert.deepEqual(two.map((x) => x.model.key), ["mid", "tiny"]);
});

test("frontierIds keeps points nothing beats on both cost and intelligence", () => {
  const ids = frontierIds(toPoints(applySelection(MODELS, ALL)));
  assert.deepEqual([...ids].sort(), ["big|High", "big|Max", "mid|", "tiny|Non-reasoning"].sort());
});

test("bestValue finds the cheapest setting at 90% of the top score", () => {
  const pick = bestValue(applySelection(MODELS, ALL), 0.9); // bar = 54
  assert.equal(pick.view.model.key, "big");
  assert.equal(pick.variant.effort, "High");
  assert.equal(pick.shareOfCost, 0.4);
});

test("frontierHistory counts only models released by each week", () => {
  const views = applySelection(MODELS, ALL);
  const h = frontierHistory(views, { endDate: "2026-01-22", minModels: 1, thresholds: [40, 50] });
  assert.equal(h[0].date, "2026-01-01");
  assert.equal(h.at(-1).date, "2026-01-22");
  assert.equal(h[0].cheapest[50].cost, 4); // only "big" exists: its High setting
  assert.equal(h[0].open, null);
  assert.equal(h.at(-1).cheapest[50].name, "MID");
  assert.equal(h.at(-1).open.name, "OPEN");
});
