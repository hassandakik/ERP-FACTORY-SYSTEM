#!/usr/bin/env node
/**
 * audit-lint-warnings.mjs
 *
 * `npm run audit:lint-ratchet`. Re-checks the report `npm run lint` wrote to
 * artifacts/lint/eslint-report.json without paying for a second ESLint run, and
 * fails on any error or warning in it, listing the count per rule.
 *
 * The per-rule warning ratchet this used to enforce reached zero in every rule,
 * so the rule is now absolute: zero errors, zero warnings.
 */
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { fileURLToPath } from "url";

const REPORT_PATH = "artifacts/lint/eslint-report.json";

export function auditLintReport(reportPath = resolve(process.cwd(), REPORT_PATH)) {
  if (!existsSync(reportPath)) return { missingReport: true, failures: [], byRule: {} };

  const results = JSON.parse(readFileSync(reportPath, "utf8"));
  const byRule = {};
  let errors = 0;
  let warnings = 0;
  for (const result of results) {
    errors += result.errorCount;
    warnings += result.warningCount;
    for (const message of result.messages) {
      const rule = message.ruleId ?? "(no-rule)";
      byRule[rule] = (byRule[rule] ?? 0) + 1;
    }
  }

  const failures = [];
  if (errors > 0) failures.push(`${errors} ESLint error(s) in the report; there must be none.`);
  if (warnings > 0) failures.push(`${warnings} ESLint warning(s) in the report; there must be none.`);
  return { missingReport: false, lintedFiles: results.length, errors, warnings, byRule, failures };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = auditLintReport();

  if (report.missingReport) {
    console.error(`No lint report at ${REPORT_PATH}. Run \`npm run lint\` first.`);
    process.exit(1);
  }

  if (report.failures.length > 0) {
    for (const [rule, count] of Object.entries(report.byRule).sort((a, b) => b[1] - a[1])) {
      console.error(`   ${String(count).padStart(6)}  ${rule}`);
    }
    console.error(report.failures.join("\n"));
    process.exit(1);
  }

  console.log(`Lint report clean: ${report.lintedFiles} files, 0 errors, 0 warnings.`);
}
