# SGDev LLM Data

Personal, self-hosted page answering one question: **what does LLM intelligence actually cost?** Built for the [SGDev](https://www.youtube.com/@DiegoSGDev) YouTube channel (`@DiegoSGDev`).

Astro site + a small Node server that can pull fresh data and rebuild itself. Runs in Docker behind Caddy (e.g. `llm.sgdev.es`).

## What it shows

One page of charts, each headed by a one-sentence takeaway computed from the data:

1. **Price–performance frontier**: Intelligence Index vs cost per task for every measured effort setting, with the frontier as a step line.
2. **What $1 buys**: tasks per dollar per model, as benchmark tasks (Artificial Analysis) or real agent sessions (arena.ai).
3. **Benchmark vs real use**: benchmark cost per task vs median real agent-session cost.
4. **How the frontier moved**: smartest model available over time (closed vs open), and the cheapest way to reach intelligence 40 / 50 / 60.
5. **Open vs closed**: best closed vs best open arena.ai text rating since Aug 2024, plus the gap itself.

The full table (about 20 curated models) is in a collapsible section at the bottom.

Cost is Artificial Analysis's measured **cost to run one Intelligence Index task**, reasoning tokens included. A cheap per-token model that thinks for a long time is not cheap.

## Refreshing data

The container runs `server/index.mjs`, which serves the built site and:

- **Refresh button** (header): `POST /api/refresh` with the `REFRESH_TOKEN`. The server runs the ETL, builds the site into `.builds/<timestamp>/`, and switches to it atomically. A failed refresh leaves the current site untouched.
- **Automatic refresh**: on start-up and hourly, if the data is older than `AUTO_REFRESH_HOURS` (default 24). Rebuilding or redeploying the container therefore also pulls fresh data.
- `GET /api/status` shows the state (`idle` / `running` / `failed`), phase and last error.

| Env var | Purpose |
|---|---|
| `AA_API_KEY` | Artificial Analysis API key. Required for any refresh. |
| `REFRESH_TOKEN` | Secret the button asks for. Without it the button is hidden. |
| `AUTO_REFRESH_HOURS` | Auto-refresh threshold in hours, `0` to disable. Default `24`. |
| `PORT` | Default `8080`. |

Refreshed data lives in the container. To keep a snapshot in git, run the ETL locally and commit `public/data/` and `data/snapshots/`.

## Stack

- **Astro** (static) + TypeScript + Tailwind + React islands, charts with Observable Plot
- **Data:** ETL → static JSON in `public/data/` + weekly snapshots of the curated list in `data/snapshots/`
- **Sources:** [Artificial Analysis](https://artificialanalysis.ai) API v2 (`AA_API_KEY`) · [arena.ai leaderboard dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) (formerly LMArena, CC BY 4.0) · [OpenRouter](https://openrouter.ai) models API

## Develop

```bash
npm install
npm run dev                      # Astro dev server (no refresh API)
npm run build && npm start       # production server on :8080 with the refresh API
```

## ETL

```bash
AA_API_KEY=... npm run etl   # live fetch → public/data + data/snapshots
npm run etl:fixture          # offline, writes tmp/fixture-data
npm test
```

See [`etl/README.md`](./etl/README.md).

## Deploy

```bash
AA_API_KEY=... REFRESH_TOKEN=... docker compose up -d --build
```

Site: [http://localhost:8080](http://localhost:8080). Host Caddy config: [`Caddyfile.example`](./Caddyfile.example).

## Rules

- Every number comes from a fetched source, never hand-typed.
- Credit Artificial Analysis, arena.ai (CC BY 4.0) and OpenRouter in the footer and on every chart.
- Never publish the raw Artificial Analysis or OpenRouter catalog. The site shows scored model families and derived series only.
