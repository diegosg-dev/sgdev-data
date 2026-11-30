import { useState } from "react";
import type { Plan, SubscriptionsData } from "../lib/schema";
import { apiCost, priceLabel, smartestPlan, TIER_LABEL, usesForFee, type ApiBasis } from "../lib/plans";
import { ChartControls, Setting, Toggle, usd, withEffort } from "./charts/shared";

const FEATURE_LABEL = {
  webSearch: "web search",
  deepResearch: "deep research",
  codeInterpreter: "code interpreter",
  imageGeneration: "image gen",
  videoGeneration: "video gen",
  voice: "voice",
  memory: "memory",
  mcp: "MCP",
} as const;

const fmtUses = (n: number) => (n >= 100 ? Math.round(n).toLocaleString("en-US") : n >= 10 ? `${Math.round(n)}` : n.toFixed(1));

/**
 * Consumer chatbot subscription plans, next to what the same money would buy on the
 * API. Independent of the model selector: it is the whole plans market.
 */
export default function PlansTable({ data }: { data: SubscriptionsData }) {
  const [basis, setBasis] = useState<ApiBasis>("benchmark");
  const unit = basis === "benchmark" ? "index tasks" : "agent sessions";
  const perUse = basis === "benchmark" ? "per index task" : "per agent session";

  const plans = [...data.plans].sort((a, b) => {
    const ai = a.intelligence ?? -1;
    const bi = b.intelligence ?? -1;
    return ai !== bi ? bi - ai : a.priceMonthly - b.priceMonthly;
  });
  const best = smartestPlan(plans);
  const topIntel = best?.intelligence ?? 1;
  const bestUses = best ? usesForFee(best, basis) : null;
  const td = "font-mono px-3 py-2.5 text-right tabular";

  const title = best
    ? `${best.name} is the smartest plan: intelligence ${best.intelligence} for ${priceLabel(best.priceMonthly)} a month.` +
      (best.api && bestUses != null
        ? ` Its fee would buy ${fmtUses(bestUses)} ${unit} of ${best.api.name} on the API.`
        : "")
    : "No plans available.";
  const lede = `Every consumer chatbot plan on Artificial Analysis's comparison, ranked by the Intelligence Index of the plan's default model. The last column is what the monthly fee would buy on the API, at the same model and effort setting the plan uses.`;

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <h2 className="chart-takeaway m-0 max-w-4xl">{title}</h2>
        <p className="m-0 max-w-3xl text-sm leading-relaxed text-[var(--muted)]">{lede}</p>
      </div>
      <ChartControls>
        <Setting label="A use means">
          <Toggle
            value={basis}
            options={[
              { value: "benchmark", label: "Index task" },
              { value: "agent", label: "Agent session" },
            ]}
            onChange={setBasis}
            label="What a use means"
          />
        </Setting>
      </ChartControls>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-collapse text-sm">
          <thead className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--muted)]">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Plan</th>
              <th className="px-3 py-3 text-left font-medium">Tier</th>
              <th className="px-3 py-3 text-right font-medium">$/month</th>
              <th className="px-3 py-3 text-left font-medium">Default model</th>
              <th className="px-3 py-3 text-right font-medium">Intelligence</th>
              <th className="px-3 py-3 text-right font-medium" title="Artificial Analysis feature score, 0–5">
                Features
              </th>
              <th className={`px-4 py-3 text-right font-medium`}>Fee buys (API)</th>
            </tr>
          </thead>
          <tbody>
            {plans.map((p: Plan) => {
              const cost = apiCost(p, basis);
              const uses = usesForFee(p, basis);
              const features = (Object.keys(FEATURE_LABEL) as (keyof typeof FEATURE_LABEL)[])
                .filter((f) => p.features[f])
                .map((f) => FEATURE_LABEL[f]);
              return (
                <tr key={p.id} className="border-t border-[var(--grid)]">
                  <td className="px-4 py-2.5">
                    {p.url ? (
                      <a
                        href={p.url}
                        rel="noopener noreferrer"
                        target="_blank"
                        className="font-medium text-[var(--text)] underline decoration-[var(--grid)] underline-offset-2 hover:decoration-[var(--signal)]"
                      >
                        {p.name}
                      </a>
                    ) : (
                      <span className="font-medium text-[var(--text)]">{p.name}</span>
                    )}
                    <span className="text-[var(--muted)]"> · {p.provider}</span>
                  </td>
                  <td className="font-mono px-3 py-2.5 text-xs text-[var(--muted)]">{TIER_LABEL[p.tier]}</td>
                  <td className={td + " text-[var(--text)]"} title={p.priceNotes ?? undefined}>
                    {priceLabel(p.priceMonthly)}
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="text-[var(--text)]">{p.modelName ?? "—"}</span>
                    {p.modelNotes && <span className="text-[var(--muted)]" title={p.modelNotes}> *</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex items-center justify-end gap-2.5">
                      <span className="font-mono w-9 tabular text-right text-[var(--text)]">{p.intelligence ?? "—"}</span>
                      {p.intelligence != null && (
                        <span className="hidden h-1.5 w-16 bg-[var(--grid)] sm:block" aria-hidden>
                          <span
                            className="block h-full bg-[var(--signal)]"
                            style={{ width: `${(p.intelligence / topIntel) * 100}%` }}
                          />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className={td + (p.featuresScore != null ? " text-[var(--text)]" : " text-[var(--muted)]")} title={features.join(", ")}>
                    {p.featuresScore != null ? p.featuresScore.toFixed(1) : "—"}
                  </td>
                  <td
                    className={td + " px-4 text-[var(--text)]"}
                    title={p.api && cost != null ? `${withEffort(p.api.name, p.api.effort)}: ${usd(cost)} ${perUse}` : undefined}
                  >
                    {uses != null ? (
                      <span>
                        {fmtUses(uses)} <span className="text-[var(--muted)]">{unit}</span>
                      </span>
                    ) : p.api ? (
                      <span className="text-[var(--muted)] opacity-50">no {basis === "benchmark" ? "index" : "agent"} cost</span>
                    ) : (
                      <span className="text-[var(--muted)] opacity-50">not on the API</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
