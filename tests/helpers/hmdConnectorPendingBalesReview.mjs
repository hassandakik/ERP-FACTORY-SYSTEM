/** The review of the pending bale and saved proforma routes, undone before every older review is replayed. */
import { readFileSync } from "node:fs";
import { verifyPendingBalesDelta } from "../../scripts/lib/hmd-connector-pending-bales.mjs";

export const pendingBalesReview = {
  base: "e0c712077443f5f70c45c0f2657d236311d5b734",
  enabled: false,
  additions: [
    "GET /api/factory/stock-entry/pending#1",
    "POST /api/factory/stock-entry/pending#1",
    "POST /api/reports/item-market-analysis/proformas/sync#1",
  ],
  guardChanges: [],
  sources: [
    {
      path: "config/route-manifest.json",
      blobSha: "74378df4db31a3703ee4e4af5ee3cf8f49d48551",
    },
    {
      path: "config/route-access-manifest.json",
      blobSha: "0a6a4e45e80e32690699ced8ff0573acd35d4dc0",
    },
  ],
};

/** What the stock report's review recorded for the two manifests. */
const beforePendingBales = {
  base: pendingBalesReview.base,
  sources: [
    { path: "config/route-manifest.json", blobSha: "49483943ca4b863c91f0393bebea66dc01321565" },
    { path: "config/route-access-manifest.json", blobSha: "79f509fa5df4bd3caf01f98cba966afa385d686d" },
  ],
};
export const readErp = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const verifyPendingBales = (review, read = readErp) =>
  verifyPendingBalesDelta(review, [beforePendingBales], read);
export const pendingBalesDelta = verifyPendingBales(pendingBalesReview);
