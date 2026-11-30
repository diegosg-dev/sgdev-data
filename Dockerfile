# syntax=docker/dockerfile:1

# --- deps ---
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# --- first build from the committed public/data JSON (served until the first refresh) ---
FROM deps AS build
WORKDIR /app
ENV ASTRO_TELEMETRY_DISABLED=1
COPY . .
RUN npm run build

# --- runtime: static site + refresh endpoint (server/index.mjs) ---
# The server re-runs the ETL and rebuilds the site in place, so node_modules stay in the image.
FROM node:22-bookworm-slim AS web
ENV NODE_ENV=production \
    PORT=8080 \
    ASTRO_TELEMETRY_DISABLED=1
WORKDIR /app
COPY --from=build --chown=node:node /app /app
# WORKDIR creates /app as root and COPY --chown only covers its contents; the refresh
# job writes new builds to /app/.builds, so the directory itself must be node-owned.
RUN chown node:node /app && install -d -o node -g node /app/.builds
USER node
EXPOSE 8080
CMD ["node", "server/index.mjs"]
