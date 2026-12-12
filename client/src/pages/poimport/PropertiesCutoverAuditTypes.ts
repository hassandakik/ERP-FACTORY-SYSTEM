import { downloadJson } from "@/lib/downloadBlob";

export const saveJson = (name: string, value: unknown) => downloadJson(value, name);

export type CutoverSupplier = {
  id: number;
  companyId: number;
  name: string;
  code: string;
  active: boolean;
  deleted: boolean;
};
export type CutoverPhase2Review = {
  supplierReview: Array<{
    sourceSupplierId: number;
    proposedAction: "create" | "hold";
    evidence: string;
    identityReviewReasons: string[];
    financialHolds: string[];
  }>;
  parentReview: Array<{
    poId: number;
    companyId: number;
    poNumber: string;
    containerNumber: string | null;
    otw: boolean;
    status: string;
    parentVoucherId: number | null;
    parentReceivableAccountId: number | null;
    localCorrectionReviewRequired: boolean;
    heldReasons: string[];
  }>;
  creditReview: Array<{
    companyId: number;
    childCreditAccountId: number | null;
    originalParentReceivableAccountId: number | null;
    linkIds: number[];
    reciprocalSamePair: boolean;
    missingDurableLink: boolean;
    heldReasons: string[];
  }>;
  evidenceDigests: Record<string, string>;
};
export type CutoverMapping = {
  sourceSupplierId: number;
  action: "merge" | "create" | "hold";
  targetSupplierId: number | null;
  evidence: string;
};
export type CutoverBaseline = {
  digest: string;
  data: {
    propertiesCompanyId: number;
    erpCompanyId: number;
    asOf: string;
    affectedCompanyIds: number[];
    topology: Array<{
      id: number;
      name: string;
      companyType: string;
      active: boolean;
      baseCurrency: string | null;
      parentCompanyId: number | null;
    }>;
    documents: {
      settings: Array<{ companyId: number; parentCreditAccountId: number | null }>;
      ledgerMasters: Array<{
        id: number;
        companyId: number;
        name: string;
        accountType: string;
        active: boolean;
        deletedAt: unknown;
        openingBalance: string | null;
      }>;
      supplierMasters: CutoverSupplier[];
      voucherRows: unknown[];
      entries: unknown[];
      pos: unknown[];
      physical: Array<{ id: number; grandTotal: string | null }>;
    };
    phase2Review: CutoverPhase2Review;
    analysis: {
      supplierRows: Array<{
        supplierId: number;
        ownerCompanyId: number;
        name: string;
        code: string;
        total: string;
        matchCandidates: Array<{ supplierId: number; reason: string; conflictingTaxIds: boolean }>;
      }>;
      containers: Array<{ containerId: number; containerNumber: string | null; scope: string }>;
      internalSupplierIds: number[];
      historicalOtwGroupPreflight: {
        rows: Array<{
          containerId: number;
          containerNumber: string;
          companyId: number;
          historyOnly: boolean;
          alreadyLinked: boolean;
          mixedOrMultiplePos: boolean;
        }>;
        companies: Array<{
          companyId: number;
          containers: number;
          purchaseOrders: number;
          historyOnlyOrLinked: number;
          foreignSupplierPos: number;
          parentPaidFreightPos: number;
          legacyPeriodicPos: number;
          missingOrConflictingGitPos: number;
          foreignSupplierWithoutRecordedParentPos: number;
        }>;
        postingAuthorized: false;
      };
      parentLinks: Array<{ status: string }>;
      duplicateIdentityCandidates: unknown[];
      issues: Array<{ code: string; detail: string; supplierId?: number; companyId?: number }>;
      futureVoucherIds: number[];
      missingSupplierIds: number[];
      closedCompanyIds: number[];
      reviewRequired: string[];
    };
  };
};
export type CutoverPreview = {
  digest: string;
  data: {
    baselineDigest: string;
    unresolvedSourceSupplierIds: number[];
    heldSourceSupplierIds: number[];
    projection: {
      before: string;
      after: string;
      difference: string;
      targetRows: Array<{
        targetSupplierId: number | null;
        createdFromSupplierId: number | null;
        before: string;
        incoming: string;
        projectedAfter: string;
      }>;
    };
    postingAuthorized: false;
  };
};

export function signed(value: string) {
  return value.startsWith("-") ? `${value.slice(1)} Cr` : value === "0.00" ? value : `${value} Dr`;
}
