import fs from "node:fs";
import path from "node:path";
import type { OpenGapData, SiteMeta, SubscriptionsData } from "./schema";

const DATA_DIR = path.resolve(process.cwd(), "public", "data");

function readJson<T>(filename: string): T {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf8")) as T;
}

export const loadMeta = () => readJson<SiteMeta>("meta.json");
export const loadOpenGap = () => readJson<OpenGapData>("open-gap.json");
export const loadSubscriptions = () => readJson<SubscriptionsData>("subscriptions.json");

export const usd = (n: number | null | undefined) => {
  if (n == null) return "—";
  if (n >= 10) return `$${n.toFixed(1)}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(n >= 0.1 ? 2 : 3)}`;
};

export const fmtDate = (iso: string | null | undefined) =>
  iso
    ? new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      })
    : "—";
