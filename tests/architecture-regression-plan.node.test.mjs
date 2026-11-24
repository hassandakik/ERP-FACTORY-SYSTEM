import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import {
  validatePlan,
  selectedSuites,
  assertDisposableDatabase,
} from "../scripts/lib/architecture-regression-plan.mjs";
const root = new URL("..", import.meta.url);
const plan = JSON.parse(fs.readFileSync(new URL("../config/architecture-regression.json", import.meta.url), "utf8"));
const cwd = process.cwd();

test("every required domain, suite and frozen artifact is present", () => {
  validatePlan(plan, cwd);
  assert.equal(plan.domains.length, 12);
  assert.ok(selectedSuites(plan, "backend").length >= 50);
  assert.ok(selectedSuites(plan, "frontend").length >= 10);
  assert.equal(plan.protectedArtifacts.length, 3);
  assert.ok(root);
});
test("selection rejects empty and unknown lanes and domains", () => {
  assert.throws(() => selectedSuites(plan, "bad"));
  assert.throws(() => selectedSuites(plan, "backend", "missing"));
  assert.throws(() => selectedSuites(plan, "frontend", "intercompany"));
});
test("manifest fails closed on missing or duplicate suites", () => {
  const copy = structuredClone(plan);
  copy.domains[0].backend.push(copy.domains[0].backend[0]);
  assert.throws(() => validatePlan(copy, cwd), /Duplicate/);
  copy.domains[0].backend.pop();
  copy.domains[0].backend.push("tests/nonexistent-architecture-fixture.test.ts");
  assert.throws(() => validatePlan(copy, cwd), /Missing/);
});
test("database gate refuses production, remote, unconfirmed or regenerated snapshots", () => {
  const safe = {
    NODE_ENV: "test",
    ARCHITECTURE_REGRESSION_DISPOSABLE_DB: "1",
    DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/heliumdb",
  };
  assert.doesNotThrow(() => assertDisposableDatabase(safe));
  for (const overrides of [
    { NODE_ENV: "production" },
    { ARCHITECTURE_REGRESSION_DISPOSABLE_DB: "" },
    { DATABASE_URL: "postgresql://u:p@remote.example/heliumdb" },
    { DATABASE_URL: "postgresql://u:p@localhost/production" },
    { UPDATE_REPORT_CHARACTERIZATION: "1" },
  ])
    assert.throws(() => assertDisposableDatabase({ ...safe, ...overrides }));
});
