#!/usr/bin/env node
// One PR diff selects both core CI and UI specialists. Unknown input runs all
// lanes; execution gates separately reject missing outputs or failed jobs.
import fs from "node:fs";
import { fileURLToPath } from "node:url";

import { changedFilesForEvent, compileGlob } from "./ci-path-filter.mjs";

const CORE = ["repo_audits", "typecheck", "lint_format", "build", "backend", "frontend"];
const ALL = [...CORE, "i18n", "rtl", "mobile"];

// These lists preserve the former bash case patterns, where '*' also matches
// '/'. Convert that wildcard to '**' for the shared, bounded glob matcher.
function patterns(values) {
  return values.map((value) => compileGlob(value.replaceAll("*", "**")));
}

const TOOLCHAIN = patterns([
  "package.json",
  "package-lock.json",
  "npm-shrinkwrap.json",
  ".*-version",
  ".nvmrc",
  "tsconfig*.json",
  "vite.config.*",
  "vitest.config.*",
  "eslint.config.*",
  "drizzle.config.*",
]);
const UI = {
  mobile: patterns([
    "client/*",
    "scripts/verify-iphone-duo-*.mjs",
    "scripts/lib/iphone-duo-*.mjs",
    "scripts/verify-mobile-responsive-*.mjs",
    "scripts/verify-factory-mobile-*.mjs",
    "scripts/verify-factory-blue-theme-*.mjs",
    "scripts/lib/factory-mobile-*.mjs",
    "tests/e2e/ui-unification-browser.mjs",
    "tests/ui/factory-mobile-*",
    "docs/navigation/factory-navigation-registry.md",
    "scripts/audit-ux-module-consistency.mjs",
    "scripts/prepare-browser-smoke-fixture.mjs",
    "scripts/run-language-browser-smoke.mjs",
    "scripts/lib/browser-smoke-*.mjs",
    "scripts/verify-bandwidth-*.mjs",
    "scripts/verify-dialog-form-consistency.mjs",
    "tests/ui/mobile-responsive-*.test.ts",
    "tests/ui/*filter*.test.*",
    "docs/ui/mobile-tablet-web-regression.md",
    "docs/archive/mobile-responsive-phase-status.md",
    "tsconfig.mobile.json",
    "package.json",
    "package-lock.json",
  ]),
  rtl: patterns([
    "client/*",
    "shared/applicationLanguageContract.ts",
    "scripts/audit-i18n.mjs",
    "scripts/audit-i18n-*.mjs",
    "scripts/verify-program7d-accessibility-responsive.mjs",
    "scripts/verify-i18n-audit-classifier.mjs",
    "tests/rtl-responsive-accessibility.test.ts",
    "tests/i18n-release-gate.test.ts",
    "config/ratchets.json",
    "scripts/lib/ratchets.mjs",
    "vitest.config.i18n-contracts.ts",
    "package.json",
    "package-lock.json",
  ]),
  i18n: patterns([
    "client/*",
    "server/*",
    "shared/*",
    "scripts/audit-i18n.mjs",
    "scripts/audit-i18n-*.mjs",
    "scripts/verify-i18n-audit-classifier.mjs",
    "scripts/run-i18n-pr-ratchet.mjs",
    "scripts/verify-i18n-pr-ratchet.mjs",
    "scripts/audit-account-selector-new-code.mjs",
    "scripts/i18n-audit-lib.mjs",
    "tests/account-selector-audit.node.test.mjs",
    "tests/i18n-release-gate.test.ts",
    "config/ratchets.json",
    "scripts/lib/ratchets.mjs",
    "docs/archive/translation/*",
  ]),
};

function enable(flags, lanes) {
  for (const lane of lanes) flags[lane] = true;
}

function ciDefinition(file) {
  return (
    file.startsWith(".github/workflows/") ||
    file.startsWith(".github/actions/") ||
    (file.startsWith("scripts/ci-") && file.endsWith(".mjs"))
  );
}

/** Returns explicit booleans; callers must supply both old and new rename paths. */
export function classifyChanges(files) {
  const flags = Object.fromEntries(ALL.map((name) => [name, false]));
  flags.repo_audits = true;
  if (!Array.isArray(files) || files.length === 0 || files.some((file) => typeof file !== "string" || !file.trim())) {
    enable(flags, ALL);
    return flags;
  }

  for (const file of files) {
    if (ciDefinition(file)) {
      enable(flags, ALL);
      return flags;
    }
    if (file.endsWith(".md") || file.startsWith("docs/")) {
      // Specialist documentation below can still select UI contracts.
    } else if (file.startsWith("client/") || file.startsWith("public/")) {
      enable(flags, ["typecheck", "lint_format", "build", "frontend"]);
    } else if (file.startsWith("server/")) {
      enable(flags, ["typecheck", "lint_format", "build", "backend"]);
    } else if (file.startsWith("shared/")) {
      enable(flags, CORE);
    } else if (file.startsWith("tests/")) {
      enable(flags, ["typecheck", "lint_format", "backend", "frontend"]);
    } else if (file.startsWith("scripts/")) {
      enable(flags, ["typecheck", "lint_format"]);
    } else if (/^(migrations?|drizzle|db|database)\//.test(file)) {
      enable(flags, ["typecheck", "build", "backend"]);
    } else if (TOOLCHAIN.some((pattern) => pattern.test(file))) {
      enable(flags, CORE);
    } else if (!file.startsWith(".github/")) {
      enable(flags, CORE);
    }

    for (const [lane, matchers] of Object.entries(UI)) {
      if (matchers.some((matcher) => matcher.test(file))) flags[lane] = true;
    }
  }
  return flags;
}

async function main() {
  let files = null;
  let reason;
  try {
    ({ files, reason } = await changedFilesForEvent(process.env));
  } catch (error) {
    reason = `unavailable: ${error instanceof Error ? error.message : String(error)}`;
  }
  console.log(`Changed-file source: ${JSON.stringify(reason)}`);
  if (!Array.isArray(files) || files.length === 0)
    console.log("Unknown or empty changed-file list: running every lane.");
  const flags = classifyChanges(files);
  const outputs = Object.entries(flags)
    .map(([name, selected]) => `${name}=${selected}`)
    .join("\n");
  console.log(outputs);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `${outputs}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === fs.realpathSync(process.argv[1])) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
