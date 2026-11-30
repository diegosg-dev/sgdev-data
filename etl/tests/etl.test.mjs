import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canonicalizeModelKey, isOpenWeights } from "../normalize.mjs";
import {
  enrichFamilies,
  familyKey,
  groupFamilies,
  paretoPoints,
  selectShowcase,
  splitVariantName,
} from "../families.mjs";
import { buildOpenGap, summarizeOpenGap } from "../open-gap.mjs";
import { runEtl } from "../run.mjs";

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

test("paretoPoints works across effort variants and respects the intelligence floor", () => {
  const fams = groupFamilies([
    aa("Cheap Junk", "cheap-junk", 5, 0.01),
    aa("Big (Low)", "big-low", 40, 1),
    aa("Big (Max)", "big-max", 60, 10),
    aa("Mid", "mid", 50, 0.5),
    aa("Bad Deal", "bad-deal", 45, 5),
  ]);
  const ids = paretoPoints(fams, { minIntelligence: 20 });
  assert.deepEqual([...ids].sort(), ["big|Max", "mid|"].sort());
});

test("selectShowcase = top N ∪ top open ∪ frontier families, sorted by intelligence", () => {
  const fams = enrichFamilies(
    groupFamilies([
      aa("A", "a", 60, 10),
      aa("B", "b", 39, 9),
      aa("C", "c", 38, 8),
      aa("Open D", "open-d", 30, 7),
      aa("Cheap E", "cheap-e", 40, 0.1),
    ]),
    { arenaLatest: [{ model_name: "Open D", license: "MIT", rating: 1300 }] },
  );
  const shown = selectShowcase(fams, { top: 1, topOpen: 1 });
  assert.deepEqual(
    shown.map((f) => f.key),
    ["a", "cheap-e", "open-d"],
  );
  assert.equal(shown.find((f) => f.key === "cheap-e").onFrontier, true);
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

test("fixture ETL writes only curated files and no raw catalog fields", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sgdev-etl-"));
  const outDir = path.join(tmp, "public");
  const snapshotDir = path.join(tmp, "snapshots");
  const { meta } = await runEtl({ fixture: true, outDir, snapshotDir, snapshotDate: "2026-01-01" });

  assert.deepEqual(fs.readdirSync(outDir).sort(), ["charts.json", "meta.json", "models.json", "open-gap.json"]);
  assert.deepEqual(fs.readdirSync(snapshotDir), ["2026-01-01.json"]);

  const models = JSON.parse(fs.readFileSync(path.join(outDir, "models.json"), "utf8")).models;
  assert.ok(models.length > 0 && models.length <= 30, `expected a short list, got ${models.length}`);
  assert.equal(meta.counts.shown, models.length);
  for (const m of models) {
    assert.ok(m.intelligence > 0 && m.costPerTask > 0);
    assert.ok(m.openWeights === null || typeof m.openWeights === "boolean");
    for (const raw of ["slug", "pricing", "evaluations", "description", "hugging_face_id"]) {
      assert.ok(!(raw in m), `raw field ${raw} leaked`);
    }
  }
  assert.ok(models.some((m) => m.agent && m.agent.score != null), "expected Agent Arena data");
  assert.ok(models.some((m) => m.arenaCoding != null), "expected arena.ai coding ratings");
  const gap = JSON.parse(fs.readFileSync(path.join(outDir, "open-gap.json"), "utf8"));
  assert.ok(gap.series.length >= 3);
  assert.equal(meta.sources.arena.license, "CC BY 4.0");
});

test("buildPoints and buildFrontierHistory derive chart data from release dates", async () => {
  const { buildPoints, buildFrontierHistory } = await import("../charts.mjs");
  const mk = (name, slug, i, cost, date) => ({ ...aa(name, slug, i, cost), release_date: date });
  const fams = enrichFamilies(
    groupFamilies([
      mk("Old Closed", "old-closed", 45, 10, "2026-01-01"),
      mk("New Cheap (Low)", "new-cheap-low", 42, 0.5, "2026-01-15"),
      mk("New Cheap (Max)", "new-cheap-max", 55, 2, "2026-01-15"),
      mk("Open One", "open-one", 30, 1, "2026-01-08"),
      mk("Tiny", "tiny", 5, 0.01, "2026-01-01"),
    ]),
    {
      arenaLatest: [
        { model_name: "Open One", license: "MIT", rating: 1300 },
        { model_name: "Old Closed", license: "Proprietary", rating: 1300 },
        { model_name: "New Cheap", license: "Proprietary", rating: 1300 },
      ],
    },
  );
  const points = buildPoints(fams, new Set(["old-closed"]));
  assert.ok(!points.some((p) => p.key === "tiny"), "points below the floor are dropped");
  assert.equal(points.find((p) => p.key === "old-closed").shown, true);
  assert.deepEqual(
    points.filter((p) => p.frontier).map((p) => `${p.key}|${p.effort}`).sort(),
    ["new-cheap|Low", "new-cheap|Max"],
  );

  const hist = buildFrontierHistory(fams, { endDate: "2026-01-22", minFamilies: 1 });
  assert.equal(hist[0].date, "2026-01-01");
  assert.equal(hist.at(-1).date, "2026-01-22");
  assert.equal(hist[0].cheapest[40].cost, 10); // only Old Closed exists
  assert.equal(hist[0].open, null);
  const last = hist.at(-1);
  assert.equal(last.cheapest[40].cost, 0.5); // the new cheap model arrived
  assert.equal(last.cheapest[50].name, "New Cheap");
  assert.equal(last.closed.intelligence, 55);
  assert.equal(last.open.name, "Open One");
});
