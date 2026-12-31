/** The connector's own switch and named people: its reviewed record, undone before older connector evidence is read. */
import { readFileSync } from "node:fs";
import { verifyConnectorAdministrationDelta } from "../../scripts/lib/hmd-connector-contract.mjs";

export const administrationReview = {
  base: "e0c712077443f5f70c45c0f2657d236311d5b734",
  enabled: false,
  ids: [
    "GET /api/admin/ai-connector#1",
    "POST /api/admin/ai-connector/switch#1",
    "POST /api/admin/ai-connector/access#1",
  ],
  sources: [{ path: "config/route-access-manifest.json", blobSha: "d54d0b403634b144b104ff687aa118fb4786a622" }],
};
/** The record reviewed just before this one: the stock transfer confirmation. */
export const beforeAdministrationReview = {
  sources: [{ path: "config/route-access-manifest.json", blobSha: "25c401e7b8b93fda4ee7d1f924c96145f84cfd12" }],
};
export const readErp = (file) => readFileSync(new URL("../../" + file, import.meta.url), "utf8");
export const administrationDelta = verifyConnectorAdministrationDelta(
  administrationReview,
  beforeAdministrationReview,
  readErp
);
