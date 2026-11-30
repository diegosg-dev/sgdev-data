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
  counts: { aaVariantsFetched: number; familiesScored: number; shown: number };
  sources: { intelligence: Source; arena: Source; openRouter: Source };
}

export interface Variant {
  effort: string | null;
  intelligence: number;
  costPerTask: number;
  onFrontier: boolean;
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
  onFrontier: boolean;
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

export interface OpenGapData {
  summary: {
    date: string;
    gap: number;
    gapYearAgo: number;
    yearAgoDate: string;
    lagDays: number | null;
    lagSince: string | null;
  } | null;
  series: OpenGapPoint[];
}

export interface ChartPoint {
  key: string;
  name: string;
  creator: string;
  open: boolean | null;
  effort: string | null;
  intelligence: number;
  cost: number;
  release: string | null;
  /** In the curated table */
  shown: boolean;
  /** On the cost/intelligence frontier */
  frontier: boolean;
}

export interface FrontierHistoryPoint {
  date: string;
  closed: { intelligence: number; name: string } | null;
  open: { intelligence: number; name: string } | null;
  cheapest: Record<string, { cost: number; name: string; effort: string | null } | null>;
}

export interface ChartsData {
  snapshotDate: string;
  thresholds: number[];
  points: ChartPoint[];
  frontierHistory: FrontierHistoryPoint[];
}
