import assert from "node:assert/strict";
import { test } from "node:test";
import { assessEngineeringReleaseEvidence, REQUIRED_CHECKS } from "../scripts/verify-engineering-phase6.mjs";

const SHA = "a".repeat(40);
function evidence(overrides = {}) {
  return {
    sha: SHA,
    branch: "audit/phase-1-engineering-baseline-20261123",
    draftPr: true,
    mergedIntoMain: false,
    productionAccessed: false,
    productionDeployed: false,
    accountingAndStockContractsVerified: true,
    database: {
      disposableIntegrationVerified: true,
      highSeverityQueryCandidatesUnresolved: 0,
      queryPlansReviewed: true,
    },
    checks: REQUIRED_CHECKS.map((name) => ({
      name,
      sha: SHA,
      status: "completed",
      conclusion: "success",
    })),
    ...overrides,
  };
}
test("requires all mandatory checks at the exact same SHA", () => {
  assert.equal(assessEngineeringReleaseEvidence(evidence(), SHA).ok, true);
  assert.equal(assessEngineeringReleaseEvidence(evidence({ sha: "b".repeat(40) }), SHA).ok, false);
  const checks = evidence().checks.map((c) => ({ ...c, sha: "b".repeat(40) }));
  assert.equal(assessEngineeringReleaseEvidence(evidence({ checks }), SHA).ok, false);
});
test("missing, queued and failed checks block release", () => {
  const missing = evidence({ checks: evidence().checks.filter((c) => c.name !== "Security") });
  assert.match(assessEngineeringReleaseEvidence(missing, SHA).reasons.join(" "), /Security/);
  const queued = evidence({
    checks: evidence().checks.map((c) => (c.name === "Security" ? { ...c, status: "queued", conclusion: null } : c)),
  });
  assert.equal(assessEngineeringReleaseEvidence(queued, SHA).ok, false);
  const failed = evidence({
    checks: evidence().checks.map((c) => (c.name === "Security" ? { ...c, conclusion: "failure" } : c)),
  });
  assert.equal(assessEngineeringReleaseEvidence(failed, SHA).ok, false);
});
test("production activity, merge or lack of independent database evidence block certification", () => {
  for (const item of [
    evidence({ productionAccessed: true }),
    evidence({ productionDeployed: true }),
    evidence({ mergedIntoMain: true }),
    evidence({ draftPr: false }),
    evidence({ accountingAndStockContractsVerified: false }),
    evidence({
      database: {
        disposableIntegrationVerified: false,
        highSeverityQueryCandidatesUnresolved: 0,
        queryPlansReviewed: true,
      },
    }),
    evidence({
      database: {
        disposableIntegrationVerified: true,
        highSeverityQueryCandidatesUnresolved: 1,
        queryPlansReviewed: true,
      },
    }),
    evidence({
      database: {
        disposableIntegrationVerified: true,
        highSeverityQueryCandidatesUnresolved: 0,
        queryPlansReviewed: false,
      },
    }),
  ]) {
    assert.equal(assessEngineeringReleaseEvidence(item, SHA).ok, false);
  }
});
