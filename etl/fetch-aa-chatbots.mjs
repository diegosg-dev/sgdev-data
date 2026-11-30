// Consumer chatbot subscription plans from Artificial Analysis's public comparison page
// (https://artificialanalysis.ai/agents/chatbots). There is no API endpoint for this table,
// so we read the plan list the page itself embeds (Next.js flight data). robots.txt allows it.
import { splitVariantName } from "./families.mjs";

export const AA_CHATBOTS_URL = "https://artificialanalysis.ai/agents/chatbots";

const FLIGHT_CHUNK_RE = /self\.__next_f\.push\(\[1,"((?:[^"\\]|\\.)*)"\]\)/g;

/** Concatenate the page's flight-data chunks into one string. */
function flightText(html) {
  let out = "";
  for (const m of html.matchAll(FLIGHT_CHUNK_RE)) out += JSON.parse(`"${m[1]}"`);
  return out;
}

/** Find `"<key>":[ … ]` in `text` and return the bracket-matched JSON array, parsed. */
function extractArray(text, key) {
  const marker = `"${key}":[`;
  let start = text.indexOf(marker);
  while (start >= 0) {
    let i = start + marker.length - 1;
    let depth = 0;
    let inStr = false;
    for (; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (c === "\\") i++;
        else if (c === '"') inStr = false;
      } else if (c === '"') inStr = true;
      else if (c === "[" || c === "{") depth++;
      else if (c === "]" || c === "}") {
        depth--;
        if (depth === 0) break;
      }
    }
    try {
      const arr = JSON.parse(text.slice(start + marker.length - 1, i + 1));
      if (Array.isArray(arr) && arr.length && arr.every((r) => r && typeof r === "object" && "priceMonthly" in r)) return arr;
    } catch {
      /* not the plan list; keep looking */
    }
    start = text.indexOf(marker, start + 1);
  }
  return null;
}

const num = (v) => (v != null && Number.isFinite(Number(v)) ? Number(v) : null);
const TIERS = new Set(["free", "standard", "premium"]);

/** "Ultra" (app "grok") -> "Grok Ultra"; names that already carry the brand stay as they are. */
export function planLabel(name, app) {
  const n = String(name).trim();
  const a = String(app ?? "").trim();
  if (!a || /\s/.test(n) || n.toLowerCase().includes(a.toLowerCase())) return n;
  return `${a[0].toUpperCase()}${a.slice(1)} ${n}`;
}

/** Shape one AA plan row for the public JSON: plan facts only, no page markup. */
export function normalizePlan(r) {
  const { effort } = splitVariantName(r.modelName);
  return {
    id: String(r.id),
    name: planLabel(r.name, r.slug),
    provider: String(r.creatorName ?? "").trim(),
    tier: TIERS.has(r.tier) ? r.tier : "standard",
    priceMonthly: num(r.priceMonthly) ?? 0,
    priceNotes: r.priceMonthlyNotes ? String(r.priceMonthlyNotes) : null,
    modelName: r.modelName ? String(r.modelName).trim() : null,
    modelSlug: r.model?.release?.slug ?? null,
    modelEffort: effort,
    modelNotes: r.modelNotes ? String(r.modelNotes) : null,
    intelligence: num(r.intelligenceIndex) == null ? null : Math.round(num(r.intelligenceIndex) * 10) / 10,
    featuresScore: num(r.featuresScore),
    features: {
      webSearch: !!r.supportsWebSearch,
      deepResearch: !!r.supportsDeepResearch,
      codeInterpreter: !!r.supportsCodeInterpreter,
      imageGeneration: !!r.supportsImageGeneration,
      videoGeneration: !!r.supportsVideoGeneration,
      voice: !!r.supportsVoiceConversation,
      memory: !!r.supportsMemory,
      mcp: !!r.supportsMcp,
    },
    url: r.externalUrl ? String(r.externalUrl) : null,
  };
}

/** Parse the plan list out of the chatbots page HTML. Throws if the page shape changed. */
export function parseChatbotsHtml(html) {
  const rows = extractArray(flightText(html), "chatbots");
  if (!rows) throw new Error("AA chatbots page: plan list not found (page layout changed?)");
  const plans = rows.filter((r) => r.name && r.creatorName).map(normalizePlan);
  if (plans.length < 5) throw new Error(`AA chatbots page: only ${plans.length} plans parsed`);
  return plans;
}

export async function fetchAaChatbots({ url = AA_CHATBOTS_URL } = {}) {
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; llm-data-etl/1.0)", accept: "text/html" } });
  if (!res.ok) throw new Error(`AA chatbots page fetch failed: HTTP ${res.status}`);
  return parseChatbotsHtml(await res.text());
}
