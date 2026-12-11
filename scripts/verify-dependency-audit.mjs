#!/usr/bin/env node
/**
 * verify-dependency-audit.mjs
 *
 * Fails the build on any high or critical vulnerability in the production
 * dependency tree, except for advisories explicitly accepted below.
 *
 * This replaces a bare `npm audit --audit-level=critical`, which let every
 * high-severity finding through silently because npm has no way to accept a
 * single advisory. Here an exception must be written down, justified, and
 * given a review date — so "we looked at it and accepted it" and "nobody has
 * looked at it" stop being indistinguishable.
 *
 * Usage:  node scripts/verify-dependency-audit.mjs [--include-dev] [--report=path]
 *
 * By default only the production tree is audited, matching what actually ships.
 * --include-dev widens it to build and test tooling, for the scheduled sweep.
 */
import { execFileSync } from "child_process";
import { writeFileSync } from "node:fs";

const includeDev = process.argv.includes("--include-dev");
const reportArg = process.argv.find((arg) => arg.startsWith("--report="));
const reportPath = reportArg?.slice("--report=".length);
if (reportArg && !reportPath) {
  console.error("--report requires a non-empty output path.");
  process.exit(1);
}
const scope = includeDev ? "all dependencies" : "production dependencies";

/**
 * Vulnerabilities we have reviewed and accepted, keyed by package name.
 *
 * Every entry needs:
 *   advisories — the advisory IDs (GHSA-…) that were reviewed; any other
 *                advisory on the package still fails the build
 *   reason     — why this is not exploitable here, or why we cannot act yet
 *   reviewOn   — YYYY-MM-DD to re-check; the build warns once this passes
 *
 * An entry is NOT a way to silence a finding you have not investigated. If
 * an upstream fix appears, this script tells you to drop the exception.
 */
// No exceptions are currently needed. The former picomatch / tinyglobby / vite
// entry (GHSA-fc5q-39xc-vjpf) was removed once npm audit stopped reporting it.
const ACCEPTED = {};

const BLOCKING = new Set(["high", "critical"]);

const auditArgs = includeDev ? ["audit", "--json"] : ["audit", "--omit=dev", "--json"];

let raw;
try {
  raw = execFileSync("npm", auditArgs, {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
} catch (error) {
  // npm audit exits non-zero when it finds anything, but still prints the
  // report on stdout. An unavailable, malformed or error response must fail closed.
  raw = error.stdout;
  if (!raw) {
    console.error("❌  DEPENDENCY AUDIT FAILED");
    console.error(`   Could not run \`npm ${auditArgs.join(" ")}\`.`);
    console.error(`   ${error.message}`);
    process.exit(1);
  }
}

// Preserve the exact response used by this gate, including an error response,
// rather than querying npm again for an unrelated evidence artifact.
if (reportPath) writeFileSync(reportPath, raw, "utf8");

let report;
try {
  report = JSON.parse(raw);
} catch {
  console.error("❌  DEPENDENCY AUDIT FAILED");
  console.error("   `npm audit --json` did not return parseable JSON.");
  process.exit(1);
}

// npm's error response is also JSON. Never interpret it or an empty object
// as a clean audit. Require the npm v2 report and a consistent inventory.
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const severities = new Set(["info", "low", "moderate", "high", "critical"]);
if (
  !isObject(report) ||
  report.error ||
  report.auditReportVersion !== 2 ||
  !isObject(report.vulnerabilities) ||
  !isObject(report.metadata?.vulnerabilities) ||
  report.metadata.vulnerabilities.total !== Object.keys(report.vulnerabilities).length ||
  !Object.entries(report.vulnerabilities).every(
    ([name, finding]) =>
      isObject(finding) && finding.name === name && severities.has(finding.severity) && Array.isArray(finding.via)
  )
) {
  console.error("❌  DEPENDENCY AUDIT FAILED");
  console.error("   npm audit did not return a complete, valid vulnerability inventory.");
  process.exit(1);
}

const vulnerabilitiesByName = report.vulnerabilities;
const vulnerabilities = Object.values(vulnerabilitiesByName);
const blocking = [];
const accepted = [];

function advisoryId(entry) {
  const match = String(entry.url ?? "").match(/GHSA-[0-9a-z]{4}-[0-9a-z]{4}-[0-9a-z]{4}/i);
  return match ? match[0].toUpperCase() : `npm:${entry.source ?? entry.title ?? "unknown"}`;
}

/**
 * A finding is accepted only when everything behind it is a reviewed advisory:
 * its own advisories must be listed in its exception, and a package it is
 * vulnerable through (a string in `via`) must itself be accepted. A new
 * advisory on an excepted package therefore still fails the build.
 */
function isAccepted(name, seen = new Set()) {
  const exception = ACCEPTED[name];
  const vulnerability = vulnerabilitiesByName[name];
  if (!exception || !vulnerability) return false;
  if (seen.has(name)) return true;
  seen.add(name);
  const reviewed = new Set(exception.advisories.map((id) => id.toUpperCase()));
  return (vulnerability.via ?? []).every((entry) =>
    typeof entry === "string" ? isAccepted(entry, seen) : reviewed.has(advisoryId(entry))
  );
}

for (const vulnerability of vulnerabilities) {
  if (!BLOCKING.has(vulnerability.severity)) continue;
  if (isAccepted(vulnerability.name)) accepted.push({ vulnerability, exception: ACCEPTED[vulnerability.name] });
  else blocking.push(vulnerability);
}

const today = new Date().toISOString().slice(0, 10);
let warned = false;

for (const { vulnerability, exception } of accepted) {
  console.log(`ℹ️   Accepted: ${vulnerability.name} (${vulnerability.severity})`);
  console.log(`    ${exception.reason}`);

  if (exception.reviewOn < today) {
    console.log(`::warning::Audit exception for "${vulnerability.name}" was due for review on ${exception.reviewOn}.`);
    warned = true;
  }

  // fixAvailable turns truthy once upstream ships a patch — at which point
  // the exception is obsolete and should be deleted rather than carried. npm
  // also reports a "fix" that is only a breaking major change (for example a
  // downgrade of the parent package); that is the reason the exception exists,
  // so it is reported as information, not as an available fix.
  const fix = vulnerability.fixAvailable;
  if (fix && typeof fix === "object" && fix.isSemVerMajor) {
    console.log(`    Only a breaking change would remove it: ${fix.name}@${fix.version} (semver-major).`);
  } else if (fix) {
    console.log(
      `::warning::A fix is now available for "${vulnerability.name}". Apply it and remove the exception from scripts/verify-dependency-audit.mjs.`
    );
    warned = true;
  }
}

// An exception for something that no longer appears is dead weight — it will
// silently pre-approve the package if it ever returns.
for (const name of Object.keys(ACCEPTED)) {
  if (!accepted.some(({ vulnerability }) => vulnerability.name === name)) {
    console.log(
      `::warning::"${name}" has no high/critical advisory anymore. Remove its exception from scripts/verify-dependency-audit.mjs.`
    );
    warned = true;
  }
}

if (blocking.length > 0) {
  console.error("\n❌  DEPENDENCY AUDIT FAILED");
  console.error(`   ${blocking.length} unreviewed high/critical vulnerability(ies) in ${scope}:\n`);

  for (const vulnerability of blocking) {
    const advisories = (vulnerability.via ?? [])
      .filter((entry) => typeof entry === "object")
      .map((entry) => `${entry.title} (${entry.url})`);

    console.error(`   • ${vulnerability.name} — ${vulnerability.severity}`);
    for (const advisory of advisories) console.error(`     ${advisory}`);
    console.error(
      vulnerability.fixAvailable
        ? `     Fix: run \`npm audit fix${includeDev ? "" : " --omit=dev"}\` and commit the lockfile.\n`
        : "     No upstream fix. Replace the dependency, or add a reviewed exception\n" +
            "     to ACCEPTED in scripts/verify-dependency-audit.mjs.\n"
    );
  }

  process.exit(1);
}

const summary = `no unreviewed high/critical vulnerabilities in ${scope} (${accepted.length} accepted)`;
console.log(warned ? `⚠️   Dependency audit passed — ${summary}, with warnings above.` : `✅  Dependency audit passed — ${summary}.`);
