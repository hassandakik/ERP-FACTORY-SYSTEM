// Extracted from ./PropertiesQuickCutoverReview.tsx: types, draft persistence and pure helpers.
import { downloadJson } from "@/lib/downloadBlob";
import type { TestOtwReview, TestParentReview } from "./PropertiesTestCutoverPanel";
import { poimportText } from "@/i18n/catalog/poimport";

export type QuickCutoverProps = { companyId: number; erpCompanyId: number };
export type Company = {
  id: number;
  name: string;
  companyType: string;
  active: boolean;
  baseCurrency: string | null;
  parentCompanyId: number | null;
};
export type Supplier = {
  sourceSupplierId: number;
  sourceName: string;
  sourceCode: string;
  active: boolean;
  deleted: boolean;
  signedClosing: string | null;
  relatedPoCount: number;
  partnerCompanyIds: number[];
  partnerJournalCompanyIds: number[];
  proposedAction: "create" | "hold";
  evidence: string;
  identityReviewReasons: string[];
  financialHolds: string[];
};
export type ParentEvidence = {
  poId: number;
  companyId: number;
  containerId: number;
  containerNumber: string | null;
  otw: boolean;
  status: string;
  parentVoucherId: number | null;
  parentReceivableAccountId: number | null;
  heldReasons: string[];
  localCorrectionReviewRequired: boolean;
};
export type Credit = {
  companyId: number;
  childCreditAccountId: number | null;
  originalParentReceivableAccountId: number | null;
  heldReasons: string[];
};
export type Candidate = {
  containerId: number;
  companyId: number;
  containerNumber: string;
  cost: string | null;
  mixedOrMultiplePos: boolean;
  poIds: number[];
};
export type Baseline = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    asOf: string;
    globalParentValue: string | null;
    topology: Company[];
    phase2Review: { supplierReview: Supplier[]; parentReview: ParentEvidence[]; creditReview: Credit[] };
    containers: Candidate[];
    internalSupplierIds: number[];
    creditSettings: { companyId: number; parentCreditAccountId: number | null }[];
    creditBalances: { companyId: number; childBalance: string | null; parentBalance: string | null }[];
    summary: {
      isFormerParent: boolean;
      containers: number;
      landedTotal: string | null;
      suppliers: number;
      historicalPos: number;
      issueCount: number;
      closedCompanyIds: number[];
    };
    postingAuthorized: false;
  };
};
export type Proof = {
  voucherId: string;
  receivableId: string;
  correctionIds: string;
  previousNumber: string;
  evidence: string;
};
export type Draft = {
  version: 1;
  propertiesCompanyId: number;
  erpCompanyId: number;
  reason: string;
  reviewEvidence: string;
  proofs: Record<string, Proof>;
  retained: Record<string, boolean>;
};
export type CompactPreview = {
  baselineDigest: string;
  frozenDigest: string;
  supplierPlanDigest: string;
  otwDigest: string;
  parentDigest: string;
  provisioningDigest: string;
  containerIds: number[];
  heldContainers: { containerId: number; containerNumber: string | null; reasons: string[] }[];
  groupHolds: string[];
  parentHolds: string[];
  heldSupplierIds: number[];
  supplierCount: number;
  signedSupplierTotal: string;
  plannedSetup: { ledgers: number; suppliers: number; relationships: number };
  retainedPartnerSuppliers: { sourceSupplierId: number; partnerCompanyId: number }[];
  pairRows: {
    companyId: number;
    companyName: string;
    oldCreditAccountId: number | null;
    oldParentReceivableAccountId: number | null;
    oldCreditBalance: string | null;
    oldParentReceivableBalance: string | null;
  }[];
  postingAuthorized: false;
  productionActivationAuthorized: false;
};
export type Result = { preview: CompactPreview; otw: TestOtwReview; parent: TestParentReview };
export const defaultReason =
  "Centralize supplier history and unreceived OTW purchasing through Properties at recorded cost, preserving original accounting.";
export const emptyProof: Proof = {
  voucherId: "",
  receivableId: "",
  correctionIds: "",
  previousNumber: "",
  evidence: "",
};
export const proofFields = ["voucherId", "receivableId", "correctionIds", "previousNumber", "evidence"] as const;
export const proofLabels = {
  get voucherId() {
    return poimportText("poimport.parentVoucherId");
  },
  get receivableId() {
    return poimportText("poimport.parentReceivableAccountId");
  },
  get correctionIds() {
    return poimportText("poimport.existingCorrectionVoucherId");
  },
  get previousNumber() {
    return poimportText("poimport.previousContainerNumberIf");
  },
  get evidence() {
    return poimportText("poimport.reviewedJournalRenumberingEvid");
  },
};
export const keyFor = (c: Candidate) => [c.companyId, c.containerId, c.poIds.join(","), c.containerNumber].join(":");
export const sameIds = (a: number[], b: number[]) =>
  a.length === b.length &&
  a
    .slice()
    .sort((x, y) => x - y)
    .join(",") ===
    b
      .slice()
      .sort((x, y) => x - y)
      .join(",");
export const storageKey = (p: QuickCutoverProps) =>
  "properties-quick-cutover-draft-v1:" + p.companyId + ":" + p.erpCompanyId;
export const fresh = (p: QuickCutoverProps): Draft => ({
  version: 1,
  propertiesCompanyId: p.companyId,
  erpCompanyId: p.erpCompanyId,
  reason: defaultReason,
  reviewEvidence: "",
  proofs: {},
  retained: {},
});

/** Restore draft inputs only. Never store baselines, financial exports, preview
 * digests, backup assertions, passwords, posting confirmation or approval. */
export function parseQuickCutoverDraft(raw: unknown, p: QuickCutoverProps): Draft {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw new Error(poimportText("poimport.invalidSavedReviewDraft"));
  const d = raw as Partial<Draft>;
  if (d.version !== 1 || d.propertiesCompanyId !== p.companyId || d.erpCompanyId !== p.erpCompanyId)
    throw new Error(poimportText("poimport.savedDraftBelongsTo"));
  if (!hasReviewFields(d)) throw new Error(poimportText("poimport.savedDraftFieldsAre"));
  const proofs: Record<string, Proof> = {};
  for (const [key, value] of Object.entries(d.proofs)) {
    if (
      !/^\d+:\d+:\d+(?:,\d+)*:[^\r\n]{1,100}$/.test(key) ||
      !value ||
      typeof value !== "object" ||
      proofFields.some(
        (field) => typeof value[field] !== "string" || value[field].length > (field === "evidence" ? 2000 : 40)
      )
    )
      throw new Error(poimportText("poimport.invalidSavedException"));
    proofs[key] = Object.fromEntries(proofFields.map((field) => [field, value[field]])) as Proof;
  }
  const retained: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(d.retained)) {
    if (!/^\d+$/.test(key) || typeof value !== "boolean")
      throw new Error(poimportText("poimport.invalidSavedPartnerDecision"));
    retained[key] = value;
  }
  return { ...fresh(p), reason: d.reason, reviewEvidence: d.reviewEvidence, proofs, retained };
}
function hasReviewFields(
  d: Partial<Draft>
): d is Partial<Draft> & Pick<Draft, "reason" | "reviewEvidence" | "proofs" | "retained"> {
  return !(
    !validReviewText(d.reason) ||
    !validReviewText(d.reviewEvidence) ||
    !d.proofs ||
    typeof d.proofs !== "object" ||
    Array.isArray(d.proofs) ||
    !d.retained ||
    typeof d.retained !== "object" ||
    Array.isArray(d.retained) ||
    Object.keys(d.proofs).length > 200 ||
    Object.keys(d.retained).length > 100
  );
}

export function loadDraft(p: QuickCutoverProps): Draft {
  try {
    const raw = sessionStorage.getItem(storageKey(p));
    return raw ? parseQuickCutoverDraft(JSON.parse(raw), p) : fresh(p);
  } catch {
    return fresh(p);
  }
}
export function saveJson(filename: string, value: unknown) {
  downloadJson(value, filename);
}
export function positive(value: string, label: string) {
  const n = Number(value);
  if (!/^\d+$/.test(value.trim()) || !Number.isSafeInteger(n) || n <= 0 || n > 2147483647)
    throw new Error(poimportText("poimport.enterAValid", { label: String(label) }));
  return n;
}
function validReviewText(value: unknown) {
  return typeof value === "string" && value.length <= 1000;
}
