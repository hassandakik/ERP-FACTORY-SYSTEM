import { describe, expect, it } from "vitest";
import {
  CHILD,
  ERP,
  PROPERTIES,
  otwRequest,
  parentProof,
  prepareOtw,
  voucher,
  type HistoricalOtwData,
  type OtwChange,
} from "./helpers/historicalOtwBaseline";

type Request = Parameters<typeof prepareOtw>[1];
/** Hold reasons of the directly owned (30) or subsidiary (31) container after one change. */
const held = (containerId: 30 | 31, change: OtwChange, request: Request = {}, prior: number[] = []) =>
  prepareOtw(change, request, prior).rows.find((row) => row.containerId === containerId)?.heldReasons;
const docs =
  (change: (d: HistoricalOtwData["documents"]) => void): OtwChange =>
  (data) =>
    change(data.documents);
const confirmation = (change: object = {}) => ({
  containerId: 30,
  cost: "100.00",
  evidence: "Original invoice",
  ...change,
});

describe("containers in transit moving to Properties", () => {
  it("prepares a directly owned and a subsidiary container at original cost", () => {
    const plan = prepareOtw();
    expect(plan).toMatchObject({
      readyContainerIds: [30, 31],
      landedTotal: "200.00",
      markup: "0.00",
      supplierIdsToTransfer: [7],
      groupHeldReasons: [],
      postingAuthorized: false,
    });
    expect(plan.rows.map((r) => [r.capitalization?.mode, r.periodicEvidence?.mode])).toEqual([
      ["direct-git", undefined],
      [undefined, "legacy-subsidiary-periodic"],
    ]);
  });
  it("prepares the full group with all original numbers and article codes", () => {
    const plan = prepareOtw(
      docs((d) => {
        d.pos[1].poNumber = "PO-40";
        d.parentMarkers[0].sourceId = `${CHILD}:PO-40:parent-intercompany`;
        d.parentMarkers[0].idempotencyKey = `infra:po-import:${CHILD}:PO-40:parent-intercompany`;
        d.stockCatalog[1].code = "0012";
      }),
      {
        fullGroup: true,
        stockIdentityMode: "preserve-original-identities",
        sourcePoNumberMode: "preserve-original-identities",
      }
    );
    expect(plan).toMatchObject({
      version: "historical-otw-v10",
      fullGroup: true,
      heldSupplierIds: [],
      readyContainerIds: [30, 31],
    });
    expect(new Set(plan.rows.map((r) => r.sourcePoNumber)).size).toBe(2);
    expect(plan.rows.flatMap((r) => r.stock.map((s) => [s.code, s.scopedIdentity?.code]))).toEqual([
      ["IC-HIST-11-5", "0012"],
      ["IC-HIST-12-6", "0012"],
    ]);
  });
  it("holds the group when a container or supplier of it is missing", () => {
    const only = { containerIds: [30], confirmations: [confirmation()], fullGroup: true };
    expect(prepareOtw(undefined, only)).toMatchObject({
      groupBridgeProjection: null,
      groupHeldReasons: [expect.stringContaining("every outstanding eligible container")],
    });
    expect(prepareOtw(undefined, { fullGroup: true, mappings: [] })).toMatchObject({
      heldSupplierIds: [7],
      groupHeldReasons: [expect.stringContaining("held or unreviewed supplier")],
    });
  });

  it.each<[string, OtwChange, string]>([
    ["an offloaded container", docs((d) => (d.physical[0].offloadDate = "2026-01-20")), "not-owned-unreceived-otw"],
    ["another status", docs((d) => (d.physical[0].status = "Closed")), "not-owned-unreceived-otw"],
    ["a deleted container", docs((d) => (d.physical[0].deleted = true)), "not-owned-unreceived-otw"],
    ["an unknown container", docs((d) => d.physical.splice(0, 1)), "not-owned-unreceived-otw"],
    ["an inactive company", (data) => (data.topology[1].active = false), "not-owned-unreceived-otw"],
    ["a company in another currency", (data) => (data.topology[1].baseCurrency = "EUR"), "not-owned-unreceived-otw"],
    ["a receipt", docs((d) => d.receipts.push({ containerId: 30 })), "historical-receipt-or-sale-evidence"],
    ["a sale", docs((d) => d.sales.push({ containerId: 30 })), "historical-receipt-or-sale-evidence"],
    [
      "a stock-in voucher",
      docs((d) => d.voucherRows.push(voucher(59, ERP, "Journal", "STOCK-IN-30-2"))),
      "historical-receipt-or-sale-evidence",
    ],
    ["a linked trade", docs((d) => d.trades.push({ physicalContainerId: 30 })), "already-linked-or-converted"],
    [
      "attached documents",
      docs((d) => d.attachedDocuments.push({ containerId: 30 })),
      "attached-documents-require-ownership-mapping",
    ],
    ["separate freight", docs((d) => d.freight.push({ containerId: 30 })), "separate-freight-requires-reconciliation"],
    [
      "a separate freight payment",
      docs((d) => d.freightPayments.push({ containerId: 30 })),
      "separate-freight-requires-reconciliation",
    ],
    ["a closed period", (data) => data.analysis.closedCompanyIds.push(ERP), "closed-posting-period"],
    ["a closed Properties period", (data) => data.analysis.closedCompanyIds.push(PROPERTIES), "closed-posting-period"],
    ["no trading policy", docs((d) => (d.policies[0].tradeEnabled = false)), "trading-account-mapping-unavailable"],
    [
      "two trading policies",
      docs((d) => d.policies.push({ ...d.policies[0], id: 3 })),
      "trading-account-mapping-unavailable",
    ],
    [
      "no receivable account",
      docs((d) => (d.policies[0].sourceReceivableAccountId = null)),
      "trading-account-mapping-unavailable",
    ],
    [
      "a purchase account of another type",
      docs((d) => (d.policies[0].sourcePurchaseAccountId = 80)),
      "trading-account-mapping-unavailable",
    ],
    [
      "an inactive sales account",
      docs((d) => (d.ledgerMasters[8].active = false)),
      "trading-account-mapping-unavailable",
    ],
    [
      "a deleted cost account",
      docs((d) => (d.ledgerMasters[9].deletedAt = new Date(0))),
      "trading-account-mapping-unavailable",
    ],
    [
      "no transit account",
      docs((d) => (d.policies[0].destinationGitAccountId = null)),
      "trading-account-mapping-unavailable",
    ],
    [
      "no Properties supplier",
      docs((d) => (d.policies[0].destinationSupplierId = null)),
      "trading-account-mapping-unavailable",
    ],
    [
      "a deleted Properties supplier",
      docs((d) => (d.supplierMasters[1].deleted = true)),
      "trading-account-mapping-unavailable",
    ],
    [
      "two orders on a container",
      docs((d) => (d.pos[1].containerId = 30)),
      "multi-or-missing-po-group-needs-separate-mapping",
    ],
    ["an order of another company", docs((d) => (d.pos[0].companyId = CHILD)), "unsupported-original-po-accounting"],
    ["a closed order", docs((d) => (d.pos[0].status = "Closed")), "unsupported-original-po-accounting"],
    ["an order in another currency", docs((d) => (d.pos[0].currency = "EUR")), "unsupported-original-po-accounting"],
    ["native order lines", docs((d) => (d.pos[0].nativeLineCount = 1)), "unsupported-original-po-accounting"],
    [
      "an exchange rate on the order",
      docs((d) => (d.pos[0].historicalExchangeRate = "1.1")),
      "unsupported-original-po-accounting",
    ],
    [
      "another supplier on the container",
      docs((d) => (d.physical[0].supplierId = 8)),
      "unsupported-original-po-accounting",
    ],
    [
      "an inactive supplier",
      docs((d) => (d.supplierMasters[0].active = false)),
      "original-supplier-not-owned-by-reviewed-parent",
    ],
    [
      "a parent journal",
      docs((d) => (d.parentMarkers[0].sourceId = `${ERP}:PO-40:parent-intercompany`)),
      "legacy-parent-posting-review",
    ],
    ["a company that has a parent", (data) => (data.topology[1].parentCompanyId = 5), "legacy-parent-posting-review"],
    [
      "the intercompany supplier itself",
      docs((d) => (d.policies[0].destinationSupplierId = 7)),
      "already-intercompany-supplier",
    ],
    [
      "an order number used in Properties",
      docs((d) => d.pos.push({ ...d.pos[0], id: 45, containerId: 77, companyId: PROPERTIES })),
      "original-po-number-collision",
    ],
    ["a shared article code", docs((d) => (d.stockCatalog[1].code = "0012")), "group-stock-identity-conflict"],
    ["the same number in the group", docs((d) => (d.pos[1].poNumber = " po-40")), "group-source-po-number-collision"],
    [
      "an unknown article",
      docs((d) => d.stockCatalog.splice(0, 1)),
      "Original ERP stock item identity needs review: 1",
    ],
    ["a negative charge", docs((d) => (d.pos[0].surcharge = "-1")), "Unsupported signed PO charge"],
    ["a charge below one cent", docs((d) => (d.pos[0].surcharge = "0.001")), "Unsupported signed PO charge"],
    ["no goods value", docs((d) => (d.pos[0].itemsTotal = null)), "Invalid original landed cost"],
    ["goods below one cent", docs((d) => (d.pos[0].itemsTotal = "90.001")), "Invalid original landed cost"],
    ["a discount over the goods", docs((d) => (d.pos[0].discount = "500")), "Invalid original landed cost"],
    ["no order lines", docs((d) => d.lines.splice(0, 1)), "Original PO line totals do not reconcile"],
    [
      "a line in another currency",
      docs((d) => (d.lines[0].line.nativeRate = "5")),
      "Original PO line totals do not reconcile",
    ],
    [
      "a native line total",
      docs((d) => (d.lines[0].line.nativeLineTotal = "5")),
      "Original PO line totals do not reconcile",
    ],
    ["a wrong line total", docs((d) => (d.lines[0].line.lineTotal = "91")), "Original PO line totals do not reconcile"],
    [
      "lines that miss the goods total",
      docs((d) => (d.lines[0].line = { ...d.lines[0].line, quantity: "8", lineTotal: "80" })),
      "Goods total differs from original PO",
    ],
    [
      "no container goods total",
      docs((d) => (d.physical[0].itemsTotal = null)),
      "Container and PO totals do not reconcile",
    ],
    [
      "no container charges",
      docs((d) => (d.physical[0].chargesTotal = null)),
      "Container and PO totals do not reconcile",
    ],
    ["no container total", docs((d) => (d.physical[0].grandTotal = null)), "Container and PO totals do not reconcile"],
    [
      "charges on an account",
      docs((d) => (d.charges[0].ledgerAccountId = 60)),
      "Separate container charges do not match confirmed PO cost",
    ],
    [
      "other charges",
      docs((d) => (d.charges[0].amount = "9")),
      "Separate container charges do not match confirmed PO cost",
    ],
    ["freight paid by the buyer", docs((d) => (d.pos[0].freightPaidBy = "own")), "capitalized-freight-account-review"],
    ["a freight account", docs((d) => (d.pos[0].freightOwnAccountId = 60)), "capitalized-freight-account-review"],
  ])("holds %s", (_name, change, reason) => {
    expect(held(30, change)).toContain(reason);
  });

  it("holds a container that was already converted or has no confirmed cost", () => {
    expect(held(30, () => undefined, {}, [30])).toContain("already-linked-or-converted");
    const message = "Explicit landed cost and documentary evidence are required";
    for (const confirmations of [
      [],
      [confirmation({ evidence: "short" })],
      [confirmation({ evidence: "x".repeat(2001) })],
      [confirmation({ cost: "99.00" })],
    ])
      expect(held(30, () => undefined, { containerIds: [30], confirmations })).toEqual([message]);
    expect(held(30, () => undefined, { mappings: [] })).toEqual(["supplier-centralization-not-ready"]);
  });
});

describe("the reviewed request", () => {
  const same = { ...parentProof, previousContainerNumber: "OLD1" };
  it.each<[string, Request, string]>([
    ["another baseline", { baselineDigest: "old" }, "Stale OTW baseline"],
    ["another posting date", { postingDate: "2026-02-02" }, "Posting date differs"],
    ["an impossible posting date", { postingDate: "2026-02-30" }, "Posting date differs"],
    ["no reason", { reason: "short" }, "documented cutover reason"],
    ["no containers", { containerIds: [] }, "distinct canonical containers"],
    ["a container twice", { containerIds: [30, 30] }, "distinct canonical containers"],
    ["an invalid container", { containerIds: [0] }, "distinct canonical containers"],
    [
      "too many containers",
      { containerIds: Array.from({ length: 201 }, (_, i) => i + 1) },
      "distinct canonical containers",
    ],
    ["cost evidence for another container", { containerIds: [30] }, "identify a selected container once"],
    ["cost evidence twice", { confirmations: [confirmation(), confirmation()] }, "identify a selected container once"],
    [
      "one previous number for two orders",
      {
        confirmations: [
          confirmation({ parentProof: same }),
          confirmation({ containerId: 31, parentProof: { ...same, previousContainerNumber: " old1" } }),
        ],
      },
      "cannot be shared",
    ],
    ["an empty review", { matchedParentEvidenceReview: " " }, "Document the explicit review"],
    ["a short review", { matchedParentEvidenceReview: "ok" }, "Document the explicit review"],
    [
      "a mapping of an unselected article",
      { stockMappings: [{ sourceStockItemId: 9, action: "existing", targetStockItemId: 1, evidence: "Reviewed" }] },
      "outside selected PO lines",
    ],
    [
      "an invalid article",
      { stockMappings: [{ sourceStockItemId: 0, action: "existing", targetStockItemId: 1, evidence: "Reviewed" }] },
      "Unknown or repeated reviewed article",
    ],
    [
      "a mapping twice",
      {
        stockMappings: [5, 5].map((sourceStockItemId) => ({
          sourceStockItemId,
          action: "existing",
          targetStockItemId: 1,
          evidence: "Reviewed",
        })),
      },
      "Unknown or repeated reviewed article",
    ],
    [
      "partner retention outside the full group",
      { retainedPartnerSuppliers: [{ sourceSupplierId: 7, partnerCompanyId: 20, evidence: "Partner history" }] },
      "requires the full reviewed group",
    ],
  ])("refuses %s", (_name, request, message) => {
    expect(() => prepareOtw(undefined, request)).toThrow(message);
  });
  it("keeps a settled partner supplier out of the full group", () => {
    const retained = { sourceSupplierId: 7, partnerCompanyId: 20, evidence: "Partner history" };
    const settled: OtwChange = (data) => {
      data.analysis.supplierRows[0].total = "0.00";
      data.analysis.supplierRows[0].balanceByPostingCompany[0] = {
        ...data.analysis.supplierRows[0].balanceByPostingCompany[0],
        canonical: "0.00",
        recomputed: "0.00",
      };
      data.phase2Review.supplierReview[0].partnerCompanyIds.push(20);
      data.analysis.historicalOtwGroupPreflight.rows = [];
      data.documents.pos = [];
    };
    const request = {
      ...otwRequest(),
      fullGroup: true,
      mappings: [{ sourceSupplierId: 7, action: "hold" as const, targetSupplierId: null, evidence: "Partner history" }],
      retainedPartnerSuppliers: [retained],
    };
    expect(prepareOtw(settled, request)).toMatchObject({
      retainedPartnerSuppliers: [{ ...retained, signedBalance: "0.00" }],
      heldSupplierIds: [],
    });
    expect(() => prepareOtw(undefined, request)).toThrow("Partner retention requires zero reconciled balances");
  });
});
