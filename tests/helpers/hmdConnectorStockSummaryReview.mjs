/** The review of the stock report's read-only routes, undone before every older review is replayed. */
import { readFileSync } from "node:fs";
import { verifyStockSummaryDelta } from "../../scripts/lib/hmd-connector-stock-summary.mjs";
import { administrationReview } from "./hmdConnectorAdministrationReview.mjs";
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
      blobSha: "14aeb2a516d2a49c8060141cf69205586f7d5aa2",
    },
    {
      path: "client/src/routes/erpStockReportAndAdminRoutes.tsx",
      previousBlobSha: "864d245feb4ff27d51912fb199d0e864aa091940",
      blobSha: "944bcc804bf1ebf527fdf1a27a123c7dee21344e",
    },
    {
      path: "shared/factoryAccessPagesFinanceOther.ts",
      previousBlobSha: "5b8d0a2883da658a30dee9094d1dab3a18d90662",
      blobSha: "8f87ea98df5d43511d5719dbbc7e8b69029f745e",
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

export const readErp = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const stockSummaryDelta = verifyStockSummaryDelta(
  stockSummaryReview,
  [administrationReview, splitVouchers],
  readErp
);
