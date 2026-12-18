// Extracted from ./PropertiesQuickCutoverReview.tsx: the combined read-only preview request.
import { apiRequest } from "@/lib/queryClient";
import { API } from "./PropertiesIntercompanyPOImportTypes";
import { reviewedTestLandedTotal } from "./PropertiesTestCutoverPanel";
import {
  keyFor,
  positive,
  proofFields,
  sameIds,
  type Baseline,
  type Company,
  type CompactPreview,
  type Draft,
  type Result,
  type Supplier,
} from "./propertiesQuickCutoverModel";

export type PartnerProposal = { supplier: Supplier; partnerId: number };

export interface QuickCutoverPreviewInput {
  erpCompanyId: number;
  baseline: Baseline | null;
  data: Baseline["data"] | undefined;
  attested: boolean;
  draft: Draft;
  suppliers: Supplier[];
  unresolvedSupplierProposals: Supplier[];
  retained: PartnerProposal[];
  children: Company[];
  purchasing: Company[];
  name: (id: number) => string;
}

type PricedContainer = Baseline["data"]["containers"][number] & { cost: string };

function assertReviewText(evidence: string, reason: string) {
  if (evidence.length < 8 || reason.length < 10)
    throw new Error("Document the reviewed original purchase and journal evidence");
}

function pricedContainers(data: Baseline["data"], unresolvedSupplierProposals: Supplier[]): PricedContainer[] {
  const priced = data.containers.flatMap((c) =>
    c.cost === null || c.mixedOrMultiplePos ? [] : [{ ...c, cost: c.cost }]
  );
  if (data.containers.length < 1 || data.containers.length > 200 || priced.length !== data.containers.length)
    throw new Error("Complete group has missing, mixed or unsupported original PO costs; use detailed review");
  if (unresolvedSupplierProposals.length) throw new Error("Resolve supplier identity holds in detailed review");
  return priced;
}

function supplierMappings(suppliers: Supplier[]) {
  return suppliers.map((s) => ({
    sourceSupplierId: s.sourceSupplierId,
    action: s.proposedAction,
    targetSupplierId: null,
    evidence: [s.evidence, ...s.identityReviewReasons, ...s.financialHolds].join("; ").slice(0, 1000),
  }));
}

function retainedPartnerSupplierRows(retained: PartnerProposal[], name: (id: number) => string) {
  return retained.map((r) => ({
    sourceSupplierId: r.supplier.sourceSupplierId,
    partnerCompanyId: r.partnerId,
    evidence:
      "Operator reviewed and approved separate settled partner history: " +
      r.supplier.sourceName +
      " / " +
      name(r.partnerId),
  }));
}

function childDecisionRows(children: Company[], purchasing: Company[]) {
  return children.map((c) => ({
    companyId: c.id,
    action: purchasing.some((x) => x.id === c.id) ? "reparent" : "keep",
    evidence: purchasing.some((x) => x.id === c.id)
      ? "Operator approved central purchasing through Properties; original accounting retained."
      : "Operator approved keeping this company under the original parent.",
  }));
}

function legacyCreditRows(purchasing: Company[], data: Baseline["data"], baseline: Baseline) {
  return purchasing.flatMap((c) => {
    const old = data.creditSettings.find((s) => s.companyId === c.id)?.parentCreditAccountId ?? null;
    if (old === null) return [];
    const match = data.phase2Review.creditReview.find((x) => x.companyId === c.id);
    if (
      !match ||
      match.childCreditAccountId !== old ||
      match.heldReasons.length ||
      match.originalParentReceivableAccountId === null
    )
      throw new Error(`Unresolved former credit pair for ${c.name}; use detailed review`);
    return [
      {
        companyId: c.id,
        formerParentReceivableAccountId: match.originalParentReceivableAccountId,
        evidence:
          "Operator reviewed original child #" +
          old +
          " and parent #" +
          match.originalParentReceivableAccountId +
          " in baseline " +
          baseline.digest,
      },
    ];
  });
}

type ProofDraft = NonNullable<Draft["proofs"][string]>;

function proofCorrectionIds(raw: ProofDraft, c: PricedContainer): number[] {
  const localCorrectionVoucherIds = raw.correctionIds.trim()
    ? raw.correctionIds.split(",").map((v) => positive(v.trim(), "correction voucher ID"))
    : [];
  if (
    localCorrectionVoucherIds.length > 2 ||
    new Set(localCorrectionVoucherIds).size !== localCorrectionVoucherIds.length
  )
    throw new Error(`Use one or two distinct correction IDs for ${c.containerNumber}`);
  return localCorrectionVoucherIds;
}

function containerConfirmation(c: PricedContainer, draft: Draft, evidence: string) {
  const raw = draft.proofs[keyFor(c)];
  if (!raw || !proofFields.some((f) => raw[f].trim())) return { containerId: c.containerId, cost: c.cost, evidence };
  const localCorrectionVoucherIds = proofCorrectionIds(raw, c);
  const previousContainerNumber = raw.previousNumber.trim().toUpperCase();
  if (
    previousContainerNumber &&
    (!/^[A-Z]{4}\d{7}$/.test(previousContainerNumber) || localCorrectionVoucherIds.length !== 1)
  )
    throw new Error(`Previous container number requires one correction journal for ${c.containerNumber}`);
  if (raw.evidence.trim().length < 8) throw new Error(`Review evidence required for ${c.containerNumber}`);
  return {
    containerId: c.containerId,
    cost: c.cost,
    evidence,
    parentProof: {
      voucherId: positive(raw.voucherId, "parent voucher ID"),
      receivableAccountId: positive(raw.receivableId, "receivable account ID"),
      evidence: raw.evidence.trim(),
      ...(localCorrectionVoucherIds.length ? { localCorrectionVoucherIds } : {}),
      ...(previousContainerNumber ? { previousContainerNumber } : {}),
    },
  };
}

function assertPreviewScope(v: CompactPreview, baseline: Baseline, containerIds: number[]) {
  if (
    v.baselineDigest !== baseline.digest ||
    v.postingAuthorized !== false ||
    v.productionActivationAuthorized !== false ||
    !sameIds(v.containerIds, containerIds)
  )
    throw new Error("Review scope changed; capture again");
}

export async function runQuickCutoverPreview(input: QuickCutoverPreviewInput): Promise<Result> {
  const { baseline, data, attested, draft } = input;
  if (!baseline || !data || !attested) throw new Error("Capture and explicitly review a fresh baseline first");
  const evidence = draft.reviewEvidence.trim(),
    reason = draft.reason.trim();
  assertReviewText(evidence, reason);
  const priced = pricedContainers(data, input.unresolvedSupplierProposals);
  const mappings = supplierMappings(input.suppliers);
  const retainedPartnerSuppliers = retainedPartnerSupplierRows(input.retained, input.name);
  const childDecisions = childDecisionRows(input.children, input.purchasing);
  const legacyCredits = legacyCreditRows(input.purchasing, data, baseline);
  const confirmations = priced.map((c) => containerConfirmation(c, draft, evidence));
  const containerIds = data.containers.map((c) => c.containerId);
  const otwRequest = {
    baselineDigest: baseline.digest,
    postingDate: data.asOf,
    reason,
    mappings,
    containerIds,
    fullGroup: true,
    retainedPartnerSuppliers,
    confirmations,
    stockIdentityMode: "preserve-original-identities",
    sourcePoNumberMode: "preserve-original-identities",
    matchedParentEvidenceReview: evidence,
    stockMappings: [],
  };
  const parentRequest = { baselineDigest: baseline.digest, childDecisions, legacyCredits };
  const response = await apiRequest(
    "POST",
    API + "/historical-otw-preview",
    {
      erpCompanyId: input.erpCompanyId,
      asOf: data.asOf,
      reviewEvidence: evidence,
      otw: otwRequest,
      parent: parentRequest,
    },
    false,
    180000
  );
  const v = (await response.json()) as CompactPreview;
  assertPreviewScope(v, baseline, containerIds);
  return {
    preview: v,
    otw: {
      baselineDigest: baseline.digest,
      digest: v.otwDigest,
      request: otwRequest,
      fullGroup: true,
      containerIds,
      landedTotal: reviewedTestLandedTotal(confirmations.map((c) => c.cost)),
    },
    parent: {
      baselineDigest: baseline.digest,
      digest: v.parentDigest,
      provisioningDigest: v.provisioningDigest,
      request: parentRequest,
      containerIds: v.containerIds,
    },
  };
}
