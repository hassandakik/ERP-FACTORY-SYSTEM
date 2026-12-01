#!/usr/bin/env node
/**
 * Phase 6 cross-module source/test coverage and optional release-evidence gate.
 * A source pass is NOT a certification. --certify requires explicit, exact-SHA,
 * human/CI evidence for every mandatory integration and browser gate.
 *
 * node scripts/verify-unification-phase6.mjs
 * node scripts/verify-unification-phase6.mjs --certify <evidence.json> --sha <40-char Git SHA>
 */
import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "scripts/unification-phase6-certification.json"), "utf8"));
const argv = process.argv.slice(2);
const getArg = (name) => {
  const index = argv.indexOf(name);
  return index === -1 ? null : argv[index + 1] ?? null;
};
const failures = [];
const checked = new Set();
const expectedDomains = ["tenant-access", "parties", "finance", "inventory", "factory-dispatch", "retail", "documents"];
if (manifest.schemaVersion !== 1 || manifest.phase !== 6) failures.push("Wrong certification manifest schema or phase");
if (JSON.stringify(manifest.domains.map((d) => d.id)) !== JSON.stringify(expectedDomains)) {
  failures.push("Certification domain inventory was deleted or reordered");
}
for (const key of ["requiresExactHeadSha", "requiresDisposableDatabase", "requiresBrowserEvidence", "requiresPassingCi", "prohibitProductionWrites", "prohibitMainMerge"]) {
  if (manifest.policy[key] !== true) failures.push("Phase 6 required safety gate disabled: " + key);
}
if (manifest.policy.targetBranch !== "feature/unification-phase1-security-parity-20261123") {
  failures.push("Wrong certification branch; do not certify a different branch");
}
for (const domain of manifest.domains) {
  for (const name of ["testPaths", "sourcePaths", "checks"]) {
    if (!Array.isArray(domain[name]) || domain[name].length === 0) failures.push(domain.id + ": missing " + name);
  }
  for (const relativeFile of [...domain.testPaths, ...domain.sourcePaths]) {
    if (path.isAbsolute(relativeFile) || relativeFile.split("/").includes("..")) {
      failures.push(domain.id + ": unsafe path " + relativeFile);
      continue;
    }
    const absolute = path.resolve(root, relativeFile);
    if (!absolute.startsWith(root + path.sep) || !fs.existsSync(absolute)) {
      failures.push(domain.id + ": missing file " + relativeFile);
      continue;
    }
    checked.add(relativeFile);
    if (domain.testPaths.includes(relativeFile)) {
      const contents = fs.readFileSync(absolute, "utf8");
      if (!(contents.includes("describe(") || contents.includes("it(") || contents.includes("test("))) {
        failures.push(domain.id + ": test is empty/incomplete: " + relativeFile);
      }
    }
  }
}
const evidencePath = getArg("--certify");
const targetSha = getArg("--sha");
let certified = false;
if (argv.includes("--certify")) {
  if (!evidencePath || !targetSha || !/^[0-9a-f]{40}$/.test(targetSha)) {
    failures.push("Certification requires --certify evidence.json and --sha exact 40-character commit");
  } else {
    let evidence;
    try { evidence = JSON.parse(fs.readFileSync(path.resolve(evidencePath), "utf8")); }
    catch { failures.push("Missing or unreadable certification evidence file"); }
    if (evidence) {
      if (evidence.headSha !== targetSha || evidence.branch !== manifest.policy.targetBranch) {
        failures.push("Evidence SHA or branch does not match requested certification target");
      }
      // Each proof must identify its actual test output, actor, and disposition.
      for (const required of ["ci", "disposableDb", "browser"]) {
        const gate = evidence[required];
        if (!gate || gate.status !== "passed" || typeof gate.proofUrl !== "string" || !/^https:\/\//.test(gate.proofUrl)) {
          failures.push("Missing independent passing evidence for " + required);
        }
      }
      for (const domain of manifest.domains) {
        const gate = evidence.domains?.[domain.id];
        if (!gate || gate.status !== "passed" || gate.headSha !== targetSha ||
          typeof gate.proofUrl !== "string" || !/^https:\/\//.test(gate.proofUrl)) {
          failures.push("Missing exact-SHA passing evidence for domain " + domain.id);
        }
      }
      certified = failures.length === 0;
    }
  }
}
const output = {
  phase: 6,
  status: failures.length ? "FAIL" : certified ? "EVIDENCE_CONTRACT_PASS" : "SOURCE_MATRIX_PASS_ONLY",
  certified,
  checkedFiles: checked.size,
  domainCount: manifest.domains.length,
  evidenceChecked: Boolean(evidencePath),
  failures,
  disclaimer: "Source checks alone do not execute tests or certify financial/stock accuracy. Evidence links still require human review.",
};
process.stdout.write(JSON.stringify(output, null, 2) + "\n");
if (failures.length) process.exitCode = 1;
