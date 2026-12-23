import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkConnectorContract, verifyAttendanceDelta, verifyFactoryIntelligenceDelta, verifySignInDelta } from "./lib/hmd-connector-contract.mjs";

const [erp, connector] = process.argv.slice(2);
assert.ok(erp && connector && process.argv.length === 4, "Usage: node scripts/hmd-connector-contract-check.mjs ERP_DIR CONNECTOR_DIR");
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const pin = read(erp, ".github/hmd-connector-compatibility.json");
assert.equal(git(connector, "rev-parse", "HEAD"), pin.connectorCommit, "Wrong connector checkout");
assert.equal(git(erp, "status", "--porcelain", "--untracked-files=no"), "", "ERP tracked files changed during checkout");
assert.equal(git(connector, "status", "--porcelain", "--untracked-files=no"), "", "Connector tracked files changed during checkout");
const sourceLock = read(connector,"audit/source-lock.json");
const reconciliation = read(connector,"audit/reconciliation.json");
const navigation = read(connector,"audit/navigation.json");
const permissionSources = read(connector,"audit/permission-sources.json");
const attendance = read(connector,"audit/attendance-exclusions.json");
const intelligenceReview = read(connector,"audit/factory-intelligence-exclusions.json");
// Each reviewed delta is undone newest first, so older evidence is checked against its own bytes.
const signIn = verifySignInDelta(read(connector,"audit/sign-in-exclusions.json"),[intelligenceReview,attendance],file=>readFileSync(path.join(erp,file),"utf8"));
const intelligence = verifyFactoryIntelligenceDelta(intelligenceReview,attendance,signIn.read);
verifyAttendanceDelta(sourceLock,reconciliation,attendance,intelligence.read);
intelligence.apply({ lock: sourceLock, reconciliation, evidence: [navigation.sources, permissionSources.files] });
signIn.apply(sourceLock,reconciliation);
const facts = checkConnectorContract({
  pin,
  sourceLock,
  navigation,
  permissionSources,
  reconciliation,
  baseline: read(erp, "config/route-manifest.json"),
  access: read(erp, "config/route-access-manifest.json"),
  ratchets: read(erp, "config/ratchets.json"),
  blobSha: (file) => git(erp, "rev-parse", "HEAD:" + file),
});
console.log(JSON.stringify(facts, null, 2));
