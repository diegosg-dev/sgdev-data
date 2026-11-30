import { canonicalizeModelKey, isOpenWeights, stripDateSuffix } from "./normalize.mjs";

const EFFORT_SUFFIX_RE =
  /-(?:high|max|xhigh|medium|low|minimal|none|thinking|reasoning|non-reasoning|adaptive|default-fallback|effort)$/;

/** Strip trailing reasoning-effort tags ("-high", "-max", "-non-reasoning", ...). */
export function stripEffortSuffix(key) {
  let prev = key;
  for (let i = 0; i < 4; i++) {
    const next = prev.replace(EFFORT_SUFFIX_RE, "");
    if (next === prev) break;
    prev = next;
  }
  return prev;
}

/** Family key shared by every effort variant of one model ("gpt-6-2-astra"). */
export function familyKey(nameOrSlug) {
  const s = String(nameOrSlug || "").replace(/:.*$/, "");
  return stripDateSuffix(stripEffortSuffix(canonicalizeModelKey(s)));
}

/** "Claude Fable 5.2 (Max, Default Fallback)" -> { base: "Claude Fable 5.2", effort: "Max" } */
export function splitVariantName(name) {
  const m = String(name || "").match(/^(.*?)\s*\(([^)]*)\)\s*$/);
  if (!m) return { base: String(name || "").trim(), effort: null };
  const effort = m[2]
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p && !/default fallback/i.test(p))
    .join(", ");
  return { base: m[1].trim(), effort: effort || null };
}

const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);

/** Flatten one AA API v2 record into the fields we use. */
export function flattenAa(m) {
  const evals = m.evaluations || {};
  const pricing = m.pricing || {};
  const perf = m.performance || {};
  const { base, effort } = splitVariantName(m.name);
  return {
    slug: String(m.slug),
    name: String(m.name),
    base,
    effort,
    creator: String(m.model_creator?.name || "Unknown"),
    releaseDate: m.release_date ? String(m.release_date).slice(0, 10) : null,
    intelligence: num(evals.artificial_analysis_intelligence_index),
    costPerTask: num(m.artificial_analysis_intelligence_index_cost?.cost_per_task?.total_cost),
    inputPrice: num(pricing.price_1m_input_tokens),
    outputPrice: num(pricing.price_1m_output_tokens),
    tokensPerSecond: num(perf.median_output_tokens_per_second),
    ttftSeconds: num(perf.median_time_to_first_answer_token_seconds),
  };
}

/**
 * Group AA variants into one row per model family.
 * Only variants with an Intelligence Index *and* a measured cost per task are usable:
 * those are the two axes everything on the site is built on.
 * The representative variant is the highest-scoring one; the others are kept as `variants`.
 */
export function groupFamilies(aaModels) {
  const byKey = new Map();
  for (const raw of aaModels) {
    if (!raw?.slug || !raw?.name) continue;
    const v = flattenAa(raw);
    if (v.intelligence == null || v.costPerTask == null || v.costPerTask <= 0) continue;
    const key = familyKey(v.slug);
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(v);
  }

  const families = [];
  for (const [key, variants] of byKey) {
    variants.sort((a, b) => b.intelligence - a.intelligence || a.costPerTask - b.costPerTask);
    const top = variants[0];
    families.push({
      key,
      name: top.base,
      creator: top.creator,
      releaseDate: variants.map((v) => v.releaseDate).filter(Boolean).sort()[0] ?? null,
      effort: top.effort,
      intelligence: top.intelligence,
      costPerTask: top.costPerTask,
      inputPrice: top.inputPrice,
      outputPrice: top.outputPrice,
      tokensPerSecond: top.tokensPerSecond,
      ttftSeconds: top.ttftSeconds,
      variants: variants
        .map((v) => ({ effort: v.effort, intelligence: v.intelligence, costPerTask: v.costPerTask }))
        .sort((a, b) => a.costPerTask - b.costPerTask),
    });
  }
  return families.sort((a, b) => b.intelligence - a.intelligence);
}

/** Keep, per family key, the row with the highest `score(row)`. */
function bestByFamily(rows, score) {
  const out = new Map();
  for (const r of rows) {
    const s = score(r);
    if (s == null || !Number.isFinite(s)) continue;
    const k = familyKey(r.model_name);
    const prev = out.get(k);
    if (!prev || s > score(prev)) out.set(k, r);
  }
  return out;
}

/** Best arena.ai text-category rating per family, e.g. { coding: 1510, math: 1480, hardPrompts: 1495 }. */
function categoryBest(arenaLatest) {
  const out = new Map();
  for (const r of arenaLatest) {
    const k = familyKey(r.model_name);
    if (!out.has(k)) out.set(k, {});
    const slot = out.get(k);
    for (const [cat, v] of Object.entries(r.categories ?? {})) {
      if (Number.isFinite(v) && (slot[cat] == null || v > slot[cat])) slot[cat] = v;
    }
  }
  return out;
}

const round3 = (n) => (n == null ? null : Math.round(n * 1000) / 1000);

/**
 * Attach open-weights status and arena.ai scores to each family.
 * Each arena number is the family's best effort setting on that board.
 * Open weights: manual override > arena.ai licence > OpenRouter Hugging Face id. Otherwise null (unknown).
 */
export function enrichFamilies(
  families,
  { arenaLatest = [], arenaAgent = [], openRouterModels = [], openOverrides = {} } = {},
) {
  const arenaByKey = bestByFamily(arenaLatest, (r) => r.rating);
  const catsByKey = categoryBest(arenaLatest);
  const agentByKey = bestByFamily(arenaAgent, (r) => r.score);
  const orByKey = new Map();
  for (const m of openRouterModels) {
    const k = familyKey(m.id);
    if (!orByKey.has(k) || m.hugging_face_id) orByKey.set(k, m);
  }

  return families.map((f) => {
    const arena = arenaByKey.get(f.key) || null;
    const or = orByKey.get(f.key) || null;
    let openWeights = null;
    if (typeof openOverrides[f.key] === "boolean") openWeights = openOverrides[f.key];
    else if (arena?.license) openWeights = isOpenWeights({ license: arena.license });
    else if (or) openWeights = Boolean(or.hugging_face_id);
    const cats = catsByKey.get(f.key) ?? {};
    const agent = agentByKey.get(f.key) || null;
    const rounded = (v) => (v == null ? null : Math.round(v));
    return {
      ...f,
      openWeights,
      arenaScore: arena ? Math.round(arena.rating) : null,
      arenaCoding: rounded(cats.coding),
      arenaMath: rounded(cats.math),
      arenaHardPrompts: rounded(cats.hardPrompts),
      agent: agent
        ? {
            score: round3(agent.score),
            ciLower: round3(agent.score_ci_lower),
            ciUpper: round3(agent.score_ci_upper),
            rank: agent.rank,
            sessions: agent.session_count,
            effort: splitVariantName(agent.model_name).effort,
            costPerTask: agent.cost_per_task_p50 != null ? Math.round(agent.cost_per_task_p50 * 1e4) / 1e4 : null,
            outputTokensPerTask: rounded(agent.output_tokens_per_task_p50),
          }
        : null,
      openRouterId: or ? or.id.replace(/:.*$/, "") : null,
    };
  });
}

/**
 * Cost/intelligence Pareto frontier over every (family, effort) point: walking from
 * cheapest to most expensive, keep each point that beats every cheaper one.
 * Points below `minIntelligence` are ignored so near-zero models can't win on price alone.
 * Returns a Set of "familyKey|effort" ids.
 */
export function paretoPoints(families, { minIntelligence = 0 } = {}) {
  const points = families.flatMap((f) =>
    f.variants.map((v) => ({ id: `${f.key}|${v.effort ?? ""}`, ...v })),
  );
  points.sort((a, b) => a.costPerTask - b.costPerTask || b.intelligence - a.intelligence);
  const ids = new Set();
  let best = -Infinity;
  for (const p of points) {
    if (p.intelligence < minIntelligence) continue;
    if (p.intelligence > best) {
      ids.add(p.id);
      best = p.intelligence;
    }
  }
  return ids;
}

/**
 * Curate the short list shown on the site:
 * top N by intelligence ∪ top M open-weights ∪ any family with a variant on the cost frontier.
 */
export function selectShowcase(families, { top = 15, topOpen = 5, minIntelligence = 20 } = {}) {
  const frontier = paretoPoints(families, { minIntelligence });
  const byIntel = [...families].sort((a, b) => b.intelligence - a.intelligence);
  const keep = new Set(byIntel.slice(0, top).map((f) => f.key));
  for (const f of byIntel.filter((f) => f.openWeights === true).slice(0, topOpen)) keep.add(f.key);
  for (const f of families) {
    if (f.variants.some((v) => frontier.has(`${f.key}|${v.effort ?? ""}`))) keep.add(f.key);
  }
  return byIntel
    .filter((f) => keep.has(f.key))
    .map((f) => {
      const variants = f.variants.map((v) => ({ ...v, onFrontier: frontier.has(`${f.key}|${v.effort ?? ""}`) }));
      return { ...f, variants, onFrontier: variants.some((v) => v.onFrontier) };
    });
}
