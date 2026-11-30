#!/usr/bin/env node
/**
 * SGDev LLM Data server: serves the static Astro build and exposes a token-protected
 * refresh endpoint that re-runs the ETL and rebuilds the site in place.
 *
 * Env:
 *   PORT                 default 8080
 *   AA_API_KEY           Artificial Analysis key (required for refresh)
 *   REFRESH_TOKEN        secret for POST /api/refresh (refresh button disabled without it)
 *   AUTO_REFRESH_HOURS   refresh automatically when data is older than this (default 24, 0 = off)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRefresher } from "./refresh.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILDS = path.join(ROOT, ".builds");
const POINTER = path.join(BUILDS, "current");
const PORT = Number(process.env.PORT || 8080);
const TOKEN = (process.env.REFRESH_TOKEN || "").trim();
const HAS_KEY = Boolean((process.env.AA_API_KEY || process.env.ARTIFICIAL_ANALYSIS_API_KEY || "").trim());
const AUTO_HOURS = Number(process.env.AUTO_REFRESH_HOURS ?? 24);
const COOLDOWN_MS = 2 * 60_000;

const log = (msg) => console.log(`${new Date().toISOString()} ${msg}`);

// ---- current build -------------------------------------------------------
function initialSiteDir() {
  try {
    const p = fs.readFileSync(POINTER, "utf8").trim();
    if (p && fs.existsSync(path.join(p, "index.html"))) return p;
  } catch {}
  return path.join(ROOT, "dist");
}
let siteDir = initialSiteDir();
const gzCache = new Map();

function switchTo(dir) {
  const previous = siteDir;
  siteDir = dir;
  gzCache.clear();
  fs.mkdirSync(BUILDS, { recursive: true });
  fs.writeFileSync(POINTER, dir);
  // Keep the new build and the one before it; delete older ones.
  for (const name of fs.readdirSync(BUILDS)) {
    const full = path.join(BUILDS, name);
    if (name === "current" || full === dir || full === previous) continue;
    fs.rmSync(full, { recursive: true, force: true });
  }
  log(`[site] now serving ${path.relative(ROOT, dir)}`);
}

function dataLastUpdated() {
  try {
    return JSON.parse(fs.readFileSync(path.join(siteDir, "data", "meta.json"), "utf8")).lastUpdated ?? null;
  } catch {
    return null;
  }
}

const refresher = createRefresher({ root: ROOT, buildsDir: BUILDS, onBuilt: switchTo, log });

// ---- auth + rate limiting ------------------------------------------------
const failures = new Map(); // ip -> { count, since }
function clientIp(req) {
  return String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
}
function tooManyFailures(ip) {
  const f = failures.get(ip);
  if (!f) return false;
  if (Date.now() - f.since > 10 * 60_000) {
    failures.delete(ip);
    return false;
  }
  return f.count >= 10;
}
function noteFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.since > 10 * 60_000) failures.set(ip, { count: 1, since: Date.now() });
  else f.count++;
}
function tokenOk(req) {
  const given = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!TOKEN || !given) return false;
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(TOKEN).digest();
  return crypto.timingSafeEqual(a, b);
}

// ---- API -----------------------------------------------------------------
function status() {
  const s = refresher.state;
  return {
    state: s.state,
    phase: s.phase,
    startedAt: s.startedAt,
    finishedAt: s.finishedAt,
    lastSuccessAt: s.lastSuccessAt,
    lastError: s.lastError,
    dataUpdated: dataLastUpdated(),
    refreshEnabled: Boolean(TOKEN && HAS_KEY),
    missing: [!HAS_KEY && "AA_API_KEY", !TOKEN && "REFRESH_TOKEN"].filter(Boolean),
    autoRefreshHours: AUTO_HOURS > 0 && HAS_KEY ? AUTO_HOURS : null,
  };
}

function json(res, code, body) {
  res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SECURITY });
  res.end(JSON.stringify(body));
}

function handleApi(req, res, url) {
  if (url.pathname === "/api/status" && req.method === "GET") return json(res, 200, status());
  if (url.pathname === "/api/refresh" && req.method === "POST") {
    const ip = clientIp(req);
    if (!TOKEN || !HAS_KEY) return json(res, 503, { error: "Refresh is not configured", ...status() });
    if (tooManyFailures(ip)) return json(res, 429, { error: "Too many attempts, try again later" });
    if (!tokenOk(req)) {
      noteFailure(ip);
      return json(res, 401, { error: "Wrong refresh token" });
    }
    failures.delete(ip);
    const s = refresher.state;
    if (s.state === "running") return json(res, 409, { error: "A refresh is already running", ...status() });
    if (s.finishedAt && Date.now() - Date.parse(s.finishedAt) < COOLDOWN_MS) {
      return json(res, 429, { error: "Refreshed less than 2 minutes ago", ...status() });
    }
    refresher.start("button");
    return json(res, 202, status());
  }
  return json(res, 404, { error: "Not found" });
}

// ---- static files ----------------------------------------------------------
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".png": "image/png",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
};
const COMPRESSIBLE = new Set([".html", ".js", ".mjs", ".css", ".json", ".svg", ".txt", ".xml"]);

function resolveFile(pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const full = path.resolve(siteDir, "." + rel);
  if (full !== siteDir && !full.startsWith(siteDir + path.sep)) return null; // traversal
  for (const candidate of [full, path.join(full, "index.html")]) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {}
  }
  return null;
}

function cacheControl(pathname) {
  if (pathname.startsWith("/_astro/")) return "public, max-age=31536000, immutable";
  if (pathname.startsWith("/data/")) return "public, max-age=300";
  return "public, max-age=0, must-revalidate";
}

function serveStatic(req, res, url) {
  // Unknown paths fall back to the home page (old links keep working).
  const file = resolveFile(url.pathname) ?? path.join(siteDir, "index.html");
  const ext = path.extname(file).toLowerCase();
  const headers = {
    "Content-Type": TYPES[ext] || "application/octet-stream",
    "Cache-Control": cacheControl(url.pathname),
    ...SECURITY,
  };
  const wantsGzip = /\bgzip\b/.test(String(req.headers["accept-encoding"] || ""));
  try {
    if (COMPRESSIBLE.has(ext) && wantsGzip) {
      const stat = fs.statSync(file);
      const key = `${file}:${stat.mtimeMs}`;
      let body = gzCache.get(key);
      if (!body) {
        body = zlib.gzipSync(fs.readFileSync(file));
        gzCache.set(key, body);
      }
      res.writeHead(200, { ...headers, "Content-Encoding": "gzip", Vary: "Accept-Encoding", "Content-Length": body.length });
      return res.end(req.method === "HEAD" ? undefined : body);
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, { ...headers, "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    res.writeHead(500, SECURITY);
    res.end("Internal error");
  }
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  if (url.pathname.startsWith("/api/")) return handleApi(req, res, url);
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD", ...SECURITY });
    return res.end();
  }
  serveStatic(req, res, url);
});

server.listen(PORT, () => {
  log(`[site] listening on :${PORT}, serving ${path.relative(ROOT, siteDir) || "."}`);
  log(`[refresh] button ${TOKEN && HAS_KEY ? "enabled" : `disabled (missing ${status().missing.join(", ")})`}`);
});

// ---- automatic refresh -----------------------------------------------------
function maybeAutoRefresh() {
  if (!HAS_KEY || !(AUTO_HOURS > 0)) return;
  const updated = Date.parse(dataLastUpdated() ?? "");
  const ageH = Number.isFinite(updated) ? (Date.now() - updated) / 3_600_000 : Infinity;
  if (ageH >= AUTO_HOURS) refresher.start(`auto: data ${Number.isFinite(ageH) ? `${ageH.toFixed(0)}h` : "of unknown age"} old`);
}
setTimeout(maybeAutoRefresh, 5_000);
setInterval(maybeAutoRefresh, 60 * 60_000).unref();

for (const sig of ["SIGTERM", "SIGINT"]) {
  process.on(sig, () => {
    server.close();
    process.exit(0);
  });
}
