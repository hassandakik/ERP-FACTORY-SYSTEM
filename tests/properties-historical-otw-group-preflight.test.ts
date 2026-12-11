import { describe, expect, it } from "vitest";
import { buildHistoricalOtwGroupPreflight } from "../server/services/intercompany/capture-cutover-baseline/historicalOtwGroupPreflight";

const physical = (id: number, companyId: number, status = "OTW") => ({
  id, companyId, containerNumber: "C" + id, status, deleted: false, offloadDate: null,
});
const po = (id: number, companyId: number, supplierId: number, freightPaidBy = "supplier") => ({
  id, companyId, containerId: id, supplierId, voucherId: id * 10, status: "Open", freightPaidBy,
});
const voucher = (id: number, companyId: number, voucherType = "Purchase", voucherNumber = "V" + id) => ({
  id, companyId, voucherNumber, voucherType, voucherDate: "2026-06-01", effectiveDate: null,
  optional: false, deletedAt: null, reversalOfVoucherId: null,
});
const debit = (voucherId: number, companyId: number, ledgerAccountId: number) => ({
  voucherId, companyId, ledgerAccountId, debitAmount: "100.00", creditAmount: "0.00",
});
const base = {
  physical: [physical(1, 1), physical(2, 7), physical(3, 8, "OFFLOADED"), physical(4, 9), physical(5, 19)],
  pos: [po(1, 1, 10), po(2, 7, 10, "parent"), po(3, 8, 10), po(4, 9, 10), po(5, 19, 99)],
  supplierMasters: [{ id: 10, companyId: 1 }, { id: 99, companyId: 19 }],
  receipts: [{ containerId: 4 }], sales: [], trades: [],
  voucherRows: [voucher(10, 1), voucher(20, 7), voucher(30, 8), voucher(40, 9), voucher(50, 19)],
  entries: [debit(10, 1, 100), debit(20, 7, 700)],
  ledgerMasters: [{ id: 100, companyId: 1, code: "PURCHASES" }, { id: 700, companyId: 7, code: "PURCHASES" }],
  postingMarkers: [],
  inventoryCutovers: [{ companyId: 1, cutover: null }, { companyId: 7, cutover: null }],
};

describe("historical OTW group preflight", () => {
  it("includes child POs with parent-owned suppliers, excludes unrelated and offloaded stock, and holds receipt evidence", () => {
    const result = buildHistoricalOtwGroupPreflight(base, 1, "2026-06-02", []);
    expect(result.rows.map((r) => r.containerId)).toEqual([1, 2, 4]);
    expect(result.rows.find((r) => r.containerId === 4)?.historyOnly).toBe(true);
    expect(result.companies.find((r) => r.companyId === 7)).toMatchObject({
      containers: 1, purchaseOrders: 1, foreignSupplierPos: 1, parentPaidFreightPos: 1,
      legacyPeriodicPos: 1, missingOrConflictingGitPos: 1, foreignSupplierWithoutRecordedParentPos: 1,
    });
    expect(result.postingAuthorized).toBe(false);
  });

  it("distinguishes absence of an inventory cutover from an opening or missing GIT journal", () => {
    const cutovers = [{ companyId: 1, cutover: { effectiveFrom: "2026-06-02", openingVoucherId: 99, status: "ACTIVE" } }];
    const result = buildHistoricalOtwGroupPreflight({ ...base, inventoryCutovers: cutovers }, 1, "2026-06-02", []);
    expect(result.rows[0].pos[0].capitalizationEvidence).toBe("opening-or-missing-git-review");
    expect(result.rows[1].pos[0].capitalizationEvidence).toBe("unresolved");
    expect(result.rows[1].pos[0].inventoryCutoverEvidenceCaptured).toBe(false);
  });

  it("reports exact linked journals without declaring them financially valid or approving posting", () => {
    const git = voucher(99, 1, "Journal", "GIT-PO-1");
    const result = buildHistoricalOtwGroupPreflight({ ...base, voucherRows: [...base.voucherRows, git] }, 1, "2026-06-02", []);
    expect(result.rows[0].pos[0]).toMatchObject({ capitalizationEvidence: "linked-git-review", linkedGitVoucherIds: [99] });
    const reversed = buildHistoricalOtwGroupPreflight({
      ...base, voucherRows: [...base.voucherRows, git, { ...voucher(98, 1, "Journal"), reversalOfVoucherId: 99 }],
    }, 1, "2026-06-02", []);
    expect(reversed.rows[0].pos[0].linkedGitVoucherIds).toEqual([]);
    expect(reversed.postingAuthorized).toBe(false);
  });
});
