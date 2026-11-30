#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchArtificialAnalysisModels } from "./fetch-aa.mjs";
import { fetchArenaAgentLatest, fetchLmArenaHistory, fetchLmArenaLatest } from "./fetch-lmarena.mjs";
import { fetchOpenRouterModels } from "./fetch-openrouter.mjs";
import { enrichFamilies, groupFamilies, selectShowcase } from "./families.mjs";
import { buildOpenGap, summarizeOpenGap } from "./open-gap.mjs";
import { buildFrontierHistory, buildPoints, COST_THRESHOLDS } from "./charts.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const FIXTURES = path.join(__dirname, "fixtures");

export const SOURCES = {
  intelligence: {
    name: "Artificial Analysis",
    url: "https://artificialanalysis.ai",
    note: "Intelligence Index, cost to run the index, list prices, output speed",
  },
  arena: {
    name: "arena.ai leaderboard dataset",
    url: "https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset",
    license: "CC BY 4.0",
    note: "Text arena (style control) coding, math and hard-prompt ratings, Agent Arena score and cost per task, licences",
  },
  openRouter: {
    name: "OpenRouter",
    url: "https://openrouter.ai",
    note: "Open-weights lookup via Hugging Face ids",
  },
};

const readJson = (p, fallback) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")) : fallback);

function writeJson(file, payload) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(payload, null, 2) + "\n");
}

const round = (n, d) => (n == null ? null : Math.round(n * 10 ** d) / 10 ** d);

/** Shape a showcase family for the public JSON (rounded, no internal keys). */
function publicModel(f) {
  return {
    key: f.key,
    name: f.name,
    creator: f.creator,
    openWeights: f.openWeights,
    releaseDate: f.releaseDate,
    effort: f.effort,
    intelligence: round(f.intelligence, 1),
    arenaScore: f.arenaScore,
    arenaCoding: f.arenaCoding,
    arenaMath: f.arenaMath,
    arenaHardPrompts: f.arenaHardPrompts,
    agent: f.agent,
    costPerTask: round(f.costPerTask, 4),
    inputPrice: round(f.inputPrice, 4),
    outputPrice: round(f.outputPrice, 4),
    tokensPerSecond: round(f.tokensPerSecond, 0),
    ttftSeconds: round(f.ttftSeconds, 1),
    onFrontier: f.onFrontier,
    variants: f.variants.map((v) => ({
      effort: v.effort,
      intelligence: round(v.intelligence, 1),
      costPerTask: round(v.costPerTask, 4),
      onFrontier: v.onFrontier,
    })),
  };
}

export async function runEtl(options = {}) {
  const opts = {
    fixture: false,
    outDir: path.join(ROOT, "public", "data"),
    snapshotDir: path.join(ROOT, "data", "snapshots"),
    openOverridesPath: path.join(ROOT, "data", "open-weights-overrides.json"),
    snapshotDate: new Date().toISOString().slice(0, 10),
    ...options,
  };

  let aaModels, aaVersion, arenaLatest, arenaHistory, arenaAgent, openRouterModels;
  if (opts.fixture) {
    aaModels = readJson(path.join(FIXTURES, "aa-models.json"), []);
    aaVersion = 5;
    arenaLatest = readJson(path.join(FIXTURES, "lmarena-latest.json"), []);
    arenaHistory = readJson(path.join(FIXTURES, "lmarena-history.json"), []);
    arenaAgent = readJson(path.join(FIXTURES, "arena-agent.json"), []);
    openRouterModels = readJson(path.join(FIXTURES, "openrouter-models.json"), []);
  } else {
    console.log("Fetching Artificial Analysis, arena.ai (text latest + history, agent) and OpenRouter…");
    const [aa, latest, history, agent, or] = await Promise.all([
      fetchArtificialAnalysisModels({ apiKey: opts.aaApiKey }),
      fetchLmArenaLatest(),
      fetchLmArenaHistory(),
      fetchArenaAgentLatest(),
      fetchOpenRouterModels(),
    ]);
    if (aa.skipped) throw new Error("AA_API_KEY is required: Artificial Analysis is the primary data source.");
    ({ models: aaModels, intelligenceIndexVersion: aaVersion } = aa);
    arenaLatest = latest;
    arenaHistory = history;
    arenaAgent = agent;
    openRouterModels = or;
  }

  const openOverrides = readJson(opts.openOverridesPath, { overrides: {} }).overrides ?? {};
  const families = enrichFamilies(groupFamilies(aaModels), { arenaLatest, arenaAgent, openRouterModels, openOverrides });
  const showcase = selectShowcase(families).map(publicModel);
  if (showcase.length === 0) throw new Error("No models with both an Intelligence Index and a cost per task.");

  const charts = {
    snapshotDate: opts.snapshotDate,
    thresholds: COST_THRESHOLDS,
    points: buildPoints(families, new Set(showcase.map((m) => m.key))),
    frontierHistory: buildFrontierHistory(families, { endDate: opts.snapshotDate }),
  };

  const series = buildOpenGap(arenaHistory);
  const openGap = { summary: summarizeOpenGap(series), series };

  const meta = {
    lastUpdated: new Date().toISOString(),
    snapshotDate: opts.snapshotDate,
    arenaPublishDate: arenaLatest[0]?.leaderboard_publish_date ?? series.at(-1)?.date ?? null,
    agentPublishDate: arenaAgent[0]?.leaderboard_publish_date ?? null,
    aaIntelligenceIndexVersion: aaVersion ?? null,
    counts: {
      aaVariantsFetched: aaModels.length,
      familiesScored: families.length,
      shown: showcase.length,
    },
    sources: SOURCES,
  };

  writeJson(path.join(opts.outDir, "meta.json"), meta);
  writeJson(path.join(opts.outDir, "models.json"), { snapshotDate: opts.snapshotDate, models: showcase });
  writeJson(path.join(opts.outDir, "open-gap.json"), openGap);
  writeJson(path.join(opts.outDir, "charts.json"), charts);
  // History of exactly what the site shows (repo is public: never commit the full AA catalog).
  if (opts.snapshotDir) {
    writeJson(path.join(opts.snapshotDir, `${opts.snapshotDate}.json`), {
      snapshotDate: opts.snapshotDate,
      models: showcase.map(({ variants, ...m }) => m),
    });
  }

  return { meta, showcase, openGap, charts, families };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const args = { fixture: argv.includes("--fixture") };
  const dateIdx = argv.indexOf("--date");
  if (dateIdx >= 0 && argv[dateIdx + 1]) args.snapshotDate = argv[dateIdx + 1];
  if (args.fixture) {
    // Never overwrite real data with fixture output.
    args.outDir = path.join(ROOT, "tmp", "fixture-data");
    args.snapshotDir = null;
  }
  runEtl(args)
    .then(({ meta }) => console.log("ETL complete:", JSON.stringify(meta.counts), "→", args.outDir ?? "public/data"))
    .catch((err) => {
      console.error("ETL failed:", err);
      process.exit(1);
    });
}
