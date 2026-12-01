#!/usr/bin/env node
/**
 * Phase 6 cross-phase evidence gate. Never guesses from green on older SHAs:
 * every mandatory phase must have a success result for the *same* commit.
 *
 * Evidence JSON can be produced by an operator from GitHub Actions check runs,
 * plus independently approved database evidence. Nothing here connects to DB,
 * merges code, or deploys.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const REQUIRED_CHECKS = Object.freeze([
  "Engineering Phase 1 Baseline",
  "Phase 2 Behavior Protection",
  "Engineering Phase 3 Backend Route Overlap",
  "Engineering Phase 4 Frontend Safety",
  "Engineering Phase 5 Database Safety",
  "PR Checks",
  "Security",
  "Phase Contracts",
  "Native Builds",
  "E2E",
]);

export function assessEngineeringReleaseEvidence(evidence, expectedSha) {
  const reasons = [];
  if (!/^[a-f\d]{40}$/i.test(expectedSha ?? "")) reasons.push("Expected SHA is not a full 40-digit Git commit");
  if (!evidence || typeof evidence !== "object") reasons.push("No release evidence supplied");
  if (evidence?.sha !== expectedSha) reasons.push("Evidence SHA differs from requested commit");
  if (evidence?.branch !== "audit/phase-1-engineering-baseline-20261123") {
    reasons.push("Evidence must identify the existing audit branch");
  }
  if (evidence?.draftPr !== true) reasons.push("Audit PR must remain draft");
  if (evidence?.mergedIntoMain !== false) reasons.push("Audit must not be merged into main");
  if (evidence?.productionAccessed !== false) reasons.push("Production database must not be accessed");
  if (evidence?.productionDeployed !== false) reasons.push("Audit must not deploy to production");

  const checks = Array.isArray(evidence?.checks) ? evidence.checks : [];
  const details = [];
  for (const name of REQUIRED_CHECKS) {
    const matches = checks.filter((c) => c?.name === name && c?.sha === expectedSha);
    // Duplicate workflow runs do not hide failure: at least one successful
    // completed run proves a phase passed at this SHA; inconclusive is blocked.
    const passed = matches.some((c) => c.status === "completed" && c.conclusion === "success");
    const status = passed ? "passed" : matches.some((c) => c.conclusion === "failure") ? "failed" : "missing-or-pending";
    details.push({ name, status });
    if (!passed) reasons.push(`${name}: ${status} for exact SHA`);
  }

  const db = evidence?.database;
  if (db?.disposableIntegrationVerified !== true) reasons.push("Disposable database integration verification is missing");
  if (db?.highSeverityQueryCandidatesUnresolved !== 0) reasons.push("High-severity query-risk review is incomplete");
  if (db?.queryPlansReviewed !== true) reasons.push("Disposable database query-plan evidence is missing");
  if (evidence?.accountingAndStockContractsVerified !== true) {
    reasons.push("Cross-company accounting and stock behavior certification is missing");
  }
  return {
    status: reasons.length ? "blocked" : "verified",
    ok: reasons.length === 0,
    sha: expectedSha,
    checks: details,
    reasons,
    note: "This checks submitted evidence consistency, not the authenticity of the evidence. Verify GitHub checks and DB attestations at their source.",
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(new URL(`file://${process.argv[1]}`))) {
  const args = process.argv.slice(2);
  const sha = args.find((a) => a.startsWith("--sha="))?.slice(6) ?? "";
  const path = args.find((a) => a.startsWith("--evidence="))?.slice(11);
  if (!path || !sha || args.some((a) => !a.startsWith("--sha=") && !a.startsWith("--evidence="))) {
    console.error("Usage: node scripts/verify-engineering-phase6.mjs --sha=<40-digit-sha> --evidence=<json>");
    process.exitCode = 2;
  } else {
    try {
      const evidence = JSON.parse(readFileSync(path, "utf8"));
      const report = assessEngineeringReleaseEvidence(evidence, sha);
      console.log(JSON.stringify(report, null, 2));
      if (!report.ok) process.exitCode = 1;
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 2;
    }
  }
}
