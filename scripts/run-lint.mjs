#!/usr/bin/env node
/**
 * run-lint.mjs
 *
 * `npm run lint`. Runs ESLint once over the application source and the tests, and fails on
 * any error and on any warning. Every rule in eslint.config.js is at error
 * level; warnings are still refused here in case a preset or plugin emits one,
 * so the zero cannot erode.
 *
 * This replaced the lint-warning ratchet (config/lint-warning-ratchet.json)
 * once its warning and error ceilings had both reached zero: there is no
 * ceiling to raise any more.
 *
 * The machine-readable report is written to artifacts/lint/eslint-report.json
 * before any check, so it exists on a red run too; scripts/audit-lint-warnings.mjs
 * (npm run audit:lint-ratchet) re-checks that report without a second lint run.
 *
 * Usage:
 *   npm run lint
 *   node scripts/run-lint.mjs --quiet     # report only, exit 0 regardless
 */
import { loadESLint } from "eslint";
import { mkdirSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";

export const LINT_PATTERNS = [
  "client/src/**/*.{ts,tsx}",
  "server/**/*.ts",
  "shared/**/*.ts",
  "scripts/**/*.mjs",
  "tests/**/*.{ts,tsx,mts,mjs}",
];
export const LINT_REPORT_PATH = "artifacts/lint/eslint-report.json";

const ROOT = process.cwd();
const quiet = process.argv.includes("--quiet");

const ESLint = await loadESLint({ useFlatConfig: true });
const eslint = new ESLint();
const results = await eslint.lintFiles(LINT_PATTERNS);

const reportFile = resolve(ROOT, LINT_REPORT_PATH);
mkdirSync(dirname(reportFile), { recursive: true });
writeFileSync(reportFile, `${JSON.stringify(results, null, 2)}\n`);

let errors = 0;
let warnings = 0;
for (const result of results) {
  errors += result.errorCount;
  warnings += result.warningCount;
}

if (errors > 0 || warnings > 0) {
  const formatter = await eslint.loadFormatter("stylish");
  console.log(
    await formatter.format(results.filter((result) => result.errorCount > 0 || result.warningCount > 0))
  );
}

console.log(
  `Linted ${results.length} files: ${errors} error(s), ${warnings} warning(s). Report: ${LINT_REPORT_PATH}`
);

if (errors > 0 || warnings > 0) {
  console.error(
    `\nESLint must report zero errors and zero warnings; there is no allowance. Fix the findings above.`
  );
  process.exit(quiet ? 0 : 1);
}
