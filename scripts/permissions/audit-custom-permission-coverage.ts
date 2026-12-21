/**
 * Inventory the actual registration declarations, not just candidate mappings.
 * Run: node --import tsx scripts/permissions/audit-custom-permission-coverage.ts
 * Pass --details for machine-readable route-by-route gaps. Never grants access.
 */
import manifest from "../../config/route-access-manifest.json";
import pageCatalog from "../../shared/permissions-v2-page-catalog.json";
import { candidateAccessControlAction } from "../../shared/accessControlV2RouteReview";
import { VERIFIED_CUSTOM_ACTIONS } from "../../shared/customBusinessActions";
import { verifiedCustomReadRules } from "../../shared/customDataReadPolicy";

const readSignatures = new Set(verifiedCustomReadRules.map((rule) => rule.signature));
const writeSignatures = new Set(VERIFIED_CUSTOM_ACTIONS.map((rule) => rule.signature));
const records = manifest.routes.map((route) => {
  const signature = route.id.replace(/#\d+$/, "");
  const companyBound = !["none", "context-optional"].includes(route.companyScope);
  const read = signature.startsWith("GET ");
  const write = /^(POST|PUT|PATCH|DELETE) /.test(signature);
  const verified = read ? readSignatures.has(signature) : writeSignatures.has(signature);
  return { id: route.id, companyBound, read, write, verified, candidate: candidateAccessControlAction(signature) };
});
const companyReads = records.filter((record) => record.companyBound && record.read);
const companyWrites = records.filter((record) => record.companyBound && record.write);
const result = {
  catalogPages: pageCatalog.pages.length,
  allDeclarations: records.length,
  companyReads: companyReads.length,
  reviewedCompanyReads: companyReads.filter((record) => record.verified).length,
  companyWrites: companyWrites.length,
  reviewedCompanyWrites: companyWrites.filter((record) => record.verified).length,
  outsideCompanyStageReads: records.filter((record) => !record.companyBound && record.read).length,
  ...(process.argv.includes("--details") ? { records } : {}),
};
console.log(JSON.stringify(result, null, 2));
