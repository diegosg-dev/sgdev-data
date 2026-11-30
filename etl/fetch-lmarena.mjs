import { parquetReadObjects } from "hyparquet";
import { compressors } from "hyparquet-compressors";

const BASE = "https://huggingface.co/api/datasets/lmarena-ai/leaderboard-dataset/parquet/text_style_control";
export const LMARENA_LATEST_URL = `${BASE}/latest/0.parquet`;
export const LMARENA_FULL_URL = `${BASE}/full/0.parquet`;

const COLUMNS = ["model_name", "organization", "license", "rating", "vote_count", "category", "leaderboard_publish_date"];

async function fetchOverallRows(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`LMArena parquet fetch failed (${url}): HTTP ${res.status}`);
  const rows = await parquetReadObjects({ file: await res.arrayBuffer(), compressors, columns: COLUMNS });
  return rows
    .filter((r) => r.category === "overall" && r.model_name && Number.isFinite(Number(r.rating)))
    .map((r) => ({
      model_name: String(r.model_name).trim(),
      organization: r.organization ? String(r.organization).trim() : null,
      license: r.license ? String(r.license).trim() : null,
      rating: Number(r.rating),
      vote_count: r.vote_count != null ? Number(r.vote_count) : null,
      leaderboard_publish_date: r.leaderboard_publish_date ? String(r.leaderboard_publish_date).slice(0, 10) : null,
    }));
}

/** Latest LMArena text (style control) overall leaderboard. */
export async function fetchLmArenaLatest() {
  return (await fetchOverallRows(LMARENA_LATEST_URL)).sort((a, b) => b.rating - a.rating);
}

/** Every published LMArena text (style control) overall leaderboard. */
export async function fetchLmArenaHistory() {
  return fetchOverallRows(LMARENA_FULL_URL);
}
