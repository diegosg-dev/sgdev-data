import { useEffect, useMemo, useRef, useState } from "react";
import { MODELS } from "../lib/dataset";
import { resetSelection, setSelection, shareUrl, useSelection } from "../lib/selection";
import {
  applySelection,
  DEFAULT_TOP_N,
  EFFORT_BUCKETS,
  effortBucket,
  WEIGHTS,
  weightsOf,
  type EffortBucket,
  type Weights,
} from "../lib/analysis";

const BY_INTEL = [...MODELS].sort((a, b) => b.intelligence - a.intelligence);
const WEIGHT_LABEL: Record<Weights, string> = { closed: "Closed", open: "Open weights", unknown: "Licence unknown" };

/** Variant counts per effort bucket across all models (for chip labels). */
const EFFORT_COUNTS = (() => {
  const c = Object.fromEntries(EFFORT_BUCKETS.map((b) => [b, 0])) as Record<EffortBucket, number>;
  for (const m of MODELS) for (const v of m.variants) c[effortBucket(v.effort)]++;
  return c;
})();

const PROVIDERS = (() => {
  const by = new Map<string, string[]>();
  for (const m of BY_INTEL) {
    if (!by.has(m.creator)) by.set(m.creator, []);
    by.get(m.creator)!.push(m.key);
  }
  return [...by.entries()].map(([name, keys]) => ({ name, keys })).sort((a, b) => b.keys.length - a.keys.length || a.name.localeCompare(b.name));
})();

function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}

function Chip({ on, onClick, children, title }: { on: boolean; onClick: () => void; children: React.ReactNode; title?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      title={title}
      className={
        "border px-2 py-1 font-mono text-[11px] transition-colors " +
        (on
          ? "border-[var(--muted)] bg-[var(--grid)] text-[var(--text)]"
          : "border-[var(--grid)] text-[var(--muted)] line-through decoration-[var(--muted)]/50 hover:text-[var(--text)]")
      }
    >
      {children}
    </button>
  );
}

function Action({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="border border-[var(--grid)] bg-[var(--bg)] px-2 py-1 font-mono text-[11px] text-[var(--text)] transition-colors hover:border-[var(--muted)]"
    >
      {children}
    </button>
  );
}

function TriCheckbox({ state, onChange, label }: { state: "all" | "some" | "none"; onChange: () => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === "some";
  }, [state]);
  return <input ref={ref} type="checkbox" checked={state === "all"} onChange={onChange} aria-label={label} className="accent-[var(--series-accent)]" />;
}

const sectionTitle = "font-mono m-0 mb-2 text-[10px] uppercase tracking-[0.14em] text-[var(--muted)]";

/** Page-wide model filter: drives every model chart, the headline numbers and the table. */
export default function ModelSelector() {
  const sel = useSelection();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const selected = useMemo(() => new Set(sel.keys), [sel.keys]);
  const visible = useMemo(() => applySelection(MODELS, sel).length, [sel]);
  const setKeys = (fn: (keys: Set<string>) => void) =>
    setSelection((prev) => {
      const next = new Set(prev.keys);
      fn(next);
      return { ...prev, keys: BY_INTEL.map((m) => m.key).filter((k) => next.has(k)) };
    });
  const topN = (n: number) => setSelection((prev) => ({ ...prev, keys: BY_INTEL.slice(0, n).map((m) => m.key) }));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClick);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClick);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const list = q ? BY_INTEL.filter((m) => `${m.name} ${m.creator}`.toLowerCase().includes(q)) : BY_INTEL;
  const effortsLabel = sel.efforts.length === EFFORT_BUCKETS.length ? "all efforts" : `${sel.efforts.length} effort levels`;
  const weightsLabel =
    sel.weights.length === WEIGHTS.length ? "open + closed" : sel.weights.map((w) => WEIGHT_LABEL[w].toLowerCase()).join(" + ") || "no licences";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {}
  }

  return (
    <div ref={panelRef} className="relative">
      <div className="flex flex-wrap items-center gap-2 border border-[var(--grid)] bg-[var(--surface)] px-3 py-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="model-selector-panel"
          className="inline-flex items-center gap-2 border border-[var(--grid)] bg-[var(--bg)] px-3 py-1.5 font-mono text-xs text-[var(--text)] hover:border-[var(--muted)]"
        >
          <span aria-hidden className="text-[var(--signal)]">●</span>
          Models <span className="tabular">{visible}</span>
          <span className="text-[var(--muted)]">/ {MODELS.length}</span>
          <span aria-hidden className={"text-[var(--muted)] transition-transform " + (open ? "rotate-180" : "")}>▾</span>
        </button>
        <span className="font-mono text-[11px] text-[var(--muted)]">
          {effortsLabel} · {weightsLabel}
          {sel.keys.length > visible && (
            <span className="text-[var(--amber)]"> · {sel.keys.length - visible} selected but hidden by filters</span>
          )}
        </span>
        <span className="ml-auto flex gap-1.5">
          <button type="button" onClick={resetSelection} className="px-2 py-1 font-mono text-[11px] text-[var(--muted)] hover:text-[var(--text)]">
            Reset to top {DEFAULT_TOP_N}
          </button>
          <button type="button" onClick={copyLink} className="px-2 py-1 font-mono text-[11px] text-[var(--muted)] hover:text-[var(--text)]">
            {copied ? "Link copied" : "Copy link"}
          </button>
        </span>
      </div>

      {open && (
        <div
          id="model-selector-panel"
          className="absolute left-0 right-0 top-full z-30 mt-1 grid max-h-[min(70vh,640px)] gap-5 overflow-y-auto border border-[var(--grid)] bg-[var(--surface)] p-4 shadow-2xl md:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]"
        >
          <div className="space-y-5">
            <div>
              <p className={sectionTitle}>Quick select</p>
              <div className="flex flex-wrap gap-1.5">
                {[10, 20, DEFAULT_TOP_N].map((n) => (
                  <Action key={n} onClick={() => topN(n)}>
                    Top {n}
                  </Action>
                ))}
                <Action onClick={() => topN(MODELS.length)}>All {MODELS.length}</Action>
                <Action onClick={() => topN(0)}>None</Action>
              </div>
            </div>

            <div>
              <p className={sectionTitle}>Effort levels</p>
              <div className="flex flex-wrap gap-1.5">
                {EFFORT_BUCKETS.filter((b) => EFFORT_COUNTS[b] > 0).map((b) => (
                  <Chip
                    key={b}
                    on={sel.efforts.includes(b)}
                    onClick={() => setSelection((p) => ({ ...p, efforts: toggle(p.efforts, b) }))}
                    title={b === "Default" ? "Models with a single, unnamed setting" : undefined}
                  >
                    {b} <span className="text-[var(--muted)]">{EFFORT_COUNTS[b]}</span>
                  </Chip>
                ))}
              </div>
              <p className="m-0 mt-1.5 text-[11px] text-[var(--muted)]">
                Charts use each model's best-scoring allowed setting; the frontier uses all allowed settings.
              </p>
            </div>

            <div>
              <p className={sectionTitle}>Weights</p>
              <div className="flex flex-wrap gap-1.5">
                {WEIGHTS.map((w) => (
                  <Chip key={w} on={sel.weights.includes(w)} onClick={() => setSelection((p) => ({ ...p, weights: toggle(p.weights, w) }))}>
                    {WEIGHT_LABEL[w]}
                  </Chip>
                ))}
              </div>
            </div>

            <div>
              <p className={sectionTitle}>Providers</p>
              <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0 text-sm">
                {PROVIDERS.map((p) => {
                  const n = p.keys.filter((k) => selected.has(k)).length;
                  const state = n === 0 ? "none" : n === p.keys.length ? "all" : "some";
                  return (
                    <li key={p.name}>
                      <label className="flex cursor-pointer items-center gap-2 text-[var(--text)]">
                        <TriCheckbox
                          state={state}
                          label={`All ${p.name} models`}
                          onChange={() => setKeys((s) => (state === "all" ? p.keys.forEach((k) => s.delete(k)) : p.keys.forEach((k) => s.add(k))))}
                        />
                        <span className="truncate">{p.name}</span>
                        <span className="ml-auto font-mono text-[11px] text-[var(--muted)]">
                          {n}/{p.keys.length}
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className={sectionTitle + " mb-0"}>Models · by intelligence</p>
              <span className="font-mono text-[11px] text-[var(--muted)]">{sel.keys.length} selected</span>
            </div>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search models or providers"
              aria-label="Search models or providers"
              className="w-full border border-[var(--grid)] bg-[var(--bg)] px-2.5 py-1.5 text-sm text-[var(--text)] outline-none focus:border-[var(--electric)]"
            />
            <ul className="m-0 list-none divide-y divide-[var(--grid)] p-0">
              {list.map((m) => {
                const present = new Set(m.variants.map((v) => effortBucket(v.effort)));
                const efforts = EFFORT_BUCKETS.filter((b) => present.has(b));
                const filteredOut = selected.has(m.key) && !m.variants.some((v) => sel.efforts.includes(effortBucket(v.effort)));
                const weightOut = selected.has(m.key) && !sel.weights.includes(weightsOf(m.openWeights));
                return (
                  <li key={m.key}>
                    <label className="flex cursor-pointer items-center gap-2.5 py-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={selected.has(m.key)}
                        onChange={() => setKeys((s) => (s.has(m.key) ? s.delete(m.key) : s.add(m.key)))}
                        className="accent-[var(--series-accent)]"
                      />
                      <span className="font-mono w-9 shrink-0 tabular text-[var(--text)]">{m.intelligence}</span>
                      <span className="min-w-0 flex-1">
                        <span className="text-[var(--text)]">{m.name}</span>
                        <span className="text-[var(--muted)]"> · {m.creator}</span>
                        {m.openWeights && <span className="ml-1.5 font-mono text-[10px] text-[var(--muted)]">open</span>}
                        {(filteredOut || weightOut) && (
                          <span className="ml-1.5 font-mono text-[10px] text-[var(--amber)]">hidden by filters</span>
                        )}
                      </span>
                      <span className="hidden shrink-0 font-mono text-[10px] text-[var(--muted)] sm:inline" title="Measured effort settings">
                        {efforts.join(" · ")}
                      </span>
                    </label>
                  </li>
                );
              })}
              {list.length === 0 && <li className="py-3 text-sm text-[var(--muted)]">No match.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
