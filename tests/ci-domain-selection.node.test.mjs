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
    "tests/offline-phase7-postgres-fence.sh",
    "server/edge/edgeRuntimePolicy.mjs",
    "config/route-manifest.json",
    "scripts/edge/audit-phase9-write-coverage.mjs",
  ],
  "stock-transfer": [
    "client/src/pages/settings/StockTransferOrderApprovalSettings.tsx",
    "server/routes/stockTransferExportWhatsAppRoutes.ts",
    "server/routes/fiscal-transfers/create.ts",
    "server/routes.ts",
    "server/security/originGuard.ts",
    "config/route-manifest.json",
    "config/route-access-manifest.json",
    "config/schema-manifest.json",
    "tests/helpers/schemaManifest.ts",
  ],
  intercompany: ["server/routes/voucherRoutes.ts", "tests/intercompany-phase5-integration.test.ts"],
};

for (const [domain, files] of Object.entries(dependencies)) {
  for (const file of files) {
    test(`${domain} runs for its checked dependency ${file}`, () => {
      assert.equal(evaluate(filters, [file])[domain], true);
    });
  }
}

test("ordinary documentation selects no domain; unknown changes select all", () => {
  assert.deepEqual(evaluate(filters, ["README.md"]), { offline: false, "stock-transfer": false, intercompany: false });
  assert.deepEqual(evaluate(filters, null), { offline: true, "stock-transfer": true, intercompany: true });
});
