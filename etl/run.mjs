#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchArtificialAnalysisModels } from "./fetch-aa.mjs";
import { AA_CHATBOTS_URL, fetchAaChatbots, normalizePlan } from "./fetch-aa-chatbots.mjs";
import { fetchArenaAgentLatest, fetchLmArenaHistory, fetchLmArenaLatest } from "./fetch-lmarena.mjs";
import { fetchOpenRouterModels } from "./fetch-openrouter.mjs";
import { enrichFamilies, familyKey, groupFamilies } from "./families.mjs";
import { buildOpenGapBoards } from "./open-gap.mjs";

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
  subscriptions: {
    name: "Artificial Analysis chatbot comparison",
    url: AA_CHATBOTS_URL,
    note: "Consumer subscription plans: monthly price, default model and its Intelligence Index, feature score",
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

/** Shape a model family for the public JSON (rounded, no internal keys). */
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
    variants: f.variants.map((v) => ({
      effort: v.effort,
      intelligence: round(v.intelligence, 1),
      costPerTask: round(v.costPerTask, 4),
      tokensPerSecond: round(v.tokensPerSecond, 0),
    })),
  };
}

/**
 * Join each subscription plan to the API data for the same model and effort setting, so the
 * page can compare a flat monthly fee with paying per task.
 */
export function joinPlans(plans, models) {
  const byKey = new Map(models.map((m) => [m.key, m]));
  const effortOf = (e) => String(e ?? "").toLowerCase();
  return plans.map((p) => {
    const m = p.modelSlug ? byKey.get(familyKey(p.modelSlug)) : null;
    const v = m?.variants.find((x) => effortOf(x.effort) === effortOf(p.modelEffort));
    return {
      ...p,
      api: m
        ? {
            key: m.key,
            name: m.name,
            openWeights: m.openWeights,
            effort: v ? v.effort : null,
            costPerTask: v ? v.costPerTask : null,
            agentCostPerTask: m.agent?.costPerTask ?? null,
            agentEffort: m.agent?.effort ?? null,
          }
        : null,
    };
  });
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

  let aaModels, aaVersion, arenaLatest, arenaHistory, arenaAgent, openRouterModels, plans;
  let plansUpdated = new Date().toISOString();
  if (opts.fixture) {
    aaModels = readJson(path.join(FIXTURES, "aa-models.json"), []);
    aaVersion = 5;
    arenaLatest = readJson(path.join(FIXTURES, "lmarena-latest.json"), []);
    arenaHistory = readJson(path.join(FIXTURES, "lmarena-history.json"), []);
    arenaAgent = readJson(path.join(FIXTURES, "arena-agent.json"), []);
    openRouterModels = readJson(path.join(FIXTURES, "openrouter-models.json"), []);
    plans = readJson(path.join(FIXTURES, "aa-chatbots.json"), []).map(normalizePlan);
  } else {
    console.log("Fetching Artificial Analysis (models + chatbot plans), arena.ai (text latest + history, agent) and OpenRouter…");
    const [aa, latest, history, agent, or, chatbots] = await Promise.all([
      fetchArtificialAnalysisModels({ apiKey: opts.aaApiKey }),
      fetchLmArenaLatest(),
      fetchLmArenaHistory(),
      fetchArenaAgentLatest(),
      fetchOpenRouterModels(),
      fetchAaChatbots().catch((err) => err),
    ]);
    if (chatbots instanceof Error) {
      // The plan table is scraped from a web page, so a layout change must not break the refresh:
      // keep the last good copy and say so.
      const prev = readJson(path.join(opts.outDir, "subscriptions.json"), null);
      console.warn(`Subscription plans: ${chatbots.message}. ${prev ? "Keeping the previous copy." : "No previous copy."}`);
      plans = (prev?.plans ?? []).map(({ api, ...p }) => p);
      plansUpdated = prev?.updated ?? null;
    } else {
      plans = chatbots;
    }
    if (aa.skipped) throw new Error("AA_API_KEY is required: Artificial Analysis is the primary data source.");
    ({ models: aaModels, intelligenceIndexVersion: aaVersion } = aa);
    arenaLatest = latest;
    arenaHistory = history;
    arenaAgent = agent;
    openRouterModels = or;
  }

  const openOverrides = readJson(opts.openOverridesPath, { overrides: {} }).overrides ?? {};
  const families = enrichFamilies(groupFamilies(aaModels), { arenaLatest, arenaAgent, openRouterModels, openOverrides });
  // Every scored family goes out; the page's model selector picks what to show.
  const models = families.map(publicModel);
  if (models.length === 0) throw new Error("No models with both an Intelligence Index and a cost per task.");

  const boards = buildOpenGapBoards(arenaHistory);
  const openGap = { summary: boards.overall?.summary ?? null, boards };
  const subscriptions = { updated: plansUpdated, plans: joinPlans(plans, models) };

  const meta = {
    lastUpdated: new Date().toISOString(),
    snapshotDate: opts.snapshotDate,
    arenaPublishDate: arenaLatest[0]?.leaderboard_publish_date ?? boards.overall?.series.at(-1)?.date ?? null,
    agentPublishDate: arenaAgent[0]?.leaderboard_publish_date ?? null,
    aaIntelligenceIndexVersion: aaVersion ?? null,
    counts: {
      aaVariantsFetched: aaModels.length,
      familiesScored: families.length,
      subscriptionPlans: plans.length,
    },
    subscriptionsUpdated: plansUpdated,
    sources: SOURCES,
  };

  writeJson(path.join(opts.outDir, "meta.json"), meta);
  writeJson(path.join(opts.outDir, "models.json"), { snapshotDate: opts.snapshotDate, models });
  writeJson(path.join(opts.outDir, "open-gap.json"), openGap);
  writeJson(path.join(opts.outDir, "subscriptions.json"), subscriptions);
  fs.rmSync(path.join(opts.outDir, "charts.json"), { force: true }); // superseded: charts derive from models.json
  // Weekly history of the scored families the site publishes (never the raw AA / OpenRouter catalog).
  if (opts.snapshotDir) {
    writeJson(path.join(opts.snapshotDir, `${opts.snapshotDate}.json`), {
      snapshotDate: opts.snapshotDate,
      models,
      subscriptions: subscriptions.plans.map(({ id, name, provider, tier, priceMonthly, modelName, intelligence }) => ({
        id,
        name,
        provider,
        tier,
        priceMonthly,
        modelName,
        intelligence,
      })),
    });
  }

  return { meta, models, openGap, subscriptions, families };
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
