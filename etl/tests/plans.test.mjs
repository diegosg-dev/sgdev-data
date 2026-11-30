// Tests for the subscription-plan helpers (src/lib/plans.ts).
import test from "node:test";
import assert from "node:assert/strict";
import { apiCost, priceLabel, smartestPlan, usesForFee } from "../../src/lib/plans.ts";

const plan = (over = {}) => ({
  id: "x",
  name: "X Plus",
  provider: "X Corp",
  tier: "standard",
  priceMonthly: 20,
  priceNotes: null,
  modelName: "X Model",
  modelSlug: "x-model",
  modelEffort: "max",
  modelNotes: null,
  intelligence: 55,
  featuresScore: 4,
  features: {
    webSearch: true,
    deepResearch: true,
    codeInterpreter: false,
    imageGeneration: false,
    videoGeneration: false,
    voice: false,
    memory: false,
    mcp: false,
  },
  url: null,
  api: null,
  ...over,
});

test("apiCost reads the plan's own API cost per use, per basis", () => {
  const p = plan({ api: { key: "x-model", name: "X Model", openWeights: false, effort: "Max", costPerTask: 2.5, agentCostPerTask: 1.4, agentEffort: "Max" } });
  assert.equal(apiCost(p, "benchmark"), 2.5);
  assert.equal(apiCost(p, "agent"), 1.4);
  assert.equal(apiCost(plan(), "benchmark"), null); // no API match
  assert.equal(apiCost(plan({ api: { costPerTask: 0, agentCostPerTask: null } }), "benchmark"), null); // zero / missing cost
});

test("usesForFee divides the monthly fee by the per-use cost; free plans buy nothing", () => {
  const p = plan({ api: { costPerTask: 2.5, agentCostPerTask: 1.4 } });
  assert.equal(usesForFee(p, "benchmark"), 8);
  assert.equal(usesForFee(p, "agent"), 20 / 1.4);
  assert.equal(usesForFee(plan({ priceMonthly: 0 }), "benchmark"), null);
  assert.equal(usesForFee(plan(), "agent"), null);
});

test("smartestPlan picks the highest intelligence, ties broken by price", () => {
  const plans = [
    plan({ id: "a", intelligence: 55, priceMonthly: 20 }),
    plan({ id: "b", intelligence: 60, priceMonthly: 200 }),
    plan({ id: "c", intelligence: 60, priceMonthly: 100 }),
    plan({ id: "d", intelligence: null, priceMonthly: 0 }),
  ];
  assert.equal(smartestPlan(plans).id, "c");
  assert.equal(smartestPlan([plans[3]]), null);
  assert.equal(smartestPlan([]), null);
});

test("priceLabel renders free and rounded dollar prices", () => {
  assert.equal(priceLabel(0), "Free");
  assert.equal(priceLabel(20), "$20");
  assert.equal(priceLabel(19.99), "$19.99");
  assert.equal(priceLabel(14.5), "$14.50");
});
