/**
 * Production build script — invoked directly by Render (`node build.mjs`).
 * Bypasses `npm run build` to avoid the npm 10 "Exit handler never called"
 * crash that occurs when npm's script runner exits after spawning build tools.
 */

import { spawnSync } from "node:child_process";
import path from "node:path";
import { build as viteBuild } from "vite";
import * as esbuild from "esbuild";
import { retainPreviousAssets } from "./scripts/lib/retainPreviousAssets.mjs";
import { databaseFreeEnv } from "./scripts/lib/database-free-env.mjs";

// A duplicate, missing or edited migration makes `npm start` refuse to boot, so
// catch it here: a failed build leaves the running version serving.
console.log("[build] migration gate: checking numbering and shipped checksums...");
const migrationGate = spawnSync(process.execPath, ["scripts/verify-migration-registry.mjs"], { stdio: "inherit" });
if (migrationGate.error) throw migrationGate.error;
if (migrationGate.status !== 0) {
  throw new Error(`Migration registry deployment gate failed with exit code ${migrationGate.status ?? "unknown"}`);
}

// Phase 3 accounting is a deployment gate, not just a PR convention. Render
// calls this file directly, so run the deterministic accounting invariant suite
// before producing any deployable bundle. A non-zero result aborts the build.
// The suite is in-memory. It runs without the database settings Render gives
// the build, so the shared test setup cannot reach the production database.
console.log("[build] accounting gate: running Phase 3 invariants...");
const accountingGate = spawnSync(
  process.execPath,
  ["node_modules/vitest/vitest.mjs", "run", "tests/accounting-audit.test.ts"],
  { stdio: "inherit", env: { ...databaseFreeEnv(), NODE_ENV: "test" } }
);
if (accountingGate.error) throw accountingGate.error;
if (accountingGate.status !== 0) {
  throw new Error(`Phase 3 accounting deployment gate failed with exit code ${accountingGate.status ?? "unknown"}`);
}
console.log("[build] accounting gate: passed");

// ── 1. Frontend (Vite) ────────────────────────────────────────────────────────
console.log("[build] vite: building client...");
await viteBuild();
console.log("[build] vite: done");

// Tabs that are still open on an earlier release keep finding their files.
// Render keeps XDG_CACHE_HOME between builds, so their files are not downloaded again.
await retainPreviousAssets({
  publicDir: "dist/public",
  origin: process.env.RENDER_EXTERNAL_URL,
  cacheDir:
    process.env.RENDER && process.env.XDG_CACHE_HOME && path.join(process.env.XDG_CACHE_HOME, "erp-previous-assets"),
});

// ── 2. Backend (esbuild) ─────────────────────────────────────────────────────
console.log("[build] esbuild: bundling server...");
await esbuild.build({
  entryPoints: ["server/index.ts"],
  platform: "node",
  packages: "external",
  bundle: true,
  format: "esm",
  outdir: "dist",
});
console.log("[build] esbuild: done");
