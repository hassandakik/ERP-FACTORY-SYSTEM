#!/usr/bin/env node
// Summarize SARIF results when GitHub code scanning is not available to this
// repository (a private repository on GitHub Free): the results are kept as a
// workflow artifact instead of being uploaded, and this gate keeps the job
// honest by listing every result and, with --fail-on-error, failing on any
// error-level result (the findings code scanning would have shown as alerts).
//
// Usage: node scripts/ci-sarif-gate.mjs <file-or-directory> [--fail-on-error]

import fs from "node:fs";
import path from "node:path";

const args = process.argv.slice(2);
const failOnError = args.includes("--fail-on-error");
const target = args.find((arg) => !arg.startsWith("--"));
if (!target) {
  console.error("Usage: node scripts/ci-sarif-gate.mjs <file-or-directory> [--fail-on-error]");
  process.exit(2);
}

const files = fs.statSync(target).isDirectory()
  ? fs
      .readdirSync(target)
      .filter((name) => name.endsWith(".sarif"))
      .map((name) => path.join(target, name))
  : [target];
if (files.length === 0) {
  console.error(`No SARIF files found in ${target}`);
  process.exit(2);
}

const results = [];
for (const file of files) {
  const sarif = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const run of sarif.runs ?? []) {
    const rules = new Map();
    for (const rule of [...(run.tool?.driver?.rules ?? []), ...(run.tool?.extensions ?? []).flatMap((e) => e.rules ?? [])]) {
      rules.set(rule.id, rule);
    }
    for (const result of run.results ?? []) {
      const rule = rules.get(result.ruleId) ?? {};
      const level = result.level ?? rule.defaultConfiguration?.level ?? "warning";
      const location = result.locations?.[0]?.physicalLocation;
      results.push({
        level,
        ruleId: result.ruleId ?? "unknown",
        file: location?.artifactLocation?.uri ?? "unknown",
        line: location?.region?.startLine ?? 0,
        message: (result.message?.text ?? "").split("\n")[0].slice(0, 200),
      });
    }
  }
}

const counts = results.reduce((all, r) => ({ ...all, [r.level]: (all[r.level] ?? 0) + 1 }), {});
const errors = results.filter((r) => r.level === "error");
const lines = [
  `### SARIF results (${files.map((f) => path.basename(f)).join(", ")})`,
  "",
  "Code scanning is not available to this repository, so the full SARIF is kept as a workflow artifact.",
  "",
  `Results: ${results.length} (${Object.entries(counts).map(([k, v]) => `${k}: ${v}`).join(", ") || "none"})`,
  "",
  ...results.map((r) => `- **${r.level}** \`${r.ruleId}\` ${r.file}:${r.line} — ${r.message}`),
];
console.log(lines.join("\n"));
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`);

if (failOnError && errors.length > 0) {
  for (const r of errors) console.log(`::error file=${r.file},line=${r.line},title=${r.ruleId}::${r.message}`);
  console.error(`${errors.length} error-level result(s) found.`);
  process.exit(1);
}
