import { parquetMetadata, parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";
import { isOpenWeights } from "./normalize.mjs";

// arena.ai (formerly LMArena) leaderboard dataset, CC BY 4.0.
const BASE = "https://huggingface.co/api/datasets/lmarena-ai/leaderboard-dataset/parquet";
export const ARENA_TEXT_LATEST_URL = `${BASE}/text_style_control/latest/0.parquet`;
export const ARENA_TEXT_FULL_URL = `${BASE}/text_style_control/full/0.parquet`;
export const ARENA_AGENT_LATEST_URL = `${BASE}/agent/latest/0.parquet`;

/** Text-arena categories shown on the site (key in dataset → our field name). */
export const TEXT_CATEGORIES = { coding: "coding", math: "math", hard_prompts: "hardPrompts" };

const TEXT_COLUMNS = ["model_name", "organization", "license", "rating", "vote_count", "category", "leaderboard_publish_date"];

const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const str = (v) => (v ? String(v).trim() : null);

async function fetchBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`arena.ai parquet fetch failed (${url}): HTTP ${res.status}`);
  return res.arrayBuffer();
}

async function readParquet(url, columns) {
  return parquetReadObjects({ file: await fetchBuffer(url), compressors, columns });
}

/**
 * Read a large parquet file in row slices, keeping only rows that pass `keep`.
 * The full text history is ~1.2M rows; materialising it at once needs ~300 MB of heap,
 * too much for the 512 MB container.
 */
async function forEachParquetRow(url, columns, onRow, { slice = 200_000 } = {}) {
  const file = await fetchBuffer(url);
  const metadata = parquetMetadata(file);
  const total = Number(metadata.num_rows);
  for (let rowStart = 0; rowStart < total; rowStart += slice) {
    const rows = await parquetReadObjects({
      file,
      metadata,
      compressors,
      columns,
      rowStart,
      rowEnd: Math.min(rowStart + slice, total),
    });
    for (const r of rows) onRow(r);
  }
}

function textRow(r) {
  return {
    category: r.category ? String(r.category) : "overall",
    model_name: String(r.model_name).trim(),
    organization: str(r.organization),
    license: str(r.license),
    rating: Number(r.rating),
    vote_count: num(r.vote_count),
    leaderboard_publish_date: r.leaderboard_publish_date ? String(r.leaderboard_publish_date).slice(0, 10) : null,
  };
}

const validText = (r) => r.model_name && Number.isFinite(Number(r.rating));

/**
 * Latest text (style control) board: one row per model for `overall`, with the
 * selected category ratings attached as `categories: { coding, math, hardPrompts }`.
 */
export async function fetchLmArenaLatest() {
  const rows = (await readParquet(ARENA_TEXT_LATEST_URL, TEXT_COLUMNS)).filter(validText);
  const cats = new Map();
  for (const r of rows) {
    const field = TEXT_CATEGORIES[r.category];
    if (!field) continue;
    const name = String(r.model_name).trim();
    if (!cats.has(name)) cats.set(name, {});
    cats.get(name)[field] = Number(r.rating);
  }
  return rows
    .filter((r) => r.category === "overall")
    .map((r) => ({ ...textRow(r), categories: cats.get(String(r.model_name).trim()) ?? {} }))
    .sort((a, b) => b.rating - a.rating);
}

/** Boards kept for the open-vs-closed history (dataset category → our key). */
export const HISTORY_BOARDS = { overall: "overall", coding: "coding", math: "math", hard_prompts: "hardPrompts" };

/**
 * Every published text (style control) board for the history categories, reduced on the fly
 * to the best open and best closed model per (board date, category): that is all the
 * open-vs-closed series needs, and it keeps memory flat while streaming ~1.2M rows.
 */
export async function fetchLmArenaHistory() {
  const leaders = new Map();
  await forEachParquetRow(ARENA_TEXT_FULL_URL, TEXT_COLUMNS, (r) => {
    if (!HISTORY_BOARDS[r.category] || !validText(r)) return;
    const row = textRow(r);
    const side = isOpenWeights({ license: row.license }) ? "open" : "closed";
    const id = `${row.leaderboard_publish_date}|${row.category}|${side}`;
    const prev = leaders.get(id);
    if (!prev || row.rating > prev.rating) leaders.set(id, row);
  });
  return [...leaders.values()];
}

/** Latest Agent Arena board: aggregate score from real agent sessions + measured cost per task. */
export async function fetchArenaAgentLatest() {
  const rows = await readParquet(ARENA_AGENT_LATEST_URL);
  return rows
    .filter((r) => r.model_name && num(r.score) != null)
    .map((r) => ({
      model_name: String(r.model_name).trim(),
      license: str(r.license),
      score: num(r.score),
      score_ci_lower: num(r.score_ci_lower),
      score_ci_upper: num(r.score_ci_upper),
      session_count: num(r.session_count),
      rank: num(r.rank),
      cost_per_task_p50: num(r.cost_per_task_p50),
      output_tokens_per_task_p50: num(r.output_tokens_per_task_p50),
      leaderboard_publish_date: r.leaderboard_publish_date ? String(r.leaderboard_publish_date).slice(0, 10) : null,
    }))
    .sort((a, b) => b.score - a.score);
}
