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
  /** LMArena text (style control) rating */
  arenaScore: number | null;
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
