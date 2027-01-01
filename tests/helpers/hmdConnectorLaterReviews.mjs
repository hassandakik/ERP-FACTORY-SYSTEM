/** The review of the connector's own ERP routes, undone before the older reviews are replayed. */
import { verifyConnectorAdministrationDelta } from "../../scripts/lib/hmd-connector-contract.mjs";
import { administrationReview } from "./hmdConnectorAdministrationReview.mjs";
import { stockSummaryDelta } from "./hmdConnectorStockSummaryReview.mjs";
import { splitVouchers } from "./hmdConnectorReviews.mjs";

/** The manifests as they were before the stock report's routes. */
export const readBeforeStockSummary = stockSummaryDelta.read;
export const administrationDelta = verifyConnectorAdministrationDelta(
  administrationReview,
  splitVouchers,
  readBeforeStockSummary
);
/** The manifests as they were before the connector's own routes. */
export const readBeforeAdministration = administrationDelta.read;
