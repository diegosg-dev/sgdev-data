/**
 * Page-wide model selection, shared by every chart island (Astro islands share module
 * scope). Persists to localStorage and can be shared with a ?sel= link.
 */
import { useSyncExternalStore } from "react";
import { DEFAULT_SELECTION, MODELS } from "./dataset";
import { EFFORT_BUCKETS, WEIGHTS, type EffortBucket, type Selection, type Weights } from "./analysis";

const STORAGE_KEY = "sgdev-selection-v1";
const PARAM = "sel";

const validKeys = new Set(MODELS.map((m) => m.key));

function sanitize(raw: Partial<Selection> | null | undefined): Selection | null {
  if (!raw || !Array.isArray(raw.keys)) return null;
  const keys = raw.keys.filter((k): k is string => typeof k === "string" && validKeys.has(k));
  const efforts = (Array.isArray(raw.efforts) ? raw.efforts : []).filter((e): e is EffortBucket =>
    (EFFORT_BUCKETS as readonly string[]).includes(e),
  );
  const weights = (Array.isArray(raw.weights) ? raw.weights : []).filter((w): w is Weights =>
    (WEIGHTS as readonly string[]).includes(w),
  );
  return { keys, efforts, weights };
}

/** Compact, URL-safe encoding: keys~efforts~weights, comma-separated. */
export function encodeSelection(s: Selection): string {
  return [s.keys.join(","), s.efforts.join(","), s.weights.join(",")].join("~");
}
function decodeSelection(v: string): Selection | null {
  const [k = "", e = "", w = ""] = v.split("~");
  const split = (x: string) => (x ? x.split(",") : []);
  return sanitize({ keys: split(k), efforts: split(e) as EffortBucket[], weights: split(w) as Weights[] });
}

function loadInitial(): Selection {
  if (typeof window === "undefined") return DEFAULT_SELECTION;
  try {
    const fromUrl = new URLSearchParams(window.location.search).get(PARAM);
    if (fromUrl) {
      const s = decodeSelection(fromUrl);
      if (s) return s;
    }
  } catch {}
  try {
    const stored = sanitize(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null"));
    if (stored) return stored;
  } catch {}
  return DEFAULT_SELECTION;
}

let state: Selection = loadInitial();
const listeners = new Set<() => void>();

export function getSelection(): Selection {
  return state;
}

export function setSelection(next: Selection | ((prev: Selection) => Selection)) {
  state = typeof next === "function" ? next(state) : next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
  for (const l of listeners) l();
}

export function resetSelection() {
  setSelection(DEFAULT_SELECTION);
}

export function shareUrl(): string {
  const url = new URL(window.location.href);
  url.searchParams.set(PARAM, encodeSelection(state));
  return url.toString();
}

function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** Server render and hydration use the default; the stored selection applies right after. */
export function useSelection(): Selection {
  return useSyncExternalStore(subscribe, getSelection, () => DEFAULT_SELECTION);
}
