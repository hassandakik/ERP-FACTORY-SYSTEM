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
