const OPENROUTER_MODELS_URL = "https://openrouter.ai/api/v1/models";

/** OpenRouter model list — used only to look up open-weights status (hugging_face_id). */
export async function fetchOpenRouterModels() {
  const res = await fetch(OPENROUTER_MODELS_URL, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`OpenRouter models fetch failed: HTTP ${res.status}`);
  const payload = await res.json();
  if (!payload || !Array.isArray(payload.data)) {
    throw new Error("Unexpected OpenRouter response: missing data array");
  }
  return payload.data;
}
