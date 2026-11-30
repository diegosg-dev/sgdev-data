const PROPRIETARY_LICENSES = new Set(["proprietary", "closed", "commercial", "unknown", ""]);

/**
 * Determine if a model has open weights.
 * Prefers arena.ai licence when available; falls back to OpenRouter hugging_face_id.
 */
export function isOpenWeights({ license, huggingFaceId } = {}) {
  if (typeof license === "string" && license.trim().length > 0) {
    return !PROPRIETARY_LICENSES.has(license.trim().toLowerCase());
  }
  if (typeof huggingFaceId === "string" && huggingFaceId.trim().length > 0) {
    return true;
  }
  return false;
}

/**
 * Conservative canonicalization for model-name matching.
 * Preserves version numbers, sizes, and tier tokens (mini, flash, pro, ...).
 */
export function canonicalizeModelKey(raw) {
  if (!raw) return "";
  let s = String(raw).toLowerCase().trim();
  if (s.includes("/")) s = s.slice(s.indexOf("/") + 1);
  s = s.replace(/(\d)\.(\d)/g, "$1-$2");
  s = s.replace(/[()[\]_.:/,]+/g, "-");
  s = s.replace(/\s+/g, "-");
  s = s.replace(/-+/g, "-").replace(/^-|-$/g, "");
  return s;
}

/** Strip trailing date stamps and -preview / -instruct / -it tags from a canonical key. */
export function stripDateSuffix(key) {
  return key
    .replace(/-(?:20\d{2}-?\d{2}-?\d{2})$/, "")
    .replace(/-(?:20\d{2}-?\d{2})$/, "")
    .replace(/-(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])$/, "")
    .replace(/-preview$/, "")
    .replace(/-instruct$/, "")
    .replace(/-it$/, "");
}
