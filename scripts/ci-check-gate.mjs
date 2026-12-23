#!/usr/bin/env node
// Preserve the required aggregate context while rejecting missing selections,
// failed detection, and any selected lane that did not complete successfully.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const LANES = ["repo_audits", "typecheck", "lint_format", "build", "backend", "frontend", "architecture", "architecture_regression"];

const GROUPS = {
  "core-specialists": [
    "i18n",
    "rtl",
    "mobile",
    "actionlint",
    "zizmor",
    "source_size",
    "shared_helpers",
    "migrations"
  ],
  "security": [
    "dependency_audit",
    "dependency_review",
    "secret_scan",
    "focused",
    "semgrep",
    "fuzz",
    "codeql"
  ],
  "business": [
    "offline",
    "stock_transfer",
    "intercompany",
    "engineering",
    "posting_postgres",
    "attendance",
    "browser"
  ],
  "browser": [
    "journeys",
    "realtime",
    "transactional"
  ]
};

function booleanFlag(value) {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return null;
}

// Results come from the environment. Log only fixed labels, never raw input.
function resultLabel(value) {
  switch (value) {
    case "success":
      return "success";
    case "failure":
      return "failure";
    case "cancelled":
      return "cancelled";
    case "skipped":
      return "skipped";
    case undefined:
      return "missing";
    default:
      return "invalid";
  }
}

/** results additionally requires changes and backend_coverage conclusions. */
export function validateSelectedJobs(lanes, flags, results) {
  const errors = [];
  if (results?.changes !== "success") {
    errors.push(`changes: detection did not succeed (${resultLabel(results?.changes)})`);
  }
  for (const lane of lanes) {
    const selected = booleanFlag(flags?.[lane]);
    if (selected === null) {
      errors.push(`${lane}: selection must be an explicit true or false`);
      continue;
    }
    const expected = selected ? "success" : "skipped";
    for (const component of lane === "backend" ? [lane, "backend_coverage"] : [lane]) {
      if (results?.[component] !== expected) {
        errors.push(
          `${component}: ${selected ? "selected" : "unselected"} lane requires ${expected}, got ${resultLabel(results?.[component])}`
        );
      }
    }
  }
  return { ok: errors.length === 0, errors };
}

export function validateGate(flags, results) {
  return validateSelectedJobs(LANES, flags, results);
}

function main() {
  const groupArg = process.argv.find((arg) => arg.startsWith("--group="));
  const group = groupArg?.slice("--group=".length);
  const lanes = groupArg ? (Object.hasOwn(GROUPS, group) ? GROUPS[group] : null) : LANES;
  if (!lanes) {
    console.error("::error::Unknown CI gate group.");
    process.exitCode = 1;
    return;
  }
  const flags = {};
  const results = { changes: process.env.CHANGES_RESULT, backend_coverage: process.env.BACKEND_COVERAGE_RESULT };
  for (const lane of lanes) {
    const prefix = lane.toUpperCase();
    flags[lane] = process.env[`${prefix}_SELECTED`];
    results[lane] = process.env[`${prefix}_RESULT`];
  }
  const verdict = validateSelectedJobs(lanes, flags, results);
  if (!verdict.ok) {
    for (const error of verdict.errors) console.error(`::error::${error}`);
    process.exitCode = 1;
    return;
  }
  console.log("CI Gate accepted all applicable jobs.");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) main();
