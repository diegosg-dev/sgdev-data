import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalizeModelKey, isOpenWeights } from "../normalize.mjs";
import { enrichFamilies, familyKey, groupFamilies, splitVariantName } from "../families.mjs";
import { buildOpenGap, summarizeOpenGap } from "../open-gap.mjs";
import { normalizePlan, parseChatbotsHtml, planLabel } from "../fetch-aa-chatbots.mjs";
import { joinPlans, runEtl } from "../run.mjs";

const aa = (name, slug, intelligence, costPerTask, creator = "Lab") => ({
  id: slug,
  name,
  slug,
  release_date: "2026-10-01",
  model_creator: { name: creator },
  evaluations: { artificial_analysis_intelligence_index: intelligence },
  artificial_analysis_intelligence_index_cost:
    costPerTask == null ? null : { cost_per_task: { total_cost: costPerTask } },
  pricing: { price_1m_input_tokens: 1, price_1m_output_tokens: 4 },
  performance: { median_output_tokens_per_second: 100, median_time_to_first_answer_token_seconds: 2 },
});

test("isOpenWeights classifies licences and HF ids", () => {
  assert.equal(isOpenWeights({ license: "Proprietary" }), false);
  assert.equal(isOpenWeights({ license: "Apache 2.0" }), true);
  assert.equal(isOpenWeights({ license: null, huggingFaceId: "org/model" }), true);
  assert.equal(isOpenWeights({}), false);
});

test("canonicalizeModelKey keeps versions and tiers distinct", () => {
  assert.equal(canonicalizeModelKey("anthropic/claude-3.5-sonnet"), "claude-3-5-sonnet");
  assert.notEqual(canonicalizeModelKey("gpt-4o-mini"), canonicalizeModelKey("gpt-4o"));
});

test("splitVariantName drops 'Default Fallback' and keeps the effort label", () => {
  assert.deepEqual(splitVariantName("Claude Fable 5.2 (Max, Default Fallback)"), {
    base: "Claude Fable 5.2",
    effort: "Max",
  });
  assert.deepEqual(splitVariantName("Kimi K3.1 Pro"), { base: "Kimi K3.1 Pro", effort: null });
});

test("familyKey unifies effort variants, AA slugs, Arena names and OpenRouter ids", () => {
  const k = familyKey("gemini-4-neon-xhigh");
  assert.equal(k, "gemini-4-neon");
  assert.equal(familyKey("Gemini 4 Neon (High)"), k);
  assert.equal(familyKey("google/gemini-4-neon:batch"), k);
  assert.equal(familyKey("claude-sonnet-5-5-max-default-fallback"), "claude-sonnet-5-5");
  assert.notEqual(familyKey("gpt-6-2-sol"), familyKey("gpt-6-2-astra"));
});

test("groupFamilies keeps one row per family, best variant first, skips unscored", () => {
  const fams = groupFamilies([
    aa("Model A (Low)", "model-a-low", 40, 0.5),
    aa("Model A (High)", "model-a-high", 50, 2),
    aa("Model B", "model-b", 45, null), // no cost per task -> dropped
    aa("Model C", "model-c", null, 1), // no intelligence -> dropped
  ]);
  assert.equal(fams.length, 1);
  assert.equal(fams[0].name, "Model A");
  assert.equal(fams[0].effort, "High");
  assert.equal(fams[0].intelligence, 50);
  assert.deepEqual(
    fams[0].variants.map((v) => v.effort),
    ["Low", "High"],
  );
});

test("enrichFamilies: override > Arena licence > OpenRouter HF id > unknown", () => {
  const fams = groupFamilies([
    aa("Open One", "open-one", 30, 1),
    aa("Closed One", "closed-one", 30, 1),
    aa("HF One", "hf-one", 30, 1),
    aa("Mystery", "mystery", 30, 1),
    aa("Forced", "forced", 30, 1),
  ]);
  const out = enrichFamilies(fams, {
    arenaLatest: [
      { model_name: "Open One (High)", license: "MIT", rating: 1400.4 },
      { model_name: "Closed One", license: "Proprietary", rating: 1450 },
      { model_name: "Forced", license: "Proprietary", rating: 1300 },
    ],
    openRouterModels: [{ id: "lab/hf-one", hugging_face_id: "lab/HF-One" }],
    openOverrides: { forced: true },
  });
  const by = Object.fromEntries(out.map((f) => [f.key, f]));
  assert.equal(by["open-one"].openWeights, true);
  assert.equal(by["open-one"].arenaScore, 1400);
  assert.equal(by["closed-one"].openWeights, false);
  assert.equal(by["hf-one"].openWeights, true);
  assert.equal(by["mystery"].openWeights, null);
  assert.equal(by["forced"].openWeights, true);
});

test("enrichFamilies attaches best arena.ai category ratings and Agent Arena row per family", () => {
  const fams = groupFamilies([aa("Model A (High)", "model-a-high", 50, 2), aa("Model B", "model-b", 40, 1)]);
  const out = enrichFamilies(fams, {
    arenaLatest: [
      { model_name: "Model A (High)", license: "Proprietary", rating: 1500, categories: { coding: 1510.4, math: 1490 } },
      { model_name: "Model A (Max)", license: "Proprietary", rating: 1495, categories: { coding: 1520.6, hardPrompts: 1480 } },
    ],
    arenaAgent: [
      { model_name: "Model A (High)", score: 0.1, cost_per_task_p50: 1.5, rank: 3 },
      { model_name: "Model A (Max)", score: 0.2345, score_ci_lower: 0.2, cost_per_task_p50: 4.56789, rank: 1, output_tokens_per_task_p50: 1200.5 },
    ],
  });
  const a = out.find((f) => f.key === "model-a");
  assert.equal(a.arenaScore, 1500);
  assert.equal(a.arenaCoding, 1521); // best effort setting per board
  assert.equal(a.arenaMath, 1490);
  assert.equal(a.arenaHardPrompts, 1480);
  assert.equal(a.agent.score, 0.235);
  assert.equal(a.agent.effort, "Max");
  assert.equal(a.agent.costPerTask, 4.5679);
  assert.equal(a.agent.outputTokensPerTask, 1201);
  const b = out.find((f) => f.key === "model-b");
  assert.equal(b.agent, null);
  assert.equal(b.arenaCoding, null);
});

test("buildOpenGap compares open and closed leaders within each leaderboard", () => {
  const rows = [
    { leaderboard_publish_date: "2025-01-01", model_name: "c1", license: "Proprietary", rating: 1300 },
    { leaderboard_publish_date: "2025-01-01", model_name: "o1", license: "MIT", rating: 1250 },
    { leaderboard_publish_date: "2026-01-10", model_name: "c2", license: "Proprietary", rating: 1400 },
    { leaderboard_publish_date: "2026-01-10", model_name: "o2", license: "Apache 2.0", rating: 1380 },
    { leaderboard_publish_date: "2026-01-10", model_name: "o3", license: "MIT", rating: 1310 },
  ];
  const series = buildOpenGap(rows);
  assert.deepEqual(
    series.map((p) => [p.date, p.closedModel, p.openModel, p.gap]),
    [
      ["2025-01-01", "c1", "o1", 50],
      ["2026-01-10", "c2", "o2", 20],
    ],
  );
  const s = summarizeOpenGap(series);
  assert.equal(s.gap, 20);
  assert.equal(s.gapYearAgo, 50);
  assert.equal(s.lagSince, "2026-01-10"); // closed first reached 1380 on the latest board
});

test("fixture ETL writes only the published files and no raw catalog fields", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sgdev-etl-"));
  const outDir = path.join(tmp, "public");
  const snapshotDir = path.join(tmp, "snapshots");
  const { meta } = await runEtl({ fixture: true, outDir, snapshotDir, snapshotDate: "2026-01-01" });

  assert.deepEqual(fs.readdirSync(outDir).sort(), ["meta.json", "models.json", "open-gap.json", "subscriptions.json"]);
  assert.deepEqual(fs.readdirSync(snapshotDir), ["2026-01-01.json"]);

  const models = JSON.parse(fs.readFileSync(path.join(outDir, "models.json"), "utf8")).models;
  assert.equal(models.length, meta.counts.familiesScored);
  for (const m of models) {
    assert.ok(m.intelligence > 0 && m.costPerTask > 0);
    assert.ok(m.openWeights === null || typeof m.openWeights === "boolean");
    assert.ok(m.variants.length > 0 && m.variants.every((v) => v.costPerTask > 0 && "tokensPerSecond" in v));
    for (const raw of ["slug", "pricing", "evaluations", "description", "hugging_face_id"]) {
      assert.ok(!(raw in m), `raw field ${raw} leaked`);
    }
  }
  assert.ok(models.some((m) => m.agent && m.agent.score != null), "expected Agent Arena data");
  assert.ok(models.some((m) => m.arenaCoding != null), "expected arena.ai coding ratings");
  const gap = JSON.parse(fs.readFileSync(path.join(outDir, "open-gap.json"), "utf8"));
  assert.ok(gap.boards.overall.series.length >= 3);
  assert.ok(gap.boards.overall.summary, "expected an overall board summary");
  assert.equal(meta.sources.arena.license, "CC BY 4.0");

  const subs = JSON.parse(fs.readFileSync(path.join(outDir, "subscriptions.json"), "utf8"));
  assert.ok(subs.updated, "subscriptions carry a fetch date");
  assert.ok(Array.isArray(subs.plans) && subs.plans.length >= 5, "expected the fixture plans");
  assert.equal(subs.plans.length, meta.counts.subscriptionPlans);
  for (const p of subs.plans) {
    assert.ok(["free", "standard", "premium"].includes(p.tier));
    assert.ok(p.priceMonthly >= 0);
    assert.ok(!("slug" in p) && !("supportsWebSearch" in p), "raw plan fields leaked");
    assert.ok(p.api === null || (p.api.key && typeof p.api.costPerTask === "number" || p.api.costPerTask === null));
  }
  assert.equal(meta.subscriptionsUpdated, subs.updated);
});

test("normalizePlan shapes an AA chatbot row, planLabel fills in the app brand", () => {
  const p = normalizePlan({
    id: "x-plus",
    name: "Plus",
    slug: "x",
    creatorName: "X Corp",
    tier: "standard",
    priceMonthly: 20,
    priceMonthlyNotes: "billed yearly",
    modelName: "X Model (max)",
    model: { release: { slug: "x-model" } },
    intelligenceIndex: 54.321,
    featuresScore: 4.47,
    supportsWebSearch: true,
    supportsMemory: true,
  });
  assert.equal(p.name, "X Plus");
  assert.equal(p.provider, "X Corp");
  assert.equal(p.tier, "standard");
  assert.equal(p.priceMonthly, 20);
  assert.equal(p.priceNotes, "billed yearly");
  assert.equal(p.modelName, "X Model (max)");
  assert.equal(p.modelSlug, "x-model");
  assert.equal(p.modelEffort, "max");
  assert.equal(p.intelligence, 54.3);
  assert.equal(p.features.webSearch, true);
  assert.equal(p.features.mcp, false);
  assert.equal(planLabel("Ultra", "grok"), "Grok Ultra");
  assert.equal(planLabel("Claude Pro", "claude"), "Claude Pro");
});

test("parseChatbotsHtml finds the plan list in flight data, rejects a changed page", () => {
  const rows = ["a", "b", "c", "d", "e"].map((id, i) => ({ id, name: `Plan ${id}`, creatorName: "Lab", priceMonthly: i * 10 }));
  // Next.js flight data: the payload is one JSON string embedded in a JS string literal.
  const payload = JSON.stringify({ chatbots: rows }).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const html = `<script>self.__next_f.push([1,"${payload}"])</script>`;
  assert.equal(parseChatbotsHtml(html).length, rows.length);
  assert.throws(() => parseChatbotsHtml("<html>nothing here</html>"), /plan list not found/);
});

test("joinPlans matches plans to API models by slug and effort", () => {
  const plan = { modelSlug: "gpt-6-sol", modelEffort: "max", priceMonthly: 20 };
  const models = [
    {
      key: "gpt-6-sol",
      name: "GPT-6 Sol",
      openWeights: false,
      variants: [{ effort: "Max", costPerTask: 2.5 }, { effort: "High", costPerTask: 1 }],
      agent: { costPerTask: 1.4, effort: "Max" },
    },
  ];
  const [joined] = joinPlans([plan], models);
  assert.equal(joined.api.key, "gpt-6-sol");
  assert.equal(joined.api.effort, "Max");
  assert.equal(joined.api.costPerTask, 2.5);
  assert.equal(joined.api.agentCostPerTask, 1.4);

  const [miss] = joinPlans([{ modelSlug: "nope", modelEffort: null }], models);
  assert.equal(miss.api, null);
  const [offEffort] = joinPlans([{ modelSlug: "gpt-6-sol", modelEffort: "low" }], models);
  assert.equal(offEffort.api.costPerTask, null, "effort miss falls back to null cost, not another setting");
});

