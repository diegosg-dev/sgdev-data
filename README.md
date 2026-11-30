# SGDev LLM Data

Personal, self-hosted page answering one question: **what does LLM intelligence actually cost?** Built for the [SGDev](https://www.youtube.com/@DiegoSGDev) YouTube channel (`@DiegoSGDev`).

Static Astro site + weekly ETL. Runs in Docker behind Caddy (e.g. `llm.sgdev.es`).

## What it shows

One page, about 20 models (the top models, the best open-weights models, and anything on the price/performance frontier):

- **Headline numbers**: the smartest model, the cheapest way to get 90% of its score, and how far open weights trail closed models.
- **Model table**: Artificial Analysis intelligence and cost per task, arena.ai text ratings for coding / math / hard prompts, arena.ai Agent Arena score and real cost per task, speed, release date.

Cost is Artificial Analysis's measured **cost to run one Intelligence Index task**, which counts reasoning tokens. A cheap per-token model that thinks for a long time is not cheap.

## Stack

- **Astro** (static) + TypeScript + Tailwind + React islands, charts with Observable Plot
- **Data:** ETL → static JSON in `public/data/` (committed) + weekly snapshots in `data/snapshots/`
- **Sources:** [Artificial Analysis](https://artificialanalysis.ai) API v2 (`AA_API_KEY`) · [arena.ai leaderboard dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) (formerly LMArena, CC BY 4.0) · [OpenRouter](https://openrouter.ai) models API

## Develop

```bash
npm install
npm run dev
npm run build && npm run preview
```

## ETL

```bash
AA_API_KEY=... npm run etl   # live fetch → public/data + data/snapshots
npm run etl:fixture          # offline, writes tmp/fixture-data
npm test
docker compose --profile etl run --rm etl
```

See [`etl/README.md`](./etl/README.md).

## Deploy

```bash
docker compose up -d --build
```

Site: [http://localhost:8080](http://localhost:8080). Host Caddy config: [`Caddyfile.example`](./Caddyfile.example).

## Rules

- Every number comes from a fetched source, never hand-typed.
- Credit Artificial Analysis, arena.ai (CC BY 4.0) and OpenRouter in the footer and on every chart.
- Never publish the raw Artificial Analysis or OpenRouter catalog; only the curated list.
