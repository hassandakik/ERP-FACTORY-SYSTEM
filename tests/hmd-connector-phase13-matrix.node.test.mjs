import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertDisposableAdminUrl,
  buildQualificationPlan,
  databaseUrl,
  summarizeResults,
} from "../scripts/hmd-connector-phase13-matrix.mjs";

describe("HMD connector Phase 13 matrix contract", () => {
  it("accepts only an explicitly confirmed loopback PostgreSQL admin database", () => {
    const accepted = assertDisposableAdminUrl(
      "postgresql://postgres:synthetic@127.0.0.1:5432/postgres",
      "CREATE_AND_DROP_DISPOSABLE_DATABASE"
    );
    assert.equal(accepted.hostname, "127.0.0.1");
    assert.equal(accepted.pathname, "/postgres");

    assert.throws(
      () =>
        assertDisposableAdminUrl(
          "postgresql://postgres:synthetic@database.internal:5432/postgres",
          "CREATE_AND_DROP_DISPOSABLE_DATABASE"
        ),
      /loopback/
    );
    assert.throws(
      () =>
        assertDisposableAdminUrl(
          "postgresql://postgres:synthetic@127.0.0.1:5432/customer_data",
          "CREATE_AND_DROP_DISPOSABLE_DATABASE"
        ),
      /admin database must be postgres/
    );
    assert.throws(
      () => assertDisposableAdminUrl("postgresql://postgres:synthetic@127.0.0.1:5432/postgres", "yes"),
      /confirmation/
    );
  });

  it("builds a serial PG18 plan with explicit evidence claims and a reasoned PG16 skip", () => {
    const plan = buildQualificationPlan(18);
    assert.equal(plan.filter((entry) => entry.applicable).length, 20);
    assert.deepEqual(
      plan.filter((entry) => entry.applicable).map((entry) => entry.file),
      [
        "tests/hmd-connector-purchase-import.database.test.ts",
        "tests/hmd-connector-linked-purchase.database.test.ts",
        "tests/hmd-connector-tracking.database.test.ts",
        "tests/hmd-connector-inventory-reads.database.test.ts",
        "tests/hmd-connector-stock-transfer.database.test.ts",
        "tests/hmd-connector-stock-adjust.database.test.ts",
        "tests/hmd-connector-adjustment-reverse.database.test.ts",
        "tests/hmd-connector-container-offload.database.test.ts",
        "tests/hmd-connector-linked-receipt-reversal.database.test.ts",
        "tests/hmd-connector-periodic-reversal.database.test.ts",
        "tests/hmd-connector-accounting-reads.database.test.ts",
        "tests/hmd-connector-accounting-mutations.database.test.ts",
        "tests/hmd-connector-attendance.database.test.ts",
        "tests/hmd-connector-pos-draft.database.test.ts",
        "tests/hmd-connector-retail-stock-count.database.test.ts",
        "tests/hmd-connector-retail-sale.database.test.ts",
        "tests/hmd-connector-financial-report.database.test.ts",
        "tests/hmd-connector-automation-store.database.test.ts",
        "tests/hmd-connector-isolated-host.database.test.ts",
        "tests/hmd-connector-modules.database.test.ts",
      ]
    );
    for (const entry of plan.filter((candidate) => candidate.applicable)) {
      assert.ok(entry.claims.length > 0, `${entry.id} needs bounded evidence claims`);
      assert.equal(entry.skipReason, null);
    }
    const pg16 = plan.find((entry) => entry.id === "report-builder-postgresql-16");
    assert.equal(pg16.applicable, false);
    assert.match(pg16.skipReason, /transaction_timeout/);
    assert.match(pg16.skipReason, /not the reviewed deployment target/);
  });

  it("preserves failed and skipped outcomes instead of presenting whole-repository green", () => {
    assert.deepEqual(summarizeResults([{ status: "passed" }, { status: "failed" }, { status: "skipped" }]), {
      passed: 1,
      failed: 1,
      skipped: 1,
      qualified: false,
    });
  });

  it("derives the disposable database URL without changing credentials or host", () => {
    assert.equal(
      databaseUrl(new URL("postgresql://postgres:synthetic@localhost:55432/postgres"), "hmd_phase13_123"),
      "postgresql://postgres:synthetic@localhost:55432/hmd_phase13_123"
    );
  });
});
