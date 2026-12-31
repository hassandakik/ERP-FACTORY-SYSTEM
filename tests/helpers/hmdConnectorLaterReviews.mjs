/** Connector reviews newer than the ones in hmd-connector-contract.node.test.mjs, undone newest first. */
import { readFileSync } from "node:fs";
import {
  verifyConnectorAdministrationDelta,
  verifySplitVoucherDelta,
} from "../../scripts/lib/hmd-connector-contract.mjs";

const base = "e0c712077443f5f70c45c0f2657d236311d5b734";
const accessPath = "config/route-access-manifest.json";
const baselinePath = "config/route-manifest.json";

/** The stock transfer confirmation: the newest review the contract test holds itself. */
export const beforeLaterReviews = {
  base,
  sources: [
    { path: baselinePath, blobSha: "cb1d10a1394b29151700b5a6fc4f00499bf6efed" },
    { path: accessPath, blobSha: "25c401e7b8b93fda4ee7d1f924c96145f84cfd12" },
  ],
};
/** Interactive split voucher plans. */
export const splitVoucherReview = {
  base,
  enabled: false,
  additions: [
    "GET /api/split-voucher-plans#1",
    "POST /api/split-voucher-plans#1",
    "POST /api/split-voucher-plans/cancel#1",
  ],
  guardChanges: [],
  sources: [
    { path: baselinePath, blobSha: "dd1bf6496543a92bce970bc66ef8171f1dce6cb5" },
    { path: accessPath, blobSha: "05af3da50e518d30565118738fad356d01cfc5a7" },
  ],
};
/** The connector's own switch and named people. */
export const administrationReview = {
  base,
  enabled: false,
  ids: [
    "GET /api/admin/ai-connector#1",
    "POST /api/admin/ai-connector/switch#1",
    "POST /api/admin/ai-connector/access#1",
  ],
  sources: [{ path: accessPath, blobSha: "36891f8dcdc1ff9ca6ff45c08122008d9704495b" }],
};

export const readErp = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const administrationDelta = verifyConnectorAdministrationDelta(
  administrationReview,
  splitVoucherReview,
  readErp
);
export const splitVoucherDelta = verifySplitVoucherDelta(
  splitVoucherReview,
  [beforeLaterReviews],
  administrationDelta.read
);
/** The manifests as they were when the contract test's newest review was made. */
export const readBeforeLaterReviews = splitVoucherDelta.read;
