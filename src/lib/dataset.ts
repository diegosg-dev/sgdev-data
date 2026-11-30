/**
 * The published model list, bundled into the client once and shared by every island.
 * Each refresh rebuilds the site, so the bundle always matches public/data/models.json.
 */
import modelsJson from "../../public/data/models.json";
import { defaultSelection } from "./analysis";
import type { Model, ModelsData } from "./schema";

export const MODELS: Model[] = (modelsJson as ModelsData).models;
export const SNAPSHOT_DATE: string = (modelsJson as ModelsData).snapshotDate;
export const DEFAULT_SELECTION = defaultSelection(MODELS);
