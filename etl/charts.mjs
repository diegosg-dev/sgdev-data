import { paretoPoints } from "./families.mjs";

const DAY = 86_400_000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const r1 = (n) => Math.round(n * 10) / 10;
const r4 = (n) => Math.round(n * 1e4) / 1e4;

/** Intelligence thresholds for the "cheapest way to reach X" history. */
export const COST_THRESHOLDS = [40, 50, 60];

/**
 * Every measured (model, effort) point for the frontier scatter.
 * Compact keys keep the file small; only fields the charts use.
 */
export function buildPoints(families, shownKeys, { minIntelligence = 20 } = {}) {
  const frontier = paretoPoints(families, { minIntelligence });
  return families.flatMap((f) =>
    f.variants
      .filter((v) => v.intelligence >= minIntelligence)
      .map((v) => ({
        key: f.key,
        name: f.name,
        creator: f.creator,
        open: f.openWeights,
        effort: v.effort,
        intelligence: r1(v.intelligence),
        cost: r4(v.costPerTask),
        release: f.releaseDate,
        shown: shownKeys.has(f.key),
        frontier: frontier.has(`${f.key}|${v.effort ?? ""}`),
      })),
  );
}

/**
 * Weekly history of the frontier, rebuilt from release dates: at each date, only
 * models released on or before it count. Scores and prices are today's, so this
 * shows when capability became available, not what it cost at launch.
 */
export function buildFrontierHistory(families, { endDate, minFamilies = 12 } = {}) {
  const dated = families.filter((f) => f.releaseDate);
  if (dated.length === 0) return [];
  const sortedDates = dated.map((f) => Date.parse(f.releaseDate)).sort((a, b) => a - b);
  const start = sortedDates[Math.min(minFamilies, sortedDates.length) - 1];
  const end = endDate ? Date.parse(endDate) : sortedDates.at(-1);

  const out = [];
  for (let t = start; t <= end + DAY * 6; t += 7 * DAY) {
    const day = Math.min(t, end);
    const avail = dated.filter((f) => Date.parse(f.releaseDate) <= day);
    const best = (open) => {
      const pool = avail.filter((f) => f.openWeights === open);
      if (pool.length === 0) return null;
      const top = pool.reduce((a, b) => (b.intelligence > a.intelligence ? b : a));
      return { intelligence: r1(top.intelligence), name: top.name };
    };
    const cheapest = {};
    for (const th of COST_THRESHOLDS) {
      let pick = null;
      for (const f of avail) {
        for (const v of f.variants) {
          if (v.intelligence >= th && (!pick || v.costPerTask < pick.cost)) {
            pick = { cost: r4(v.costPerTask), name: f.name, effort: v.effort };
          }
        }
      }
      cheapest[th] = pick;
    }
    out.push({ date: iso(day), closed: best(false), open: best(true), cheapest });
    if (day === end) break;
  }
  return out;
}
