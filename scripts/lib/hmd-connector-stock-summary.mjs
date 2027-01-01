import assert from "node:assert/strict";
import { applySourceChanges, verifyReviewedRouteDelta } from "./hmd-connector-contract.mjs";

const ROUTES = ["/options", "/detail", ""].map((path) => `GET /api/reports/stock-summary-profitability${path}#1`);
const PAGE_SOURCES = [
  "client/src/components/FactoryPartiesAndAdminRoutes.tsx",
  "client/src/routes/erpStockReportAndAdminRoutes.tsx",
  "shared/factoryAccessPagesFinanceOther.ts",
];

/** The Stock Summary & Profitability report is a page for people: read-only routes, never a connector tool. */
export function verifyStockSummaryDelta(review, earlier, read) {
  assert.deepEqual(review.additions, ROUTES);
  assert.deepEqual(review.sourceChanges.map((change) => change.path).toSorted(), PAGE_SOURCES);
  const delta = verifyReviewedRouteDelta(review, earlier, read, {
    additions: ROUTES.length,
    guardChanges: 0,
    pattern: /^GET \/api\/reports\/stock-summary-profitability(\/options|\/detail)?#1$/,
  });
  return {
    read: delta.read,
    apply(lock, reconciliation, pageSources) {
      delta.apply(lock, reconciliation);
      applySourceChanges(review.sourceChanges, pageSources);
    },
  };
}
