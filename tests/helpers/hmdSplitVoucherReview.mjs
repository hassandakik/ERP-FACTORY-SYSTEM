/** The reviewed split voucher routes (audit/split-voucher-exclusions.json in the connector): never connector tools. */
import { readFileSync } from "node:fs";
import { verifySplitVoucherDelta } from "../../scripts/lib/hmd-connector-contract.mjs";

const base = "e0c712077443f5f70c45c0f2657d236311d5b734";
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
    { path: "config/route-manifest.json", blobSha: "dd1bf6496543a92bce970bc66ef8171f1dce6cb5" },
    { path: "config/route-access-manifest.json", blobSha: "05af3da50e518d30565118738fad356d01cfc5a7" },
  ],
};
/** The transfer confirmation review, which came just before. */
export const beforeSplitVouchers = {
  base,
  sources: [
    { path: "config/route-manifest.json", blobSha: "cb1d10a1394b29151700b5a6fc4f00499bf6efed" },
    { path: "config/route-access-manifest.json", blobSha: "25c401e7b8b93fda4ee7d1f924c96145f84cfd12" },
  ],
};
export const readRepositoryFile = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const splitVoucherDelta = verifySplitVoucherDelta(splitVoucherReview, [beforeSplitVouchers], readRepositoryFile);
