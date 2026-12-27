#!/usr/bin/env node
/**
 * run-ratchets.mjs
 *
 * `npm run audit:ratchets`. Runs every ratchet in config/ratchets.json, and the
 * zero rules that replaced the ratchets which reached zero, and prints one line
 * per check. Exits non-zero when any check fails.
 *
 * Each ratchet keeps its own npm alias (audit:god-files, audit:write-evidence,
 * audit:ui-unification, ...) for running one at a time; this is the single
 * command that runs them all. tests/config-readme.test.ts fails when a section
 * of config/ratchets.json has no entry here, so a new ratchet cannot be added
 * without being run.
 *
 * Checks marked `database: true` need DATABASE_URL pointing at a migrated
 * database (npm run db:migrate), the same as the backend suite. Without it they
 * are reported as SKIPPED and the run exits non-zero, because a ratchet that
 * did not run has not passed.
 *
 * Usage:
 *   npm run audit:ratchets
 *   npm run audit:ratchets -- --only god-file-boundaries --only code-line-policy
 *   npm run audit:ratchets -- --list
 */
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ratchetSections } from "./lib/ratchets.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const node = process.execPath;
const vitest = (...files) => [node, "node_modules/vitest/vitest.mjs", "run", ...files];

/** Every section of config/ratchets.json, with the commands that enforce it. */
export const RATCHET_CHECKS = {
  "architecture-exceptions": { commands: [[node, "--test", "tests/architecture-ratchet.node.test.mjs"]] },
  "api-smoke-baseline": {
    database: true,
    commands: [[node, "node_modules/vitest/vitest.mjs", "run", "--config", "vitest.config.smoke-sweep.ts"]],
  },
  "ci-ratchet-allowances": {
    database: true,
    commands: [
      vitest("tests/god-file-boundaries.test.ts", "tests/source-text-assertions.test.ts", "tests/route-manifest.test.ts"),
    ],
  },
  "code-line-policy": { commands: [[node, "scripts/audit-file-lines.mjs"]] },
  "code-shape-ratchet": {
    commands: [[node, "scripts/audit-code-shape-ratchet.mjs"], vitest("tests/code-shape-ratchet.test.ts")],
  },
  "company-scope-review": {
    commands: [
      [node, "scripts/audit-company-scope.mjs", "--fail-on-findings"],
      vitest("tests/company-scope-audit-contract.test.ts"),
    ],
  },
  "god-file-boundaries": { commands: [vitest("tests/god-file-boundaries.test.ts")] },
  "local-formatter-ratchet": {
    commands: [[node, "scripts/audit-local-formatters.mjs"], vitest("tests/local-formatter-ratchet.test.ts")],
  },
  "client-api-url-ratchet": {
    commands: [[node, "scripts/audit-client-api-urls.mjs"], vitest("tests/client-api-url-ratchet.test.ts")],
  },
  "inline-role-check-ratchet": {
    commands: [[node, "scripts/audit-inline-role-checks.mjs"], vitest("tests/inline-role-check-ratchet.test.ts")],
  },
  "balance-recompute-ratchet": {
    commands: [[node, "scripts/audit-balance-recompute.mjs"], vitest("tests/balance-recompute-ratchet.test.ts")],
  },
  "layering-debt-ratchet": {
    commands: [[node, "scripts/audit-layering-debt-ratchet.mjs"], vitest("tests/layering-debt-ratchet.test.ts")],
  },
  "i18n-raw-literals": { commands: [[node, "scripts/audit-i18n-raw-literals.mjs"]] },
  "i18n-audit-policy": { commands: [[node, "scripts/verify-i18n-audit-classifier.mjs"]] },
  "i18n-phase14-baseline": { commands: [[node, "scripts/audit-i18n.mjs"]] },
  "i18n-phase9-final-release": { commands: [[node, "scripts/verify-final-i18n-baseline.mjs"]] },
  "rtl-physical-utilities": { commands: [[node, "scripts/audit-rtl-physical-utilities.mjs"]] },
  "runtime-only-tables": { commands: [vitest("tests/runtime-only-tables-ratchet.test.ts")] },
  "source-text-assertion-baseline": { commands: [vitest("tests/source-text-assertions.test.ts")] },
  "theme-token-ratchet": {
    commands: [[node, "scripts/audit-theme-tokens.mjs"], vitest("tests/theme-token-ratchet.test.ts")],
  },
  "unbounded-list-endpoints": {
    commands: [[node, "scripts/audit-unbounded-list-endpoints.mjs"], vitest("tests/unbounded-list-endpoints-ratchet.test.ts")],
  },
  "ui-unification-ratchet": { commands: [[node, "scripts/audit-ui-unification-ratchet.mjs"]] },
  "voucher-write-evidence-review": {
    commands: [[node, "scripts/audit-write-evidence.mjs"], vitest("tests/write-evidence-ratchet.test.ts")],
  },
  "write-evidence-baseline": {
    commands: [[node, "scripts/audit-write-evidence.mjs"], vitest("tests/write-evidence-ratchet.test.ts")],
  },
};

/** Former ratchets that reached zero and are now absolute rules with no baseline. */
export const ZERO_RULE_CHECKS = {
  "zero: float money": { commands: [vitest("tests/no-float-money.test.ts")] },
  "zero: type escapes": { commands: [[node, "scripts/audit-type-escapes.mjs"]] },
  "zero: test type errors": {
    commands: [[node, "scripts/verify-test-typecheck.mjs"], vitest("tests/test-typecheck-zero.test.ts")],
  },
  "zero: untested sensitive write routes": { commands: [[node, "scripts/audit-write-route-coverage.mjs"]] },
  "zero: orphaned scripts": { commands: [[node, "scripts/audit-script-inventory.mjs"]] },
  "zero: untranslated interface text": {
    commands: [[node, "scripts/audit-i18n-coverage.mjs"], vitest("tests/i18n-coverage.test.ts")],
  },
  "zero: conflicting translations": {
    commands: [[node, "scripts/audit-i18n-terminology.mjs"], vitest("tests/i18n-terminology-glossary.test.ts")],
  },
  "zero: unhandled promises": {
    commands: [
      [node, "--max-old-space-size=10240", "scripts/verify-promise-lint.mjs"],
      vitest("tests/promise-lint-zero.test.ts"),
    ],
  },
  "zero: lint warnings and errors": { commands: [[node, "--max-old-space-size=6144", "scripts/run-lint.mjs"]] },
};

function parseArgs(argv) {
  const only = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--only" && argv[index + 1]) only.push(argv[++index]);
  }
  return { only, list: argv.includes("--list") };
}

function main() {
  const { only, list } = parseArgs(process.argv.slice(2));
  const sections = ratchetSections();
  const missing = sections.filter((section) => !RATCHET_CHECKS[section]);
  const stale = Object.keys(RATCHET_CHECKS).filter((name) => !sections.includes(name));
  if (missing.length > 0 || stale.length > 0) {
    console.error(
      `scripts/run-ratchets.mjs is out of step with config/ratchets.json. ` +
        `Sections with no check: ${missing.join(", ") || "none"}. Checks with no section: ${stale.join(", ") || "none"}.`
    );
    process.exit(1);
  }

  const all = { ...RATCHET_CHECKS, ...ZERO_RULE_CHECKS };
  if (list) {
    for (const name of Object.keys(all)) console.log(name);
    return;
  }
  const unknown = only.filter((name) => !all[name]);
  if (unknown.length > 0) {
    console.error(`Unknown check(s): ${unknown.join(", ")}. Run with --list to see them.`);
    process.exit(2);
  }
  const selected = only.length > 0 ? only : Object.keys(all);

  // Several ratchets share an audit; run each distinct command once.
  const outcomes = new Map();
  const results = [];
  for (const name of selected) {
    const check = all[name];
    if (check.database && !process.env.DATABASE_URL) {
      results.push({ name, status: "SKIPPED", detail: "needs DATABASE_URL (a migrated database)" });
      continue;
    }
    let failedCommand = null;
    for (const command of check.commands) {
      const key = command.join("\u0000");
      if (!outcomes.has(key)) {
        console.log(`\n▶ ${name}: ${command.slice(1).join(" ")}`);
        const result = spawnSync(command[0], command.slice(1), { cwd: projectRoot, stdio: "inherit" });
        outcomes.set(key, result.status === 0);
      }
      if (!outcomes.get(key)) {
        failedCommand = command.slice(1).join(" ");
        break;
      }
    }
    results.push(
      failedCommand ? { name, status: "FAILED", detail: failedCommand } : { name, status: "passed", detail: "" }
    );
  }

  console.log("\nRatchet summary");
  for (const { name, status, detail } of results) {
    console.log(`  ${status.padEnd(7)}  ${name}${detail ? `  (${detail})` : ""}`);
  }
  const notPassed = results.filter((result) => result.status !== "passed");
  if (notPassed.length > 0) {
    console.error(`\n${notPassed.length} of ${results.length} check(s) did not pass.`);
    process.exit(1);
  }
  console.log(`\nAll ${results.length} check(s) passed.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
