import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { poimportText } from "@/i18n/catalog/poimport";

export type TestOtwReview = {
  baselineDigest: string;
  digest: string;
  request: Record<string, unknown>;
  fullGroup: boolean;
  containerIds: number[];
  landedTotal: string;
};
export type TestParentReview = {
  baselineDigest: string;
  digest: string;
  provisioningDigest: string;
  request: Record<string, unknown>;
  containerIds: number[];
};

export type CommittedResult = {
  id: number;
  createdAt: string;
  payload: {
    committed: boolean;
    database: string;
    baselineDigest: string;
    convertedContainers: number;
    otwSummary: {
      landedTotal: string;
      originalLineCount: number;
      supplierIds: number[];
      protectedHistory: { unchanged: boolean; containers: number; purchaseOrders: number; lines: number };
    };
    independentConsolidation: { passed: boolean; checkedPairCount: number };
  };
};
export type TestStatus = { enabled: boolean; database?: string; result: CommittedResult | null; message?: string };

export type TestCutoverBlocker = { message: string; target: string; label: string };

export const testCutoverPhrase = "TRANSFER OTW ON TEST DATABASE";

const sameIds = (a: number[], b: number[]) =>
  a.length === b.length && [...a].sort((x, y) => x - y).join(",") === [...b].sort((x, y) => x - y).join(",");

type ReviewScope = {
  mappingVerified: boolean;
  phase2Frozen: boolean;
  baselineDigest?: string;
  otw: TestOtwReview | null;
  parent: TestParentReview | null;
};

/** True when both previews exist but do not share the same baseline and full OTW scope. */
function previewScopeMismatch(otw: TestOtwReview, parent: TestParentReview, baselineDigest?: string): boolean {
  return (
    !baselineDigest ||
    otw.baselineDigest !== baselineDigest ||
    parent.baselineDigest !== baselineDigest ||
    !sameIds(otw.containerIds, parent.containerIds)
  );
}

export function isTestCutoverReady({
  mappingVerified,
  phase2Frozen,
  baselineDigest,
  otw,
  parent,
}: ReviewScope): boolean {
  return !!(
    mappingVerified &&
    phase2Frozen &&
    otw &&
    parent &&
    otw.fullGroup &&
    otw.containerIds.length > 0 &&
    !previewScopeMismatch(otw, parent, baselineDigest)
  );
}

export function testCutoverBlockers({
  mappingVerified,
  phase2Frozen,
  baselineDigest,
  otw,
  parent,
}: ReviewScope): TestCutoverBlocker[] {
  const blockers: TestCutoverBlocker[] = [];
  if (!mappingVerified)
    blockers.push({
      message: poimportText("poimport.verifySupplierMappingAnd"),
      target: "properties-cutover-phase2",
      label: poimportText("poimport.goToPhase2"),
    });
  if (!phase2Frozen)
    blockers.push({
      message: poimportText("poimport.freezeTheReviewedSupplier"),
      target: "properties-cutover-phase2",
      label: poimportText("poimport.goToPhase2"),
    });
  if (!otw)
    blockers.push({
      message: poimportText("poimport.previewSupplierJournalsPhase"),
      target: "properties-cutover-phase3",
      label: poimportText("poimport.goToPhase3"),
    });
  else if (!otw.fullGroup || !otw.containerIds.length)
    blockers.push({
      message: poimportText("poimport.selectTheCompleteOtw"),
      target: "properties-cutover-phase4",
      label: poimportText("poimport.goToPhase4"),
    });
  if (!parent)
    blockers.push({
      message: poimportText("poimport.completeTheParentAnd"),
      target: "properties-cutover-phase5",
      label: poimportText("poimport.goToPhase5"),
    });
  if (otw && parent && previewScopeMismatch(otw, parent, baselineDigest))
    blockers.push({
      message: poimportText("poimport.theTwoPreviewsDo"),
      target: "properties-cutover-phase4",
      label: poimportText("poimport.reviewPhase4"),
    });
  return blockers;
}

export function canCommitTestCutover(input: {
  status: TestStatus | undefined;
  statusFetching: boolean;
  ready: boolean;
  reviewed: boolean;
  needsStatusCheck: boolean;
  confirmation: string;
  backupReference: string;
  provisioningEvidence: string;
}): boolean {
  return !!(
    input.status?.enabled &&
    !input.status.result &&
    input.ready &&
    input.reviewed &&
    !input.needsStatusCheck &&
    !input.statusFetching &&
    input.confirmation === testCutoverPhrase &&
    input.backupReference.trim().length >= 8 &&
    input.provisioningEvidence.trim().length >= 8
  );
}

export async function commitTestCutover(body: Record<string, unknown>) {
  // The transaction is deliberately long-running. Never automatically
  // resubmit if the client disconnects; the durable status decides.
  const response = await apiRequest("POST", API + "/test-cutover-commit", body, false, 900000);
  const result = (await response.json()) as CommittedResult & {
    committed: boolean;
    productionActivationAuthorized: boolean;
  };
  if (
    result.committed !== true ||
    result.productionActivationAuthorized !== false ||
    result.payload?.committed !== true
  )
    throw new Error(poimportText("poimport.commitNotConfirmedCheck2"));
  return result;
}

export function buildTestCutoverCommitBody(input: {
  erpCompanyId: number;
  asOf: string;
  otw: TestOtwReview;
  parent: TestParentReview;
  provisioningEvidence: string;
  confirmation: string;
  backupReference: string;
}): Record<string, unknown> {
  const { otw, parent } = input;
  return {
    erpCompanyId: input.erpCompanyId,
    asOf: input.asOf,
    parent: parent.request,
    otw: otw.request,
    expectedOriginalParentDigest: parent.digest,
    expectedOriginalOtwDigest: otw.digest,
    expectedProvisioningDigest: parent.provisioningDigest,
    provisioningEvidence: input.provisioningEvidence.trim(),
    expectedContainerCount: otw.containerIds.length,
    expectedLandedTotal: otw.landedTotal,
    confirmation: input.confirmation,
    backupReference: input.backupReference.trim(),
  };
}
