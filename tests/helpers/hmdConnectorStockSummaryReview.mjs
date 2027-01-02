/** The review of the stock report's read-only routes, undone before the older reviews are replayed. */
import { verifyStockSummaryDelta } from "../../scripts/lib/hmd-connector-stock-summary.mjs";
import { administrationReview } from "./hmdConnectorAdministrationReview.mjs";
import { pendingBalesDelta } from "./hmdConnectorPendingBalesReview.mjs";
import { splitVouchers } from "./hmdConnectorReviews.mjs";

export const stockSummaryReview = {
  base: "e0c712077443f5f70c45c0f2657d236311d5b734",
  enabled: false,
  additions: [
    "GET /api/reports/stock-summary-profitability/options#1",
    "GET /api/reports/stock-summary-profitability/detail#1",
    "GET /api/reports/stock-summary-profitability#1",
  ],
  guardChanges: [],
  sourceChanges: [
    {
      path: "client/src/components/FactoryPartiesAndAdminRoutes.tsx",
      previousBlobSha: "fd24dd85ad23b1a4f5241f843e4e9f851befc05b",
      blobSha: "ef96df7a0273f6d7b0a82bc5cbc312bed6dde8b1",
    },
    {
      path: "client/src/routes/erpStockReportAndAdminRoutes.tsx",
      previousBlobSha: "864d245feb4ff27d51912fb199d0e864aa091940",
      blobSha: "a3a9fa413a6c8da95b5b7cb4b60a63e278639df1",
    },
  ],
  sources: [
    {
      path: "config/route-manifest.json",
      blobSha: "49483943ca4b863c91f0393bebea66dc01321565",
    },
    {
      path: "config/route-access-manifest.json",
      blobSha: "79f509fa5df4bd3caf01f98cba966afa385d686d",
    },
  ],
};

/** The manifests as they were before the pending bale routes. */
export const readErp = pendingBalesDelta.read;
export const stockSummaryDelta = verifyStockSummaryDelta(
  stockSummaryReview,
  [administrationReview, splitVouchers],
  readErp
);
