import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkConnectorContract, verifyAccountTwoFactorDelta, verifyAttendanceDelta, verifyChatAttachmentDelta, verifyCompanyReach, verifyConnectorAdministrationDelta, verifyFactoryIntelligenceDelta, verifyLabelArtworkCompany, verifyPartialReturnReplayPreviewDelta, verifyPartialReturnReplayApplyDelta, verifyJnahSelfRoleReadDelta, verifyPosTempPdfRemoval, verifySignInDelta, verifyPrintSettingsAuthorizationDelta, verifyRouteGuardTightening, verifyShopTillRefusals, verifyTransferConfirmationDelta, verifySplitVoucherDelta } from "./lib/hmd-connector-contract.mjs";
import { verifyPendingBalesDelta } from "./lib/hmd-connector-pending-bales.mjs";
import { verifyStockSummaryDelta } from "./lib/hmd-connector-stock-summary.mjs";
import { verifyAiAssistantDates } from "./lib/hmd-connector-ai-dates.mjs";

const [erp, connector] = process.argv.slice(2);
assert.ok(erp && connector && process.argv.length === 4, "Usage: node scripts/hmd-connector-contract-check.mjs ERP_DIR CONNECTOR_DIR");
const git = (dir, ...args) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
const read = (dir, name) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
const pin = read(erp, ".github/hmd-connector-compatibility.json");
assert.equal(git(connector, "rev-parse", "HEAD"), pin.connectorCommit, "Wrong connector checkout");
assert.equal(git(erp, "status", "--porcelain", "--untracked-files=no"), "", "ERP tracked files changed during checkout");
assert.equal(git(connector, "status", "--porcelain", "--untracked-files=no"), "", "Connector tracked files changed during checkout");
const sourceLock = read(connector,"audit/source-lock.json");
const reconciliation = read(connector,"audit/reconciliation.json");
const navigation = read(connector,"audit/navigation.json");
const permissionSources = read(connector,"audit/permission-sources.json");
const attendance = read(connector,"audit/attendance-exclusions.json");
const intelligenceReview = read(connector,"audit/factory-intelligence-exclusions.json");
// Each reviewed delta is undone newest first, so older evidence is checked against its own bytes.
const signInReview = read(connector,"audit/sign-in-exclusions.json");
const twoFactorReview = read(connector,"audit/account-two-factor-exclusions.json");
const printSettingsReview = read(connector,"audit/print-settings-authorization-exclusion.json");
const tighteningReview = read(connector,"audit/route-guard-tightening.json");
const beforeTightening = [printSettingsReview,twoFactorReview,signInReview,intelligenceReview,attendance];
const shopTillReview = read(connector,"audit/shop-till-refusals.json");
const companyReachReview = read(connector,"audit/company-reach.json");
const chatAttachmentReview = read(connector,"audit/chat-attachment-exclusion.json");
const posTempPdfReview = read(connector,"audit/pos-temp-pdf-removal.json");
const labelArtworkReview = read(connector,"audit/label-artwork-company.json");
const replayPreviewReview=read(connector,"audit/partial-return-replay-preview-exclusion.json");
const replayApplyReview=read(connector,"audit/partial-return-replay-apply-exclusion.json");
const jnahSelfRoleReview=read(connector,"audit/jnah-self-role-read-exclusion.json");
const transferConfirmationReview=read(connector,"audit/transfer-confirmation-review.json");
const splitVoucherReview=read(connector,"audit/split-voucher-exclusions.json");
const administrationReview=read(connector,"audit/connector-administration-exclusion.json");
const stockSummaryReview=read(connector,"audit/stock-summary-exclusion.json");
const pendingBales=verifyPendingBalesDelta(read(connector,"audit/pending-bales-exclusion.json"),[stockSummaryReview],file=>readFileSync(path.join(erp,file),"utf8"));
const stockSummary=verifyStockSummaryDelta(stockSummaryReview,[administrationReview,splitVoucherReview],pendingBales.read);
const administration=verifyConnectorAdministrationDelta(administrationReview,splitVoucherReview,stockSummary.read);
const splitVoucher=verifySplitVoucherDelta(splitVoucherReview,[transferConfirmationReview],administration.read);
const transferConfirmation=verifyTransferConfirmationDelta(transferConfirmationReview,[jnahSelfRoleReview,posTempPdfReview],splitVoucher.read);
const jnahSelfRoleRead=verifyJnahSelfRoleReadDelta(jnahSelfRoleReview,replayApplyReview,transferConfirmation.read);
const replayApply=verifyPartialReturnReplayApplyDelta(replayApplyReview,replayPreviewReview,jnahSelfRoleRead.read);
const replayPreview=verifyPartialReturnReplayPreviewDelta(replayPreviewReview,labelArtworkReview,replayApply.read);
const labelArtwork = verifyLabelArtworkCompany(labelArtworkReview,[posTempPdfReview],replayPreview.read);
const posTempPdf = verifyPosTempPdfRemoval(posTempPdfReview,[chatAttachmentReview,printSettingsReview],labelArtwork.read);
const chatAttachment = verifyChatAttachmentDelta(chatAttachmentReview,companyReachReview,posTempPdf.read);
const companyReach = verifyCompanyReach(companyReachReview,[shopTillReview,tighteningReview,...beforeTightening],chatAttachment.read);
const shopTill = verifyShopTillRefusals(shopTillReview,[tighteningReview,...beforeTightening],companyReach.read);
const tightening = verifyRouteGuardTightening(tighteningReview,beforeTightening,shopTill.read);
const printSettings = verifyPrintSettingsAuthorizationDelta(printSettingsReview,[twoFactorReview,signInReview,intelligenceReview,attendance],tightening.read);
const accountTwoFactor = verifyAccountTwoFactorDelta(twoFactorReview,[signInReview,intelligenceReview,attendance],printSettings.read);
const signIn = verifySignInDelta(signInReview,[intelligenceReview,attendance],accountTwoFactor.read);
const intelligence = verifyFactoryIntelligenceDelta(intelligenceReview,attendance,signIn.read);
verifyAttendanceDelta(sourceLock,reconciliation,attendance,intelligence.read);
intelligence.apply({ lock: sourceLock, reconciliation, evidence: [navigation.sources, permissionSources.files] });
signIn.apply(sourceLock,reconciliation);
accountTwoFactor.apply(sourceLock,reconciliation);
printSettings.apply(sourceLock,reconciliation);
tightening.apply(sourceLock,reconciliation);
shopTill.apply(sourceLock,reconciliation);
companyReach.apply(sourceLock,reconciliation);
chatAttachment.apply(sourceLock,reconciliation);
posTempPdf.apply(sourceLock,reconciliation);
labelArtwork.apply(sourceLock,reconciliation);
replayPreview.apply(sourceLock,reconciliation);
replayApply.apply(sourceLock,reconciliation);
jnahSelfRoleRead.apply(sourceLock,reconciliation);
transferConfirmation.apply(sourceLock,reconciliation,[navigation.sources,permissionSources.files]);
splitVoucher.apply(sourceLock,reconciliation);
administration.apply(sourceLock,reconciliation);
stockSummary.apply(sourceLock,reconciliation,[navigation.sources,permissionSources.files]);
pendingBales.apply(sourceLock,reconciliation);
verifyAiAssistantDates(read(connector,"audit/ai-assistant-business-day.json")).apply(sourceLock.sources,permissionSources.files);
const facts = checkConnectorContract({
  pin,
  sourceLock,
  navigation,
  permissionSources,
  reconciliation,
  baseline: read(erp, "config/route-manifest.json"),
  access: read(erp, "config/route-access-manifest.json"),
  ratchets: read(erp, "config/ratchets.json"),
  blobSha: (file) => git(erp, "rev-parse", "HEAD:" + file),
});
console.log(JSON.stringify(facts, null, 2));

// Inspect pinned data only. Do not execute code from the connector checkout.
const business = read(connector, "audit/business-routes.json");
const review = read(connector, "audit/action-review.json");
const expected = review.rows.filter((row) => row.status !== "excluded");
assert.equal(expected.length, 163);
assert.deepEqual(
  business.rows.map(({ id, permission }) => [id, permission]),
  expected.map(({ id, permission }) => [id, permission])
);
const liveRoutes = read(erp, "config/route-access-manifest.json").routes;
const signatures = new Set();
const checked = new Map();
const signature = (id) => id.replace(/#\d+$/, "");
for (const row of business.rows) {
  assert.equal(row.enabled, false, row.id);
  assert.equal(row.candidates.length === 0, row.kind === "unbound", row.id);
  for (const candidate of row.candidates) {
    const matches = liveRoutes.filter((route) => route.id === candidate.routeId);
    assert.equal(matches.length, 1, candidate.routeId);
    const [route] = matches;
    assert.equal(route.auth, "session", route.id);
    assert.equal(route.companyScope, candidate.companyScope, route.id);
    assert.deepEqual(route.permission === "none" ? [] : route.permission, candidate.features, route.id);
    checked.set(route.id, route);
    signatures.add(signature(route.id));
  }
}
for (const route of liveRoutes) {
  if (signatures.has(signature(route.id))) assert(checked.has(route.id), route.id);
}
const digest = (rows) => createHash("sha256").update(JSON.stringify(rows)).digest("hex");
// Two bindings: the live rows are the reviewed ones, and undoing the review gives the connector's own evidence.
const { businessAccess } = transferConfirmationReview;
const reviewedRows = new Map(JSON.parse(transferConfirmation.read("config/route-access-manifest.json")).routes.map((row) => [row.id, row]));
const changedRows = [...checked.values()].filter((row) => row.guards !== reviewedRows.get(row.id)?.guards);
assert.deepEqual(changedRows.map((row) => row.id).toSorted(), businessAccess.ids.toSorted());
assert.equal(businessAccess.previous, business.accessDigest);
assert.equal(digest([...checked.keys()].map((id) => reviewedRows.get(id))), business.accessDigest, "Connector business action guards changed");
assert.equal(digest([...checked.values()]), businessAccess.current, "Connector business action guards changed");
