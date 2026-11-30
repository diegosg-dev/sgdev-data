# ETL

`npm run etl` (needs `AA_API_KEY`):

1. Fetch [Artificial Analysis](https://artificialanalysis.ai) API v2 models: Intelligence Index, cost to run the index per task, list prices, speed.
2. Fetch the [arena.ai leaderboard dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) (formerly LMArena, CC BY 4.0): text style-control board (overall + coding, math, hard prompts, full history) and the Agent Arena board (score from real agent sessions + median cost per task).
3. Fetch the OpenRouter model list (used only to look up open-weights status via Hugging Face ids).
4. Group AA effort variants (Low / High / Max …) into one row per model family (`families.mjs`).
5. Publish every family with an Intelligence Index and a measured cost (all effort settings); the page's model selector picks what to show.
6. Build the open-vs-closed arena.ai text series (`open-gap.mjs`).
7. Write `public/data/{meta,models,open-gap}.json` and `data/snapshots/<date>.json`.

Snapshots and published files contain only scored model families and derived numbers, never the raw AA or OpenRouter catalog, because the repo is public.

Open-weights status comes from the arena.ai licence, falling back to the OpenRouter Hugging Face id. If both are missing, add the model to `data/open-weights-overrides.json` (keyed by family key).

`npm run etl:fixture` runs offline against `etl/fixtures/` and writes to `tmp/fixture-data/`. `npm test` runs the unit and end-to-end tests.
