/** Types for the static JSON written by etl/run.mjs into public/data/. */

export interface Source {
  name: string;
  url: string;
  license?: string;
  note: string;
}

export interface SiteMeta {
  lastUpdated: string;
  snapshotDate: string;
  arenaPublishDate: string | null;
  agentPublishDate: string | null;
  aaIntelligenceIndexVersion: number | null;
  counts: { aaVariantsFetched: number; familiesScored: number; subscriptionPlans?: number };
  /** When the subscription plan table was last fetched successfully */
  subscriptionsUpdated?: string | null;
  sources: { intelligence: Source; arena: Source; subscriptions?: Source; openRouter: Source };
}

export interface Variant {
  effort: string | null;
  intelligence: number;
  costPerTask: number;
  tokensPerSecond: number | null;
}

export interface AgentArena {
  /** Aggregate score from real agent sessions (relative; can be negative) */
  score: number;
  ciLower: number | null;
  ciUpper: number | null;
  rank: number | null;
  sessions: number | null;
  effort: string | null;
  /** Median USD per agent task in real sessions */
  costPerTask: number | null;
  outputTokensPerTask: number | null;
}

export interface Model {
  key: string;
  name: string;
  creator: string;
  /** null = licence unknown */
  openWeights: boolean | null;
  releaseDate: string | null;
  /** Effort setting of the best-scoring variant (the one the row's numbers describe). */
  effort: string | null;
  /** Artificial Analysis Intelligence Index */
  intelligence: number;
  /** arena.ai text (style control) overall rating */
  arenaScore: number | null;
  /** arena.ai text (style control) category ratings, best effort setting */
  arenaCoding: number | null;
  arenaMath: number | null;
  arenaHardPrompts: number | null;
  /** arena.ai Agent Arena, best-scoring effort setting */
  agent: AgentArena | null;
  /** USD to run one Intelligence Index task at that effort */
  costPerTask: number;
  /** USD per 1M tokens */
  inputPrice: number | null;
  outputPrice: number | null;
  tokensPerSecond: number | null;
  ttftSeconds: number | null;
  /** All measured effort settings, cheapest first. */
  variants: Variant[];
}

export interface ModelsData {
  snapshotDate: string;
  models: Model[];
}

export interface OpenGapPoint {
  date: string;
  closedScore: number;
  closedModel: string;
  openScore: number;
  openModel: string;
  gap: number;
}

export interface OpenGapSummary {
  date: string;
  gap: number;
  gapYearAgo: number;
  yearAgoDate: string;
  lagDays: number | null;
  lagSince: string | null;
}

export const OPEN_GAP_BOARDS = ["overall", "coding", "math", "hardPrompts"] as const;
export type OpenGapBoard = (typeof OPEN_GAP_BOARDS)[number];

export interface OpenGapData {
  /** Overall board summary (headline) */
  summary: OpenGapSummary | null;
  boards: Partial<Record<OpenGapBoard, { summary: OpenGapSummary | null; series: OpenGapPoint[] }>>;
}

export type PlanTier = "free" | "standard" | "premium";

/** A consumer chatbot plan (Artificial Analysis chatbot comparison), joined to API data. */
export interface Plan {
  id: string;
  name: string;
  provider: string;
  tier: PlanTier;
  priceMonthly: number;
  priceNotes: string | null;
  modelName: string | null;
  modelSlug: string | null;
  modelEffort: string | null;
  modelNotes: string | null;
  /** Intelligence Index of the plan's default model */
  intelligence: number | null;
  /** AA feature score, 0–5 */
  featuresScore: number | null;
  features: Record<"webSearch" | "deepResearch" | "codeInterpreter" | "imageGeneration" | "videoGeneration" | "voice" | "memory" | "mcp", boolean>;
  url: string | null;
  /** Same model on the API, if Artificial Analysis measures it */
  api: {
    key: string;
    name: string;
    openWeights: boolean | null;
    effort: string | null;
    costPerTask: number | null;
    agentCostPerTask: number | null;
    agentEffort: string | null;
  } | null;
}

export interface SubscriptionsData {
  updated: string | null;
  plans: Plan[];
}
