import type { TestOtwReview } from "./PropertiesTestCutoverPanel";
import { poimportText } from "@/i18n/catalog/poimport";

export type HistoricalOtwCandidate = {
  containerId: number;
  containerNumber: string | null;
  scope: string;
  cost: string | null;
  companyId?: number;
};
export type HistoricalOtwMapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
export type HistoricalOtwPreview = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    baselineDigest: string;
    supplierPlanDigest: string;
    rows: Array<{
      containerId: number;
      destinationCompanyId: number;
      containerNumber: string | null;
      originalPoIds: number[];
      originalPoNumber: string | null;
      sourcePoNumber: string | null;
      cost: { landed: string } | null;
      capitalization: { mode: string; purchaseVoucherId: number; gitVoucherId: number | null } | null;
      periodicEvidence?: {
        purchaseVoucherId: number;
        supplierCredit: string;
        freightCredit: string;
        parentVoucherId?: number;
        parentReceivableAccountId?: number;
        needsExplicitParentProof?: boolean;
        localCorrectionVoucherIds?: number[];
      } | null;
      parentProofProposal?: {
        voucherId: number;
        receivableAccountId: number;
        localCorrectionVoucherIds?: number[];
      } | null;
      stock: Array<{
        propertiesStockItemId: number | null;
        historicalNameDiffers?: boolean;
        erpStockItemId: number;
        originalCode?: string;
        originalMasterName?: string;
        code: string;
        name: string;
        uom: string;
      }>;
      heldReasons: string[];
    }>;
    groupBridgeProjection?: {
      pairs: Array<{
        companyId: number;
        landed: string;
        erpClearingDelta: string;
        propertiesClearingDelta: string;
        propertiesReceivableDelta: string;
        erpPayableDelta: string;
      }>;
      containerCount: number;
      landedTotal: string;
      signedTransferTotal: string;
      erpClearingDelta: string;
      propertiesClearingDelta: string;
    } | null;
    retainedPartnerSuppliers?: Array<{ sourceSupplierId: number; partnerCompanyId: number; signedBalance: string }>;
    readyContainerIds: number[];
    groupHeldReasons: string[];
    heldSupplierIds: number[];
    landedTotal: string;
    markup: string;
    postingAuthorized: false;
  };
};

export type HistoricalOtwPreviewProps = {
  companyId: number;
  erpCompanyId: number;
  asOf: string;
  baselineDigest: string;
  supplierPlanDigest: string;
  reason: string;
  mappings: HistoricalOtwMapping[];
  candidates: HistoricalOtwCandidate[];
  onTestReview?: (value: TestOtwReview | null) => void;
};

export const PARENT_PROOF_KEYS = [
  "voucherId",
  "receivableAccountId",
  "evidence",
  "localCorrectionVoucherIds",
  "previousContainerNumber",
] as const;
export type ParentProofKey = (typeof PARENT_PROOF_KEYS)[number];
export type ParentProof = Record<ParentProofKey, string>;
export const EMPTY_PARENT_PROOF: ParentProof = {
  voucherId: "",
  receivableAccountId: "",
  evidence: "",
  localCorrectionVoucherIds: "",
  previousContainerNumber: "",
};

export function parentProofPlaceholder(key: ParentProofKey) {
  return key === "voucherId"
    ? poimportText("poimport.parentVoucherId")
    : key === "receivableAccountId"
      ? poimportText("poimport.receivableAccountId")
      : key === "localCorrectionVoucherIds"
        ? poimportText("poimport.oneOrTwoCorrection")
        : key === "previousContainerNumber"
          ? poimportText("poimport.previousContainerNumberIf")
          : poimportText("poimport.reviewEvidence");
}

export function parentProofMaxLength(key: ParentProofKey) {
  return key === "evidence"
    ? 2000
    : key === "localCorrectionVoucherIds"
      ? 40
      : key === "previousContainerNumber"
        ? 11
        : 10;
}

/** Validates one container's optional reviewed parent journal evidence. */
function confirmationFor(
  candidate: HistoricalOtwCandidate,
  cost: string,
  proof: ParentProof | undefined,
  evidence: string
) {
  const hasProof = proof && Object.values(proof).some((v) => v.trim());
  if (
    hasProof &&
    (!Number.isSafeInteger(Number(proof.voucherId)) ||
      Number(proof.voucherId) <= 0 ||
      !Number.isSafeInteger(Number(proof.receivableAccountId)) ||
      Number(proof.receivableAccountId) <= 0 ||
      proof.evidence.trim().length < 8)
  )
    throw new Error(poimportText("poimport.completeTheReviewedParent"));
  const correctionIds = proof?.localCorrectionVoucherIds.trim()
    ? proof.localCorrectionVoucherIds.split(",").map((v) => Number(v.trim()))
    : [];
  if (
    correctionIds.length &&
    (correctionIds.length > 2 ||
      new Set(correctionIds).size !== correctionIds.length ||
      correctionIds.some((id) => !Number.isSafeInteger(id) || id <= 0))
  )
    throw new Error(poimportText("poimport.enterOneOrTwo"));
  const previousNumber = proof?.previousContainerNumber.trim().toUpperCase();
  if (previousNumber && (!/^[A-Z]{4}\d{7}$/.test(previousNumber) || correctionIds.length !== 1))
    throw new Error(poimportText("poimport.aReviewedPreviousContainer"));
  return {
    containerId: candidate.containerId,
    cost,
    evidence,
    ...(hasProof
      ? {
          parentProof: {
            voucherId: Number(proof.voucherId),
            receivableAccountId: Number(proof.receivableAccountId),
            evidence: proof.evidence.trim(),
            ...(correctionIds.length ? { localCorrectionVoucherIds: correctionIds } : {}),
            ...(previousNumber ? { previousContainerNumber: previousNumber } : {}),
          },
        }
      : {}),
  };
}

export type HistoricalOtwForm = {
  chosen: number[];
  fullGroup: boolean;
  retainedPartnerJson: string;
  preservePo: boolean;
  parentReview: string;
  evidence: Record<number, string>;
  parentProof: Record<number, ParentProof>;
  stockMappings: string;
};

/** Builds the verified preview request; throws a readable error for incomplete evidence. */
export function buildHistoricalOtwRequest(
  props: HistoricalOtwPreviewProps,
  rows: HistoricalOtwCandidate[],
  form: HistoricalOtwForm
) {
  const confirmations = rows.flatMap((c) =>
    form.chosen.includes(c.containerId) && c.cost !== null
      ? [confirmationFor(c, c.cost, form.parentProof[c.containerId], form.evidence[c.containerId] ?? "")]
      : []
  );
  const reviewed: unknown = JSON.parse(form.stockMappings);
  if (!Array.isArray(reviewed)) throw new Error(poimportText("poimport.reviewedStockMappingMust"));
  const retained: unknown = JSON.parse(form.retainedPartnerJson);
  if (!Array.isArray(retained)) throw new Error(poimportText("poimport.retainedPartnerSupplierDecisio2"));
  const request = {
    postingDate: props.asOf,
    baselineDigest: props.baselineDigest,
    reason: props.reason,
    mappings: props.mappings,
    containerIds: form.chosen,
    fullGroup: form.fullGroup,
    confirmations,
    stockMappings: reviewed,
    retainedPartnerSuppliers: retained,
    ...(form.preservePo ? { sourcePoNumberMode: "preserve-original-identities" } : {}),
    ...(form.parentReview.trim() ? { matchedParentEvidenceReview: form.parentReview.trim() } : {}),
  };
  return { request, costs: confirmations.map((c) => c.cost) };
}
