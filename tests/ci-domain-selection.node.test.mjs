import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parse } from "yaml";
import { evaluate, parseFilters } from "../scripts/ci-path-filter.mjs";

const workflow = parse(readFileSync(new URL("../.github/workflows/domain-contracts.yml", import.meta.url), "utf8"));
const definitions = workflow.jobs.paths.steps.find((step) => step.env?.PATH_FILTERS).env.PATH_FILTERS;
const filters = parseFilters(definitions);

const dependencies = {
  offline: [
    "tests/offline-postgres-fence.sh",
    "server/edge/edgeRuntimePolicy.mjs",
    "config/route-manifest.json",
    "scripts/edge/audit-write-coverage.mjs",
  ],
  "stock-transfer": [
    "client/src/pages/settings/StockTransferOrderApprovalSettings.tsx",
    "server/routes/stock-transfer-export-whatsapp/stockTransferExportWhatsAppRoutes.ts",
    "server/routes/fiscal-transfers/create.ts",
    "server/routes.ts",
    "server/security/originGuard.ts",
    "config/route-manifest.json",
    "config/route-access-manifest.json",
    "config/schema-manifest.json",
    "tests/helpers/schemaManifest.ts",
  ],
  intercompany: ["server/routes/voucherRoutes.ts", "tests/intercompany-phase5-integration.test.ts"],
  engineering: [
    "scripts/engineering-baseline.mjs",
    "scripts/audit-route-overlap.mjs",
    "client/src/lib/queryKeys.ts",
    "artifacts/engineering/phase-5-query-risk-report.json",
    "tests/engineering.node.test.mjs",
    "tests/central-posting-engine.test.ts",
  ],
  "posting-postgres": [
    "tests/central-posting-idempotency.test.ts",
    "tests/factory-dispatch-trip-posting-db.test.ts",
    "server/services/accounting/voucherCorrectionHelpers.ts",
    "server/routes/pos/submit.ts",
    "shared/schema/accounting.ts",
    "migrations/0069_runtime_app_role.sql",
  ],
  "factory-attendance": [
    "server/services/factory-attendance/attendanceBatches.ts",
    "server/services/payroll/approvedMachinePayroll.ts",
    "shared/factoryMachineAttendanceContract.ts",
    "tests/factory-machine-attendance-calculation.test.ts",
    "tests/db/factory-attendance-devices.node.test.mjs",
  ],
  "desktop-responsive": [
    "scripts/lib/desktop-responsive-audit.mjs",
    "scripts/lib/duo-desktop-fixtures.mjs",
    "scripts/lib/iphone-duo-route-inventory.mjs",
    "scripts/lib/factory-mobile-fixture.mjs",
    "scripts/lib/factory-mobile-routes.mjs",
    "scripts/prepare-browser-smoke-fixture.mjs",
    "tests/ci-desktop-responsive-audit.node.test.mjs",
    "scripts/verify-iphone-duo-browser.mjs",
  ],
};

for (const [domain, files] of Object.entries(dependencies)) {
  for (const file of files) {
    test(`${domain} runs for its checked dependency ${file}`, () => {
      assert.equal(evaluate(filters, [file])[domain], true);
    });
  }
}

test("ordinary documentation selects no domain; unknown changes select all", () => {
  assert.deepEqual(evaluate(filters, ["README.md"]), {
    offline: false,
    "stock-transfer": false,
    intercompany: false,
    engineering: false,
    "posting-postgres": false,
    "factory-attendance": false,
    "desktop-responsive": false,
  });
  assert.deepEqual(evaluate(filters, null), {
    offline: true,
    "stock-transfer": true,
    intercompany: true,
    engineering: true,
    "posting-postgres": true,
    "factory-attendance": true,
    "desktop-responsive": true,
  });
});
