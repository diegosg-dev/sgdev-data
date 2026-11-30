import { isOpenWeights } from "./normalize.mjs";

const DAY = 86_400_000;

/**
 * From arena.ai's full text leaderboard history, build the best-closed vs best-open series.
 * `gap` compares the two leaders inside the same published leaderboard (same rating scale).
 */
export function buildOpenGap(arenaHistory, category = "overall") {
  const byDate = new Map();
  for (const r of arenaHistory) {
    if ((r.category ?? "overall") !== category) continue;
    if (!r.leaderboard_publish_date || !r.model_name || !Number.isFinite(r.rating)) continue;
    const d = r.leaderboard_publish_date;
    if (!byDate.has(d)) byDate.set(d, { closed: null, open: null });
    const slot = byDate.get(d);
    const side = isOpenWeights({ license: r.license }) ? "open" : "closed";
    if (!slot[side] || r.rating > slot[side].rating) slot[side] = r;
  }

  return [...byDate.entries()]
    .filter(([, s]) => s.closed && s.open)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, s]) => ({
      date,
      closedScore: Math.round(s.closed.rating),
      closedModel: s.closed.model_name,
      openScore: Math.round(s.open.rating),
      openModel: s.open.model_name,
      gap: Math.round(s.closed.rating - s.open.rating),
    }));
}

/**
 * Summary numbers for the headline: current gap, gap a year earlier, and how many
 * days ago the closed leader first scored what the open leader scores today.
 */
export function summarizeOpenGap(series) {
  if (series.length === 0) return null;
  const last = series.at(-1);
  const lastT = Date.parse(last.date);
  const yearAgo = [...series].reverse().find((p) => Date.parse(p.date) <= lastT - 365 * DAY) ?? series[0];
  const caughtUp = series.find((p) => p.closedScore >= last.openScore);
  return {
    date: last.date,
    gap: last.gap,
    gapYearAgo: yearAgo.gap,
    yearAgoDate: yearAgo.date,
    lagDays: caughtUp ? Math.round((lastT - Date.parse(caughtUp.date)) / DAY) : null,
    lagSince: caughtUp?.date ?? null,
  };
}

/** Open-vs-closed series + summary for each history board ({ overall, coding, math, hardPrompts }). */
export function buildOpenGapBoards(arenaHistory, boards = { overall: "overall", coding: "coding", math: "math", hard_prompts: "hardPrompts" }) {
  const out = {};
  for (const [category, key] of Object.entries(boards)) {
    const series = buildOpenGap(arenaHistory, category);
    if (series.length > 0) out[key] = { summary: summarizeOpenGap(series), series };
  }
  return out;
}
