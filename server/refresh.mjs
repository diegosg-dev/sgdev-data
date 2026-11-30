import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

/** Resolve the Astro CLI from its package.json "bin" so the path never goes stale. */
function astroCli(root) {
  const require = createRequire(path.join(root, "package.json"));
  const pkgPath = require.resolve("astro/package.json");
  const bin = JSON.parse(fs.readFileSync(pkgPath, "utf8")).bin;
  return path.join(path.dirname(pkgPath), typeof bin === "string" ? bin : bin.astro);
}

/**
 * Refresh job: run the ETL (fresh data into public/data), then build the site into a
 * new folder and hand it to `onBuilt`. Only one job runs at a time.
 */
export function createRefresher({ root, buildsDir, onBuilt, log = console.log }) {
  const ASTRO = astroCli(root);
  const state = {
    state: "idle", // idle | running | failed
    phase: null, // fetching | building
    startedAt: null,
    finishedAt: null,
    lastSuccessAt: null,
    lastError: null,
    trigger: null,
  };

  function run(name, cmd, args, env) {
    return new Promise((resolve, reject) => {
      const tail = [];
      const child = spawn(cmd, args, { cwd: root, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
      const onData = (buf) => {
        for (const line of String(buf).split(/\r?\n/)) {
          if (!line.trim()) continue;
          tail.push(line);
          if (tail.length > 40) tail.shift();
          log(`[refresh] ${line}`);
        }
      };
      child.stdout.on("data", onData);
      child.stderr.on("data", onData);
      child.on("error", reject);
      child.on("close", (code) => {
        if (code === 0) resolve();
        else {
          const last = tail.filter((l) => /error|failed|required/i.test(l)).at(-1) ?? tail.at(-1) ?? "";
          reject(new Error(`${name} exited with code ${code}${last ? `: ${last.slice(0, 200)}` : ""}`));
        }
      });
    });
  }

  async function job() {
    const id = new Date().toISOString().replace(/[:.]/g, "-");
    const outDir = path.join(buildsDir, id);
    state.phase = "fetching";
    await run("ETL", process.execPath, ["etl/run.mjs"], {});
    state.phase = "building";
    await run("Site build", process.execPath, ["--max-old-space-size=384", ASTRO, "build"], {
      ASTRO_OUT_DIR: outDir,
      ASTRO_TELEMETRY_DISABLED: "1",
    });
    if (!fs.existsSync(path.join(outDir, "index.html"))) throw new Error("Build produced no index.html");
    onBuilt(outDir);
  }

  function start(trigger) {
    if (state.state === "running") return false;
    Object.assign(state, {
      state: "running",
      phase: "fetching",
      startedAt: new Date().toISOString(),
      finishedAt: null,
      lastError: null,
      trigger,
    });
    log(`[refresh] started (${trigger})`);
    job()
      .then(() => {
        state.state = "idle";
        state.lastSuccessAt = new Date().toISOString();
        log("[refresh] done");
      })
      .catch((err) => {
        state.state = "failed";
        state.lastError = String(err?.message ?? err);
        log(`[refresh] failed: ${state.lastError}`);
      })
      .finally(() => {
        state.phase = null;
        state.finishedAt = new Date().toISOString();
      });
    return true;
  }

  return { state, start };
}
