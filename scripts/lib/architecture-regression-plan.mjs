import fs from "node:fs";
import path from "node:path";

export function validatePlan(plan, root) {
  if (plan.version !== 1 || !/^[a-f0-9]{40}$/.test(plan.baselineCommit)) throw new Error("Invalid regression manifest version or baseline");
  if (!Array.isArray(plan.domains) || !plan.domains.length || !Array.isArray(plan.protectedArtifacts) || !plan.protectedArtifacts.length) throw new Error("Empty regression plan");
  const domains = new Set(), suites = new Set();
  for (const row of plan.domains) {
    if (!row.domain || domains.has(row.domain) || !Array.isArray(row.backend) || !row.backend.length || !Array.isArray(row.frontend)) throw new Error("Invalid domain: " + row.domain);
    domains.add(row.domain);
    for (const lane of ["backend", "frontend"]) for (const file of row[lane]) {
      if (!/^tests\/(?:[a-zA-Z0-9_.-]+\/)*[a-zA-Z0-9_.-]+\.test\.tsx?$/.test(file) || file.split("/").includes("..") || (lane === "frontend") !== file.startsWith("tests/ui/")) throw new Error("Invalid suite path: " + file);
      if (suites.has(file)) throw new Error("Duplicate suite: " + file);
      suites.add(file);
      if (!fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) throw new Error("Missing suite: " + file);
    }
  }
  const artifacts = new Set();
  for (const file of plan.protectedArtifacts) {
    if (!/^(config|tests)\/[a-zA-Z0-9_./-]+$/.test(file) || file.split("/").includes("..") || artifacts.has(file)) throw new Error("Invalid protected artifact: " + file);
    artifacts.add(file);
    if (!fs.statSync(path.join(root, file), { throwIfNoEntry: false })?.isFile()) throw new Error("Missing protected artifact: " + file);
  }
  return plan;
}

export function selectedSuites(plan, lane, domain) {
  if (!["backend", "frontend"].includes(lane)) throw new Error("Invalid lane: " + lane);
  const rows = domain ? plan.domains.filter((d) => d.domain === domain) : plan.domains;
  if (!rows.length) throw new Error("Unknown domain: " + domain);
  const suites = rows.flatMap((d) => d[lane]);
  if (!suites.length) throw new Error("No suites for selected lane/domain");
  return suites;
}

export function assertDisposableDatabase(env) {
  if (env.NODE_ENV !== "test" || env.ARCHITECTURE_REGRESSION_DISPOSABLE_DB !== "1") throw new Error("Explicit disposable test database opt-in required");
  const url = new URL(env.DATABASE_URL ?? "");
  if (!["postgres:", "postgresql:"].includes(url.protocol) || !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) || url.pathname !== "/heliumdb" || url.search || url.hash) throw new Error("Regression gate requires local disposable heliumdb");
  for (const key of ["UPDATE_REPORT_CHARACTERIZATION", "UPDATE_ROUTE_MANIFEST", "UPDATE_SNAPSHOTS"]) {
    if (env[key] && env[key] !== "0") throw new Error("Golden regeneration forbidden: " + key);
  }
}
