/** Server evidence for the detailed Properties cutover review: one former parent (4) with two children. */
import { ERP, candidate } from "./cutoverPage";

const company = (id: number, name: string, companyType = "erp", parentCompanyId: number | null = ERP) => ({
  id,
  name,
  companyType,
  active: true,
  baseCurrency: "USD",
  parentCompanyId,
});
const master = (id: number, companyId: number, name: string, code: string) => ({
  id,
  companyId,
  name,
  code,
  active: true,
  deleted: false,
});
const ledger = (id: number, companyId: number, name: string, accountType: string, deletedAt: string | null = null) => ({
  id,
  companyId,
  name,
  accountType,
  active: true,
  deletedAt,
  openingBalance: null,
});
const supplierRow = (supplierId: number, name: string, matchCandidates: unknown[] = []) => ({
  supplierId,
  ownerCompanyId: ERP,
  name,
  code: `S${supplierId}`,
  total: supplierId === 31 ? "-500.00" : "0.00",
  matchCandidates,
});
const proposal = (sourceSupplierId: number, proposedAction: string, evidence: string, more = {}) => ({
  sourceSupplierId,
  proposedAction,
  evidence,
  identityReviewReasons: [],
  financialHolds: [],
  ...more,
});
const parentProof = (poId: number, fields: Record<string, unknown>) => ({
  poId,
  companyId: 5,
  poNumber: `PO-${poId}`,
  containerNumber: candidate(poId / 10, 5, null).containerNumber,
  otw: true,
  status: "matched",
  parentVoucherId: null,
  parentReceivableAccountId: null,
  localCorrectionReviewRequired: false,
  heldReasons: [],
  ...fields,
});
const preflight = (containerId: number, companyId: number, fields: Record<string, unknown> = {}) => ({
  containerId,
  containerNumber: candidate(containerId, companyId, null).containerNumber,
  companyId,
  historyOnly: false,
  alreadyLinked: false,
  mixedOrMultiplePos: false,
  ...fields,
});

export const fullBaseline = (asOf: string) => ({
  digest: "base-1",
  data: {
    propertiesCompanyId: 1,
    erpCompanyId: ERP,
    asOf,
    affectedCompanyIds: [ERP, 5],
    topology: [
      company(1, "Properties", "properties"),
      company(ERP, "Hadi", "erp", null),
      company(5, "Kolwezi"),
      company(6, "Partner Co", "supplier_partner"),
    ],
    documents: {
      settings: [
        { companyId: 5, parentCreditAccountId: 501 },
        { companyId: 6, parentCreditAccountId: null },
      ],
      ledgerMasters: [
        ledger(401, ERP, "Due from Kolwezi", "Current Asset"),
        ledger(402, ERP, "Rent", "Expense"),
        ledger(403, ERP, "Old receivable", "Asset", "2025-01-01"),
        ledger(501, 5, "Due to Hadi", "Liability"),
      ],
      supplierMasters: [
        master(31, ERP, "Acme", "S31"),
        master(32, ERP, "Internal", "S32"),
        master(33, ERP, "Beta", "S33"),
        master(91, 1, "Acme P", "P-ACM"),
      ],
      voucherRows: [{}, {}],
      entries: [{}],
      pos: [{}],
      physical: [
        { id: 1, grandTotal: "100.50" },
        { id: 2, grandTotal: "200.25" },
      ],
    },
    phase2Review: {
      supplierReview: [
        proposal(31, "create", "Ledger", { identityReviewReasons: ["Similar name"], financialHolds: ["Open balance"] }),
        proposal(32, "hold", "Internal"),
        proposal(33, "create", "Ledger"),
      ],
      parentReview: [
        parentProof(10, { parentVoucherId: 85, parentReceivableAccountId: 401, localCorrectionReviewRequired: true }),
        parentProof(20, { status: "held", heldReasons: ["No unique journal"] }),
      ],
      creditReview: [
        {
          companyId: 5,
          childCreditAccountId: 501,
          originalParentReceivableAccountId: 401,
          linkIds: [1],
          reciprocalSamePair: true,
          missingDurableLink: false,
          heldReasons: [],
        },
        {
          companyId: 6,
          childCreditAccountId: null,
          originalParentReceivableAccountId: null,
          linkIds: [],
          reciprocalSamePair: false,
          missingDurableLink: true,
          heldReasons: ["No link"],
        },
      ],
      evidenceDigests: {},
    },
    analysis: {
      supplierRows: [
        supplierRow(31, "Acme", [{ supplierId: 91, reason: "same tax id", conflictingTaxIds: true }]),
        supplierRow(32, "Internal"),
        supplierRow(33, "Beta"),
        { ...supplierRow(99, "Elsewhere"), ownerCompanyId: 5 },
      ],
      containers: [
        { containerId: 1, containerNumber: "ABCU0000001", scope: "otw-review" },
        { containerId: 3, containerNumber: "ABCU0000003", scope: "history-only" },
      ],
      internalSupplierIds: [32],
      historicalOtwGroupPreflight: {
        rows: [
          preflight(1, ERP),
          preflight(2, 5, { mixedOrMultiplePos: true }),
          preflight(3, 5, { historyOnly: true }),
          preflight(4, 5, { alreadyLinked: true }),
        ],
        companies: [
          {
            companyId: 5,
            containers: 3,
            purchaseOrders: 3,
            historyOnlyOrLinked: 2,
            foreignSupplierPos: 1,
            parentPaidFreightPos: 0,
            legacyPeriodicPos: 1,
            missingOrConflictingGitPos: 0,
            foreignSupplierWithoutRecordedParentPos: 1,
          },
        ],
        postingAuthorized: false,
      },
      parentLinks: [{ status: "recorded" }, { status: "missing" }],
      duplicateIdentityCandidates: [],
      issues: [],
      futureVoucherIds: [],
      missingSupplierIds: [],
      closedCompanyIds: [],
      reviewRequired: ["Check the November rate"],
    },
  },
});

export const MAPPED = {
  digest: "map-1",
  data: {
    baselineDigest: "base-1",
    unresolvedSourceSupplierIds: [],
    heldSourceSupplierIds: [32],
    projection: { before: "-500.00", after: "-500.00", difference: "0.00", targetRows: [] },
    postingAuthorized: false,
  },
};

export const FROZEN = {
  digest: "frozen-1",
  data: { baselineDigest: "base-1", financialPostingAuthorized: false, productionActivationAuthorized: false },
};

const leg = (debit: string, credit: string, clearing: boolean) => ({ debit, credit, clearing });
export const TRANSFER = {
  digest: "transfer-1",
  data: {
    baselineDigest: "base-1",
    propertiesCompanyId: 1,
    erpCompanyId: ERP,
    postingDate: "2026-12-01",
    rows: [
      {
        sourceSupplierId: 31,
        sourceName: "Acme",
        targetSupplierId: 91,
        balance: "-500.00",
        targetBefore: "0.00",
        heldReasons: [],
        legs: {
          source: [leg("500.00", "0.00", false), leg("0.00", "500.00", true)],
          target: [leg("0.00", "500.00", false), leg("500.00", "0.00", true)],
        },
      },
      {
        sourceSupplierId: 33,
        sourceName: "Beta",
        targetSupplierId: null,
        balance: "0.00",
        targetBefore: "0.00",
        heldReasons: ["Balance held"],
        legs: { source: [], target: [] },
      },
    ],
    readySupplierIds: [31],
    unresolvedSourceSupplierIds: [],
    signedTransferTotal: "-500.00",
    bridgeProjection: {
      grossPayables: "500.00",
      grossAdvances: "0.00",
      zeroCount: 1,
      sourceClearingDelta: "-500.00",
      propertiesClearingDelta: "500.00",
      groupMatchedClearing: "500.00",
      groupClearingDifference: "0.00",
    },
    postingAuthorized: false,
  },
};

const stock = (propertiesStockItemId: number | null, historicalNameDiffers: boolean) => ({
  propertiesStockItemId,
  historicalNameDiffers,
  erpStockItemId: 7,
  code: "J1",
  name: "Jeans",
  uom: "bale",
});
export const RESALE = {
  digest: "resale-1",
  data: {
    propertiesCompanyId: 1,
    erpCompanyId: ERP,
    baselineDigest: "base-1",
    supplierPlanDigest: "transfer-1",
    rows: [
      {
        containerId: 1,
        destinationCompanyId: ERP,
        containerNumber: "ABCU0000001",
        originalPoIds: [10],
        originalPoNumber: "PO-10",
        sourcePoNumber: "PO-10-P",
        cost: { landed: "100.50" },
        capitalization: { mode: "git", purchaseVoucherId: 60, gitVoucherId: 61 },
        stock: [stock(null, true), stock(8, false)],
        heldReasons: [],
      },
      {
        containerId: 2,
        destinationCompanyId: 5,
        containerNumber: null,
        originalPoIds: [20],
        originalPoNumber: null,
        sourcePoNumber: null,
        cost: null,
        capitalization: null,
        periodicEvidence: {
          purchaseVoucherId: 70,
          supplierCredit: "200.25",
          freightCredit: "0.00",
          parentVoucherId: 85,
          parentReceivableAccountId: 401,
          needsExplicitParentProof: true,
          localCorrectionVoucherIds: [91],
        },
        parentProofProposal: { voucherId: 86, receivableAccountId: 401, localCorrectionVoucherIds: [92] },
        stock: [],
        heldReasons: ["Cost evidence differs"],
      },
    ],
    groupBridgeProjection: {
      pairs: [
        {
          companyId: ERP,
          landed: "100.50",
          erpClearingDelta: "-100.50",
          propertiesClearingDelta: "100.50",
          propertiesReceivableDelta: "100.50",
          erpPayableDelta: "-100.50",
        },
      ],
      containerCount: 1,
      landedTotal: "100.50",
      signedTransferTotal: "-500.00",
      erpClearingDelta: "399.50",
      propertiesClearingDelta: "-399.50",
    },
    retainedPartnerSuppliers: [{ sourceSupplierId: 32, partnerCompanyId: 6, signedBalance: "0.00" }],
    readyContainerIds: [1],
    groupHeldReasons: ["One supplier held"],
    heldSupplierIds: [33],
    landedTotal: "100.50",
    markup: "0",
    postingAuthorized: false,
  },
};

export const PARENT_PLAN = {
  digest: "parent-1",
  data: {
    baselineDigest: "base-1",
    productionActivationAuthorized: false,
    financialPostingAuthorized: false,
    heldReasons: ["Open voucher"],
    outstandingOtwContainerIds: [1, 2],
    topology: { globalParentBefore: "4", globalParentAfter: "1", enrolledCompanyIds: [ERP, 5] },
    pairRows: [
      {
        companyId: 5,
        companyName: "Kolwezi",
        oldCreditAccountId: 501,
        oldParentReceivableAccountId: null,
        oldCreditBalance: "-300.00",
        oldParentReceivableBalance: null,
        relationshipId: null,
        newCreditPair: { childCode: "C-5", parentCode: "P-5", openingBalance: "0.00" },
      },
    ],
    historicalPos: [{ status: "matched" }],
    tradingSetup: {
      digest: "setup-1",
      data: {
        counts: { ledgers: 2, suppliers: 1, relationships: 1 },
        heldReasons: ["Existing pair"],
        ledgers: [{ companyId: 5, code: "T-5", name: "Trading", accountType: "Liability", openingBalance: "0.00" }],
        pairs: [{ companyId: 5, partner: { code: "PROP", name: "Properties" } }],
      },
    },
  },
};
