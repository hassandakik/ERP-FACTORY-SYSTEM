/** The review of the connector's own ERP routes, undone before the older reviews are replayed. */
import { readFileSync } from "node:fs";
import { verifyConnectorAdministrationDelta } from "../../scripts/lib/hmd-connector-contract.mjs";
import { splitVouchers } from "./hmdConnectorReviews.mjs";

/** The connector's own switch and named people. */
export const administrationReview = {
  base: splitVouchers.base,
  enabled: false,
  ids: [
    "GET /api/admin/ai-connector#1",
    "POST /api/admin/ai-connector/switch#1",
    "POST /api/admin/ai-connector/access#1",
  ],
  sources: [{ path: "config/route-access-manifest.json", blobSha: "36891f8dcdc1ff9ca6ff45c08122008d9704495b" }],
};

export const readErp = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const administrationDelta = verifyConnectorAdministrationDelta(administrationReview, splitVouchers, readErp);
/** The manifests as they were before the connector's own routes. */
export const readBeforeAdministration = administrationDelta.read;
