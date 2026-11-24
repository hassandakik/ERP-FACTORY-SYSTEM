#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { validatePlan, selectedSuites, assertDisposableDatabase } from "./lib/architecture-regression-plan.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const plan = validatePlan(JSON.parse(fs.readFileSync(path.join(root, "config/architecture-regression.json"), "utf8")), root);
const args = process.argv.slice(2);
let lane, domain, list = false, output;
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--list") list = true;
  else if (args[i] === "--lane" && args[i + 1]) lane = args[++i];
  else if (args[i] === "--domain" && args[i + 1]) domain = args[++i];
  else if (args[i] === "--output" && args[i + 1]) output = args[++i];
  else throw new Error("Unknown argument: " + args[i]);
}
if (list && !lane) { console.log(JSON.stringify(plan, null, 2)); process.exit(0); }
const suites = selectedSuites(plan, lane, domain);
if (list) { console.log(JSON.stringify({ lane, domain, suites }, null, 2)); process.exit(0); }
if (lane === "backend") assertDisposableDatabase(process.env);
for (const key of ["UPDATE_REPORT_CHARACTERIZATION", "UPDATE_ROUTE_MANIFEST", "UPDATE_SNAPSHOTS"]) if (process.env[key] && process.env[key] !== "0") throw new Error("Golden regeneration forbidden: " + key);
const git = (args) => execFileSync("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const pins = () => plan.protectedArtifacts.map((file) => {
  const expected = digest(git(["show", plan.baselineCommit + ":" + file]));
  const actual = digest(fs.readFileSync(path.join(root, file)));
  return { file, expected, actual, matches: expected === actual };
});
const before = pins();
if (before.some((p) => !p.matches)) throw new Error("Protected golden artifacts differ from frozen baseline");
const commit = git(["rev-parse", "HEAD"]).toString().trim();
const dest = path.resolve(root, output ?? "artifacts/architecture-regression/" + lane + ".json");
fs.mkdirSync(path.dirname(dest), { recursive: true });
const raw = dest + ".vitest.json";
fs.rmSync(raw, { force: true });
const config = lane === "frontend" ? "vitest.config.frontend.ts" : "vitest.config.ts";
const result = spawnSync(process.execPath, ["node_modules/vitest/vitest.mjs", "run", "--config", config, "--maxWorkers=1", "--no-file-parallelism", "--reporter=default", "--reporter=json", "--outputFile=" + raw, ...suites], { cwd: root, stdio: "inherit", env: { ...process.env, CI: "true" } });
const after = pins();
const evidence = fs.existsSync(raw) ? JSON.parse(fs.readFileSync(raw, "utf8")) : null;
const executed = new Map((evidence?.testResults ?? []).map((r) => [path.relative(root, path.resolve(root, r.name)).split(path.sep).join("/"), r]));
const missing = suites.filter((s) => !executed.has(s));
const incomplete = suites.filter((s) => {
  const r = executed.get(s);
  return r && !(r.assertionResults ?? []).some((t) => t.status === "passed");
});
// A selected suite is critical evidence: a skipped or todo test inside it is
// reported and fails the lane instead of passing silently.
const skipped = suites.flatMap((s) => (executed.get(s)?.assertionResults ?? []).filter((t) => t.status !== "passed" && t.status !== "failed").map((t) => ({ suite: s, test: t.fullName ?? t.title, status: t.status })));
const perSuite = Object.fromEntries(suites.map((s) => {
  const tests = executed.get(s)?.assertionResults ?? [];
  const count = (status) => tests.filter((t) => t.status === status).length;
  return [s, { passed: count("passed"), failed: count("failed"), skipped: tests.length - count("passed") - count("failed") }];
}));
const passed = result.status === 0 && !result.error && evidence?.success === true && !missing.length && !incomplete.length && !skipped.length && after.every((p) => p.matches);
fs.writeFileSync(dest, JSON.stringify({ version: 1, commit, baselineCommit: plan.baselineCommit, lane, domain: domain ?? null, suites, missing, incomplete, skipped, perSuite, pins: after, exitCode: result.status, passed, testCounts: evidence ? { total: evidence.numTotalTests, passed: evidence.numPassedTests, failed: evidence.numFailedTests, pending: evidence.numPendingTests } : null }, null, 2) + "\n");
for (const item of skipped) console.error("Skipped critical test (" + item.status + "): " + item.suite + " > " + item.test);
console.log("Architecture regression evidence: " + dest + "; passed=" + passed);
if (!passed) process.exitCode = 1;
