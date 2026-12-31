#!/usr/bin/env node
/**
 * audit-script-inventory.mjs
 *
 * Keeps scripts/ honest about what is actually enforced.
 *
 * Every verify-*.mjs and audit-*.mjs is classified as:
 *
 *   wired    — invoked by an automatic GitHub Actions workflow or CircleCI;
 *   manual   — exposed by package.json or a workflow_dispatch-only workflow,
 *              but not automatically enforced;
 *   chained  — invoked by another script/test only;
 *   orphan   — nothing invokes or exposes it.
 *
 * The distinction matters: an npm alias makes a script runnable, not a CI gate.
 * Automatic wired scripts must pass on a bare checkout unless their declared
 * environment dependency (ENVIRONMENT_DEPENDENT below) makes that impossible.
 * Orphans are forbidden outright: the orphan ceiling and the known-failing
 * exception list both reached zero, so config/script-inventory.json was
 * removed and neither can be raised again.
 *
 * Usage:
 *   npm run audit:scripts
 *   node scripts/audit-script-inventory.mjs --json
 *   node scripts/audit-script-inventory.mjs --list
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SELF = "audit-script-inventory.mjs";

/**
 * Scripts the audit does not execute, because they cannot run on a bare
 * checkout. Each entry says why. An entry for a script that no longer exists fails.
 */
export const ENVIRONMENT_DEPENDENT = {
  "audit-architecture-ratchet.mjs": "Requires Git history and installed TypeScript; runs in the architecture census PR job.",
  "audit-architecture-census.mjs": "Requires a Git checkout with history and installed TypeScript; runs in the dedicated architecture census PR job.",
  "audit-frontend-surface.mjs":
    "Lists files with git ls-files and records git rev-parse HEAD; runs in the engineering-phase4 workflow on a full checkout. Backend test shards consume a source-only archive without .git.",
  "audit-file-lines.mjs":
    "Requires a Git worktree with the frozen baseline commit and history; the dedicated code-file-line-policy workflow checks out full Git history and runs this blocking gate. CI repository audits consume a source-only archive without .git.",
  "verify-database-release.mjs":
    "Requires --commit=<sha> and release evidence; refuses to run without them.",
  "verify-engineering.mjs":
    "Requires --sha=<40-digit-sha> and --evidence=<json> release evidence; fails closed without them.",
  "verify-restore-target.mjs":
    "Validates a restore target database URL supplied by the caller.",
  "verify-server-bundle.mjs":
    "Reads dist/ \u2014 requires npm run build.",
  "verify-runtime-dependencies.mjs":
    "Reads esbuild's metafile from dist/ \u2014 requires npm run build.",
  "verify-production-artifact.mjs":
    "Inspects the built production artifact.",
  "verify-dependency-audit.mjs":
    "Runs npm audit, which needs registry access.",
  "verify-sp-migration-rehearsal.mjs":
    "Executes a migration rehearsal against a database.",
  "verify-database-backup.mjs":
    "Exercises backup and restore against a database.",
  "verify-memory-stabilization.mjs":
    "Measures runtime memory against a running server.",
  "verify-promise-lint.mjs":
    "Builds the full type-aware program (about 10 GB heap, several minutes), beyond this audit's 120 s child limit; the blocking 'Promise lint has zero findings' PR-checks step runs it with that heap.",
  "audit-coverage-ratchet.mjs":
    "Reads coverage/ \u2014 requires a coverage run.",
  "audit-lint-warnings.mjs":
    "Reads artifacts/lint/eslint-report.json \u2014 requires npm run lint.",
  "audit-god-file-boundaries.mjs":
    "Reports reviewed growth allowances as failures; the gate is tests/god-file-boundaries.test.ts, which consults the ci-ratchet-allowances section of config/ratchets.json.",
  "verify-mobile-responsive-foundation-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-mobile-responsive-factory-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-erp-mobile-program.mjs":
    "Drives a real browser against a running test server \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL; runs in the nightly audit's rendered-pages job.",
  "verify-factory-mobile-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-factory-blue-theme-browser.mjs":
    "Renders production CSS in Chromium; requires npm run build to generate dist/public/assets and a working Puppeteer browser.",
  "verify-axe-browser-scan.mjs":
    "Runs axe-core in a real browser against a built running test server \u2014 requires the disposable Phase 9 PostgreSQL fixture, ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-factory-blue-theme-auth-browser.mjs":
    "Renders authenticated Factory pages; requires a built running test server, disposable PostgreSQL fixture, test company, and ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD.",
  "verify-iphone-duo-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-retail-pos-layout-browser.mjs":
    "Measures the Retail POS layout in a real browser against a running test server \u2014 requires the disposable fixture with ERP_DUO_CREATE_FIXTURES=1, ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-mobile-responsive-erp-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-mobile-responsive-regression-browser.mjs":
    "Drives a real browser against a running deployment \u2014 requires ERP_SMOKE_USERNAME/ERP_SMOKE_PASSWORD and a reachable ERP_SMOKE_BASE_URL.",
  "verify-remote-support-rollout-metrics.mjs":
    "Polls remote-support rollout metrics from a running deployment \u2014 requires REMOTE_SUPPORT_GATE_BASE_URL/REMOTE_SUPPORT_GATE_USERNAME/REMOTE_SUPPORT_GATE_PASSWORD. Run it manually against staging with those secrets; its CI canary workflow was removed on 2026-12-01.",
  "verify-offline-read-browser.mjs":
    "Launches a real headless Chromium for the IndexedDB acceptance; requires google-chrome/chromium or CHROME_BIN (CI ubuntu runners provide Chrome).",
  "verify-nightly-transaction-reconciliation.mjs":
    "Reads disposable heliumdb fixture and browser reports; requires a local test database plus NODE_ENV=test, ERP_E2E_DISPOSABLE_DB=1 and TRAINING_SANDBOX_VERIFIED=1. Fails closed when run on an unseeded checkout.",
  "verify-new-company-release.mjs":
    "Creates companies in a fresh disposable database, starts the built server and drives Chrome; the Migrations PR job runs it.",
  "audit-shared-helpers.mjs":
    "Requires the PR merge-base and full Git history; the Shared helper rules PR job runs it with fetch-depth: 0.",
  "audit-account-selector-new-code.mjs":
    "Requires the PR merge-base and full Git history to diff account-selector source; the UI Quality PR job enforces this ratchet with fetch-depth: 0. CI Repository Audits uses a source archive without .git.",
};

function listScripts() {
  return fs
    .readdirSync(path.join(projectRoot, "scripts"))
    .filter((name) => /^(verify|audit)-.*\.mjs$/.test(name))
    .sort();
}

function walkTextFiles(root, out = new Map()) {
  const absolute = path.join(projectRoot, root);
  if (!fs.existsSync(absolute)) return out;
  const stat = fs.statSync(absolute);
  if (!stat.isDirectory()) {
    try {
      out.set(root.split(path.sep).join("/"), fs.readFileSync(absolute, "utf8"));
    } catch {
      // Binary/unreadable files cannot invoke scripts.
    }
    return out;
  }

  for (const entry of fs.readdirSync(absolute, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist") continue;
    walkTextFiles(path.join(root, entry.name), out);
  }
  return out;
}

// A script path listed as a file for a formatter or linter to check is not an invocation of that script.
function withoutFormatterFileLists(text) {
  const kept = [];
  let skipping = false;
  for (const line of text.split("\n")) {
    if (!skipping && /\b(?:prettier|eslint)\b/.test(line) && /\\\s*$/.test(line)) {
      skipping = true;
      kept.push(line);
      continue;
    }
    if (skipping) {
      skipping = /\\\s*$/.test(line);
      continue;
    }
    kept.push(line);
  }
  return kept.join("\n");
}

function collectSources() {
  const ci = new Map();
  const chains = new Map();
  walkTextFiles(".github/workflows", ci);
  walkTextFiles(".circleci", ci);
  for (const [file, text] of ci) ci.set(file, withoutFormatterFileLists(text));
  walkTextFiles("scripts", chains);
  walkTextFiles("tests", chains);
  return { ci, chains };
}

function workflowIsAutomatic(file, text) {
  if (file.startsWith(".circleci/")) return true;
  return /^\s*(?:push|pull_request|schedule):/m.test(text);
}

function packageAliases() {
  const pkg = JSON.parse(fs.readFileSync(path.join(projectRoot, "package.json"), "utf8"));
  return pkg.scripts ?? {};
}

function aliasesForScript(script, aliases) {
  const needle = `scripts/${script}`;
  return Object.entries(aliases)
    .filter(([, command]) => typeof command === "string" && command.includes(needle))
    .map(([name, command]) => ({ name, command }));
}

function aliasReferenced(text, alias) {
  const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\bnpm\\s+(?:run\\s+)?${escaped}(?:\\s|$)`).test(text);
}

function sourceReferencesScript(text, script, scriptAliases) {
  if (text.includes(script)) return true;
  return scriptAliases.some(({ name }) => aliasReferenced(text, name));
}

function classify(script, ciSources, chainSources, aliases) {
  const scriptAliases = aliasesForScript(script, aliases);
  const automatic = [];
  const manualWorkflows = [];
  const chains = [];

  for (const [file, text] of ciSources) {
    if (!sourceReferencesScript(text, script, scriptAliases)) continue;
    if (workflowIsAutomatic(file, text)) automatic.push(file);
    else manualWorkflows.push(file);
  }

  for (const [file, text] of chainSources) {
    if (file === `scripts/${script}`) continue;
    if (text.includes(script)) chains.push(file);
  }

  if (automatic.length) {
    return { bucket: "wired", invokedBy: automatic, manualWorkflows, chains, aliases: scriptAliases };
  }
  if (manualWorkflows.length || scriptAliases.length) {
    return {
      bucket: "manual",
      invokedBy: [...manualWorkflows, ...scriptAliases.map(({ name }) => `package.json#${name}`)],
      manualWorkflows,
      chains,
      aliases: scriptAliases,
    };
  }
  if (chains.length) return { bucket: "chained", invokedBy: chains, manualWorkflows, chains, aliases: [] };
  return { bucket: "orphan", invokedBy: [], manualWorkflows: [], chains: [], aliases: [] };
}

function packageInvocationArgs(script, scriptAliases) {
  for (const { command } of scriptAliases) {
    const marker = `scripts/${script}`;
    const index = command.indexOf(marker);
    if (index < 0) continue;
    const tail = command.slice(index + marker.length).trim();
    if (!tail) return [];
    return tail.split(/\s+/).filter(Boolean);
  }
  return [];
}

function directInvocationArgs(script, invokedBy, ciSources) {
  const escaped = script.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`(?:node\\s+)?scripts/${escaped}([^\\n]*)`);
  for (const file of invokedBy) {
    const text = ciSources.get(file);
    if (!text) continue;
    const match = text.match(pattern);
    if (!match) continue;
    const tail = match[1]
      .replace(/\\\s*$/, "")
      .trim();
    // GitHub Actions expands this Bash array at runtime; it is not a literal Node argument.
    if (/\$\{[A-Za-z_][A-Za-z0-9_]*\[@\]\}/.test(tail)) return [];
    return tail ? tail.split(/\s+/).filter(Boolean) : [];
  }
  return [];
}

function invocationArgs(script, entry, ciSources) {
  const packageArgs = packageInvocationArgs(script, entry.aliases ?? []);
  if (packageArgs.length) return packageArgs;
  return directInvocationArgs(script, entry.invokedBy ?? [], ciSources);
}

function executeScript(script, args) {
  return spawnSync(process.execPath, [path.join("scripts", script), ...args], {
    cwd: projectRoot,
    encoding: "utf8",
    // The full single-threaded test compiler can take several minutes on small runners.
    timeout: script === "verify-test-typecheck.mjs" ? 480000 : 120000,
    maxBuffer: 64 * 1024 * 1024,
  });
}

export function auditScriptInventory({ run = true } = {}) {
  const scriptsOnDisk = listScripts();
  const scriptSet = new Set(scriptsOnDisk);
  const environmentDependent = new Map(Object.entries(ENVIRONMENT_DEPENDENT));
  const aliases = packageAliases();
  const { ci, chains } = collectSources();
  const failures = [];
  const scripts = [];

  for (const [script, reason] of environmentDependent) {
    if (!scriptSet.has(script)) failures.push(`environmentDependent lists ${script}, but that script no longer exists.`);
    if (!String(reason ?? "").trim()) failures.push(`environmentDependent.${script} must explain why the script cannot run here.`);
  }
  for (const script of scriptsOnDisk) {
    const entry = classify(script, ci, chains, aliases);
    let passes = null;
    const needsExecution =
      run &&
      script !== SELF &&
      !environmentDependent.has(script) &&
      entry.bucket === "wired";

    if (needsExecution) {
      const result = executeScript(script, invocationArgs(script, entry, ci));
      passes = result.status === 0;
      if (entry.bucket === "wired" && !passes) {
        const detail = `${result.stderr || result.stdout || ""}`.trim().split("\n").slice(0, 3).join(" / ");
        failures.push(
          `scripts/${script} is automatically wired through ${entry.invokedBy.join(", ")} but exits non-zero: ${detail || "no output"}`
        );
      }
    }

    scripts.push({ script, ...entry, passes });
  }

  const orphans = scripts.filter((entry) => entry.bucket === "orphan");
  if (orphans.length > 0) {
    failures.push(
      `${orphans.length} verify/audit scripts are invoked or exposed by nothing: ` +
        `${orphans.map((entry) => entry.script).join(", ")}. Wire each up, expose it intentionally, or delete it.`
    );
  }

  return {
    failures,
    scripts,
    summary: {
      total: scripts.length,
      wired: scripts.filter((entry) => entry.bucket === "wired").length,
      manual: scripts.filter((entry) => entry.bucket === "manual").length,
      chained: scripts.filter((entry) => entry.bucket === "chained").length,
      orphan: orphans.length,
      environmentDependent: environmentDependent.size,
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const report = auditScriptInventory();

  if (process.argv.includes("--json")) {
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.failures.length > 0 ? 1 : 0);
  }

  if (process.argv.includes("--list")) {
    for (const bucket of ["wired", "manual", "chained", "orphan"]) {
      const entries = report.scripts.filter((entry) => entry.bucket === bucket);
      console.log(`\n${bucket} (${entries.length})`);
      for (const entry of entries) console.log(`  ${entry.script}`);
    }
    console.log("");
  }

  const { summary } = report;
  console.log(
    `Scripts: ${summary.total} — ${summary.wired} automatic gates, ${summary.manual} manual, ` +
      `${summary.chained} chained, ${summary.orphan} orphaned.`
  );

  if (report.failures.length > 0) {
    console.error(report.failures.join("\n"));
    process.exitCode = 1;
  }
}
