/**
 * Pure helpers for the subscription plans (Artificial Analysis chatbot comparison).
 * Types only, so `node --test` can load this file directly.
 */
import type { Plan, PlanTier } from "./schema";

export const TIERS: PlanTier[] = ["free", "standard", "premium"];
export const TIER_LABEL: Record<PlanTier, string> = { free: "Free", standard: "Standard", premium: "Premium" };

/** What one "use" costs on the API: an Intelligence Index task, or a median real agent session. */
export type ApiBasis = "benchmark" | "agent";

export const apiCost = (p: Plan, basis: ApiBasis): number | null => {
  const c = basis === "benchmark" ? p.api?.costPerTask : p.api?.agentCostPerTask;
  return c != null && c > 0 ? c : null;
};

/** How many API tasks (or agent sessions) of the plan's own model the monthly fee would pay for. */
export const usesForFee = (p: Plan, basis: ApiBasis): number | null => {
  const c = apiCost(p, basis);
  return p.priceMonthly > 0 && c != null ? p.priceMonthly / c : null;
};

/** Smartest plan among `plans` (ties: cheaper first). */
export function smartestPlan(plans: Plan[]): Plan | null {
  let best: Plan | null = null;
  for (const p of plans) {
    if (p.intelligence == null) continue;
    if (
      !best ||
      p.intelligence > best.intelligence! ||
      (p.intelligence === best.intelligence && p.priceMonthly < best.priceMonthly)
    )
      best = p;
  }
  return best;
}

export const priceLabel = (n: number) => (n === 0 ? "Free" : Number.isInteger(n) ? `$${n}` : `$${n.toFixed(2)}`);
