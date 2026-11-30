import { useMemo } from "react";
import { MODELS } from "../lib/dataset";
import { useSelection } from "../lib/selection";
import { applySelection, frontierIds, toPoints } from "../lib/analysis";
import type { Model, SiteMeta } from "../lib/schema";
import { fmtDate, usd } from "./charts/shared";

const weights = (o: boolean | null) => (o === true ? "Open" : o === false ? "Closed" : "—");
const ARENA_COLS = ["arenaCoding", "arenaMath", "arenaHardPrompts"] as const;
type ArenaField = (typeof ARENA_COLS)[number];
const maxOf = (vals: (number | null | undefined)[]) => {
  const xs = vals.filter((v): v is number => v != null);
  return xs.length ? Math.max(...xs) : null;
};

/** Every number for the selected models; frontier marks follow the selection. */
export default function ModelTable({ meta }: { meta: Pick<SiteMeta, "sources" | "aaIntelligenceIndexVersion" | "arenaPublishDate" | "agentPublishDate"> }) {
  const sel = useSelection();
  const views = useMemo(() => applySelection(MODELS, sel), [sel]);
  const onFrontier = useMemo(() => {
    const ids = frontierIds(toPoints(views));
    return new Set([...ids].map((id) => id.split("|")[0]));
  }, [views]);

  const models: Model[] = views.map((v) => v.model);
  const topIntel = views[0]?.rep.intelligence ?? 1;
  const best = Object.fromEntries(ARENA_COLS.map((c) => [c, maxOf(models.map((m) => m[c]))])) as Record<ArenaField, number | null>;
  const bestAgent = maxOf(models.map((m) => m.agent?.score));
  const td = "font-mono px-3 py-2.5 text-right tabular";

  return (
    <details id="numbers" className="group space-y-4">
      <summary className="flex cursor-pointer list-none flex-wrap items-end justify-between gap-2 border border-[var(--grid)] bg-[var(--surface)] px-5 py-4">
        <h2 className="m-0 text-base font-semibold tracking-[-0.01em]">
          <span className="font-mono mr-2 inline-block text-[var(--muted)] transition-transform group-open:rotate-90">›</span>
          All the numbers · {views.length} selected models
        </h2>
        <p className="font-mono m-0 text-[11px] text-[var(--muted)]">
          <span className="text-[var(--signal)]">●</span> on the frontier of your selection
        </p>
      </summary>
      <div className="chart-panel overflow-x-auto">
        <table className="w-full min-w-[1040px] border-collapse text-sm">
          <thead className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
            <tr>
              <th rowSpan={2} className="px-4 py-3 text-left align-bottom font-medium">Model</th>
              <th rowSpan={2} className="px-3 py-3 text-left align-bottom font-medium">Weights</th>
              <th colSpan={2} className="border-b border-l border-[var(--grid)] px-3 pt-3 pb-1.5 text-left font-medium text-[var(--text)]">
                Artificial Analysis
              </th>
              <th colSpan={3} className="border-b border-l border-[var(--grid)] px-3 pt-3 pb-1.5 text-left font-medium text-[var(--text)]">
                arena.ai · text
              </th>
              <th colSpan={2} className="border-b border-l border-[var(--grid)] px-3 pt-3 pb-1.5 text-left font-medium text-[var(--text)]">
                arena.ai · agent
              </th>
              <th rowSpan={2} className="border-l border-[var(--grid)] px-3 py-3 text-right align-bottom font-medium">Tok / s</th>
              <th rowSpan={2} className="px-4 py-3 text-right align-bottom font-medium">Released</th>
            </tr>
            <tr>
              <th className="border-l border-[var(--grid)] px-3 pt-1.5 pb-3 text-left font-medium">Intelligence</th>
              <th className="px-3 pt-1.5 pb-3 text-right font-medium">Cost / task</th>
              <th className="border-l border-[var(--grid)] px-3 pt-1.5 pb-3 text-right font-medium">Coding</th>
              <th className="px-3 pt-1.5 pb-3 text-right font-medium">Math</th>
              <th className="px-3 pt-1.5 pb-3 text-right font-medium">Hard</th>
              <th className="border-l border-[var(--grid)] px-3 pt-1.5 pb-3 text-right font-medium">Score</th>
              <th className="px-3 pt-1.5 pb-3 text-right font-medium">Cost / task</th>
            </tr>
          </thead>
          <tbody>
            {views.map(({ model: m, rep }) => (
              <tr key={m.key} className="border-t border-[var(--grid)]">
                <td className="px-4 py-2.5">
                  <div className="flex items-baseline gap-2">
                    <span className="inline-block w-3 text-[var(--signal)]">
                      {onFrontier.has(m.key) && (
                        <span title="On the frontier of your selection" aria-label="On the frontier">
                          ●
                        </span>
                      )}
                    </span>
                    <span>
                      <span className="font-medium text-[var(--text)]">{m.name}</span>
                      <span className="text-[var(--muted)]"> · {m.creator}</span>
                    </span>
                  </div>
                </td>
                <td className={"font-mono px-3 py-2.5 text-xs " + (m.openWeights ? "text-[var(--electric)]" : "text-[var(--muted)]")}>
                  {weights(m.openWeights)}
                </td>
                <td className="border-l border-[var(--grid)] px-3 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono w-9 tabular text-[var(--text)]">{rep.intelligence}</span>
                    <span className="hidden h-1.5 w-16 bg-[var(--grid)] sm:block" aria-hidden>
                      <span className="block h-full bg-[var(--signal)]" style={{ width: `${(rep.intelligence / topIntel) * 100}%` }} />
                    </span>
                    {rep.effort && <span className="font-mono text-[10px] text-[var(--muted)]">{rep.effort}</span>}
                  </div>
                </td>
                <td className={td + " text-[var(--text)]"}>{usd(rep.costPerTask)}</td>
                {ARENA_COLS.map((c, i) => (
                  <td
                    key={c}
                    className={
                      td +
                      (i === 0 ? " border-l border-[var(--grid)]" : "") +
                      (m[c] != null && m[c] === best[c]
                        ? " font-bold text-[var(--signal)]"
                        : m[c] == null
                          ? " text-[var(--muted)] opacity-50"
                          : " text-[var(--muted)]")
                    }
                  >
                    {m[c] ?? "—"}
                  </td>
                ))}
                <td
                  className={
                    td +
                    " border-l border-[var(--grid)]" +
                    (m.agent && m.agent.score === bestAgent
                      ? " font-bold text-[var(--signal)]"
                      : m.agent
                        ? " text-[var(--text)]"
                        : " text-[var(--muted)] opacity-50")
                  }
                  title={m.agent?.effort ? `${m.name} (${m.agent.effort})` : undefined}
                >
                  {m.agent ? m.agent.score.toFixed(3) : "—"}
                </td>
                <td className={td + (m.agent?.costPerTask != null ? " text-[var(--text)]" : " text-[var(--muted)] opacity-50")}>
                  {usd(m.agent?.costPerTask)}
                </td>
                <td className={td + " border-l border-[var(--grid)] text-[var(--muted)]"}>{rep.tokensPerSecond ?? m.tokensPerSecond ?? "—"}</td>
                <td className="font-mono whitespace-nowrap px-4 py-2.5 text-right text-xs text-[var(--muted)]">{fmtDate(m.releaseDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="source-line m-0">
        <a href={meta.sources.intelligence.url} rel="noopener noreferrer" target="_blank">
          Artificial Analysis
        </a>
        : Intelligence Index v{meta.aaIntelligenceIndexVersion}, cost to run one of its tasks and median output speed, at each
        model's best allowed effort setting.{" "}
        <a href={meta.sources.arena.url} rel="noopener noreferrer" target="_blank">
          arena.ai
        </a>{" "}
        (CC BY 4.0): text arena ratings (style control) for coding, math and hard prompts, board of {fmtDate(meta.arenaPublishDate)}; Agent
        Arena aggregate score and median cost per session, board of {fmtDate(meta.agentPublishDate)}, at the model's best setting on that
        board. Top value per arena column highlighted. Open-weights status: arena.ai licence, else OpenRouter.
      </p>
    </details>
  );
}
