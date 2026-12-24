import { describe, expect, it } from "vitest";
import {
  buildPhase2CreditReview,
  buildPhase2ParentReview,
  buildPhase2SupplierReview,
} from "../server/services/intercompany/payment-core/phase2ReviewEvidence";
import { amount, cents, exactContainerToken } from "../server/services/intercompany/payment-core/phase2ReviewMath";
import type {
  Account,
  Balance,
  Documents,
  Entry,
  Link,
  Po,
  Supplier,
  Voucher,
} from "../server/services/intercompany/payment-core/phase2ReviewTypes";

const PARENT = 10;
const CHILD = 20;
const TARGET = 30;
const AS_OF = "2026-06-02";
const KEY = `${CHILD}:PO-290:parent-intercompany`;
const supplier = (id: number, companyId: number, name: string, code: string): Supplier => ({
  id,
  companyId,
  name,
  code,
  taxId: null,
  active: true,
  deleted: false,
});
const po: Po = {
  id: 1,
  companyId: CHILD,
  containerId: 3,
  poNumber: "PO-290",
  supplierId: 7,
  voucherId: 4,
  currency: "USD",
  itemsTotal: "80.00",
  freight: "20.00",
  surcharge: null,
  fumigation: "0",
  documentCharges: "0",
  otherCharges: "0",
  discount: "0",
  freightPaidBy: "parent",
  freightParentAccountId: 9,
  freightOwnAccountId: null,
};
const voucher = (id: number, companyId: number, voucherType: string, change: Partial<Voucher> = {}): Voucher => ({
  id,
  companyId,
  voucherType,
  voucherNumber: "P",
  description: null,
  currency: "USD",
  totalAmount: "100.00",
  voucherDate: "2026-06-01",
  effectiveDate: null,
  optional: false,
  deletedAt: null,
  reversalOfVoucherId: null,
  ...change,
});
const entry = (id: number, target: Partial<Entry>, debitAmount: string, creditAmount: string): Entry => ({
  id,
  voucherId: 5,
  companyId: PARENT,
  ledgerAccountId: null,
  supplierId: null,
  bankAccountId: null,
  fixedAssetId: null,
  employeeId: null,
  customerId: null,
  factorySupplierId: null,
  debitAmount,
  creditAmount,
  baseDebitAmount: null,
  baseCreditAmount: null,
  transactionCurrency: "USD",
  narration: null,
  ...target,
});
const account = (id: number, companyId: number, accountType: string): Account => ({
  id,
  companyId,
  name: `Account ${id}`,
  accountType,
  active: true,
  deletedAt: null,
});
const link = (id: number, from: [number, number], to: [number, number], active = true): Link => ({
  id,
  sourceCompanyId: from[0],
  sourceLedgerAccountId: from[1],
  destCompanyId: to[0],
  destLedgerAccountId: to[1],
  active,
});
const marker = {
  companyId: PARENT,
  voucherId: 5,
  sourceType: "po-import",
  sourceId: KEY,
  idempotencyKey: `infra:po-import:${KEY}`,
};
const journal = voucher(5, PARENT, "Journal", { voucherNumber: "IC-PO-290-123", description: "ABCD1234567 creditor" });
const docs: Documents = {
  supplierMasters: [supplier(7, PARENT, "Old creditor", "X")],
  pos: [po],
  physical: [
    { id: 3, companyId: CHILD, containerNumber: "ABCD1234567", status: "OTW", deleted: false, offloadDate: null },
  ],
  voucherRows: [voucher(4, CHILD, "Purchase"), journal],
  entries: [
    entry(1, { ledgerAccountId: 8 }, "100", "0"),
    entry(2, { supplierId: 7 }, "0", "80"),
    entry(3, { ledgerAccountId: 9 }, "0", "20"),
  ],
  ledgerMasters: [account(8, PARENT, "Asset"), account(9, PARENT, "Liability"), account(11, CHILD, "Liability")],
  settings: [{ companyId: CHILD, parentCreditAccountId: 11 }],
  links: [],
  parentMarkers: [],
  policies: [],
};
const review = (change: Partial<Documents> = {}, asOf = AS_OF) =>
  buildPhase2ParentReview({ ...docs, ...change }, PARENT, asOf)[0];
const withPo = (change: Partial<Po>) => ({ pos: [{ ...po, ...change }] });
const withVoucher = (id: number, change: Partial<Voucher>) => ({
  voucherRows: docs.voucherRows.map((v) => (v.id === id ? { ...v, ...change } : v)),
});
const withEntry = (id: number, change: Partial<Entry>) => ({
  entries: docs.entries.map((e) => (e.id === id ? { ...e, ...change } : e)),
});
const withAccount = (id: number, change: Partial<Account>) => ({
  ledgerMasters: docs.ledgerMasters.map((a) => (a.id === id ? { ...a, ...change } : a)),
});

describe("parent journal review", () => {
  it("prefers the recorded marker over an odd voucher number and missing container text", () => {
    const plain = withVoucher(5, { voucherNumber: "X-1", description: null });
    expect(review({ ...plain, parentMarkers: [marker] })).toMatchObject({
      status: "matched-recorded",
      parentVoucherId: 5,
      parentReceivableAccountId: 8,
      originalParentCompanyId: PARENT,
      otw: true,
      candidates: [{ entryIds: [1, 2, 3], recorded: true, containerEvidence: false }],
    });
    // Two orders with one number: the marker alone no longer identifies the order.
    const twin = { ...po, id: 2, supplierId: 99 };
    expect(review({ ...plain, parentMarkers: [marker], pos: [po, twin] }).status).toBe("held");
    expect(review({ parentMarkers: [marker], pos: [po, twin] }).status).toBe("matched-recorded");
  });
  it("matches supplier-paid freight with a two-leg journal", () => {
    const paid = withPo({ freightPaidBy: "supplier", freightParentAccountId: null });
    const legs = [docs.entries[0], { ...docs.entries[1], creditAmount: "100" }];
    expect(review({ ...paid, entries: legs }).status).toBe("matched-legacy");
    expect(review(paid).status).toBe("held");
  });
  const document = "original-child-document-unresolved";
  const basis = "unresolved-parent-accounting-basis";
  const missing = "missing-exact-parent-journal";
  it.each<[string, Partial<Documents>, string]>([
    ["no container", { physical: [] }, document],
    ["a container of another company", { physical: [{ ...docs.physical[0], companyId: TARGET }] }, document],
    ["no local voucher", withPo({ voucherId: null }), document],
    ["a local voucher of another company", withVoucher(4, { companyId: TARGET }), document],
    ["a local journal", withVoucher(4, { voucherType: "Journal" }), document],
    ["an optional local voucher", withVoucher(4, { optional: true }), document],
    ["a future local voucher", withVoucher(4, { effectiveDate: "2026-07-01" }), document],
    ["a euro order", withPo({ currency: "EUR" }), document],
    ["a euro voucher", withVoucher(4, { currency: "EUR" }), document],
    ["a zero order", withPo({ itemsTotal: "0", freight: "0" }), basis],
    ["freight above the order total", withPo({ freight: "120", discount: "120" }), basis],
    ["negative freight", withPo({ freight: "-1" }), basis],
    ["freight on a child account", withPo({ freightOwnAccountId: 3 }), basis],
    ["an unknown freight payer", withPo({ freightPaidBy: null }), basis],
    ["freight without an account", withPo({ freightParentAccountId: null }), basis],
    ["an account without freight", withPo({ freight: "0", itemsTotal: "100" }), basis],
    ["a sub-cent cost", withPo({ surcharge: "0.001" }), basis],
    ["a journal on another date", withVoucher(5, { effectiveDate: "2026-06-02" }), missing],
    ["a journal of another amount", withVoucher(5, { totalAmount: "99" }), missing],
    ["an optional journal", withVoucher(5, { optional: true }), missing],
    ["a marker for another journal", { parentMarkers: [{ ...marker, voucherId: 6 }] }, missing],
    ["a marker of another company", { parentMarkers: [{ ...marker, companyId: CHILD }] }, missing],
    ["a marker with another source", { parentMarkers: [{ ...marker, sourceType: "x" }] }, missing],
    ["a marker with another key", { parentMarkers: [{ ...marker, idempotencyKey: "x" }] }, missing],
    ["two markers", { parentMarkers: [marker, marker] }, missing],
    ["a journal owned by another order", { parentMarkers: [{ ...marker, sourceId: "other" }] }, missing],
    ["a journal without legs", { entries: [] }, missing],
    ["a fourth leg", { entries: [...docs.entries, entry(4, { ledgerAccountId: 9 }, "0", "1")] }, missing],
    ["a leg of another company", withEntry(3, { companyId: CHILD }), missing],
    ["two debits", withEntry(3, { debitAmount: "20", creditAmount: "0" }), missing],
    ["a short debit", withEntry(1, { debitAmount: "99" }), missing],
    ["a debit to a bank", withEntry(1, { ledgerAccountId: null, bankAccountId: 1 }), missing],
    ["a debit to a liability", withAccount(8, { accountType: "Liability" }), missing],
    ["a deleted receivable", withAccount(8, { deletedAt: new Date(0) }), missing],
    ["an inactive freight account", withAccount(9, { active: false }), missing],
    ["a credit to another supplier", withEntry(2, { supplierId: 6 }), missing],
    ["a freight credit elsewhere", withEntry(3, { ledgerAccountId: 12 }), missing],
    ["a leg in euros", withEntry(1, { transactionCurrency: "EUR" }), missing],
    ["a leg with a different base amount", withEntry(1, { baseDebitAmount: "1" }), missing],
    ["a credit with a different base amount", withEntry(2, { baseCreditAmount: "1" }), missing],
    ["a leg with two targets", withEntry(1, { supplierId: 7 }), missing],
    ["a negative leg", withEntry(1, { debitAmount: "-100" }), missing],
  ])("holds %s", (_name, change, reason) => {
    const result = review(change);
    expect(result.status).toBe("held");
    expect(result.heldReasons).toContain(reason);
    expect(result).toMatchObject({ parentVoucherId: null, parentReceivableAccountId: null });
  });
  it("holds a reversed journal, but not one whose reversal is optional or later", () => {
    const reversal = voucher(6, PARENT, "Journal", { reversalOfVoucherId: 5 });
    const run = (change: Partial<Voucher>) =>
      review({ voucherRows: [...docs.voucherRows, { ...reversal, ...change }] }).status;
    expect(run({})).toBe("held");
    expect(run({ optional: true })).toBe("matched-legacy");
    expect(run({ voucherDate: "2026-07-01" })).toBe("matched-legacy");
    expect(run({ deletedAt: new Date(0) })).toBe("matched-legacy");
  });
  it("holds two journals that both fit", () => {
    const second = { ...journal, id: 6, voucherNumber: "IC-PO-290-124" };
    const entries = [...docs.entries, ...docs.entries.map((e) => ({ ...e, id: e.id + 10, voucherId: 6 }))];
    const result = review({ voucherRows: [...docs.voucherRows, second], entries });
    expect(result.heldReasons).toEqual(["ambiguous-parent-journal"]);
  });
  it("flags a local voucher whose total differs from the landed cost", () => {
    const flag = (totalAmount: string | null) => review(withVoucher(4, { totalAmount })).localCorrectionReviewRequired;
    expect(["100.00", "100", "120.00", null, "abc"].map(flag)).toEqual([false, false, true, false, true]);
  });
  it("accepts a manual journal number through a link written in either direction", () => {
    const manual = withVoucher(5, { voucherNumber: "JOURNAL-1780000000000" });
    const run = (links: Link[], settings = docs.settings) => review({ ...manual, links, settings }).status;
    expect(run([link(1, [PARENT, 8], [CHILD, 11])])).toBe("matched-legacy");
    expect(run([link(1, [CHILD, 11], [PARENT, 8])])).toBe("matched-legacy");
    expect(run([link(1, [CHILD, 11], [PARENT, 9])])).toBe("held");
    expect(run([link(1, [PARENT, 8], [CHILD, 11], false)])).toBe("held");
    expect(run([link(1, [PARENT, 8], [CHILD, 11])], [])).toBe("held");
  });
});

describe("supplier review", () => {
  const balance = (change: Partial<Balance> = {}): Balance => ({
    supplierId: 7,
    total: "0.00",
    matchCandidates: [],
    balanceByPostingCompany: [],
    ...change,
  });
  const run = (
    change: Partial<Documents> = {},
    balances = [balance()],
    types: [number, string][] = [[CHILD, "erp"]],
    names: [number, string][] = []
  ) =>
    buildPhase2SupplierReview({ ...docs, ...change }, balances, PARENT, TARGET, new Map(types), [], new Map(names))[0];
  const own = docs.supplierMasters[0];
  it("lists the reasons a supplier cannot be created automatically", () => {
    expect(run()).toMatchObject({ proposedAction: "create", relatedPoCount: 1, signedClosing: "0.00" });
    expect(run({ supplierMasters: [{ ...own, active: false }] }).identityReviewReasons).toEqual([
      "inactive-or-deleted-master",
    ]);
    expect(run({}, [])).toMatchObject({
      identityReviewReasons: ["missing-signed-balance"],
      signedClosing: null,
      targetCandidateIds: [],
    });
    expect(run({ supplierMasters: [own, supplier(8, PARENT, " OLD  creditor", "Y")] }).identityReviewReasons).toEqual([
      "source-identity-collision",
    ]);
    const candidate = { supplierId: 44, reason: "tax", conflictingTaxIds: false };
    expect(run({}, [balance({ matchCandidates: [candidate] })])).toMatchObject({
      identityReviewReasons: ["target-identity-review"],
      targetCandidateIds: [44],
    });
  });
  it("finds partner history in orders and in journal narrations", () => {
    const partner: [number, string][] = [
      [50, "supplier_partner"],
      [CHILD, "supplier_partner"],
      [60, "supplier_partner"],
    ];
    const named = { ...own, name: "Old creditor ACME" };
    const entries = [entry(9, { supplierId: 7, narration: "Paid for ACME goods" }, "0", "5")];
    const names: [number, string][] = [
      [50, "Acme Trading"],
      [60, "?"],
    ];
    expect(run({ supplierMasters: [named], entries }, undefined, partner, names)).toMatchObject({
      partnerCompanyIds: [CHILD],
      partnerJournalCompanyIds: [50],
      identityReviewReasons: ["supplier-partner-history-review"],
    });
    expect(
      run({ supplierMasters: [named], entries: [] }, undefined, [partner[0]], names).partnerJournalCompanyIds
    ).toEqual([]);
  });
  it("holds foreign balances and open native currency", () => {
    const posting = (companyId: number, canonical: string, currency: string, debit: string, credit: string) =>
      run({}, [
        balance({ balanceByPostingCompany: [{ companyId, canonical, byCurrency: [{ currency, debit, credit }] }] }),
      ]).financialHolds;
    expect(posting(PARENT, "5", "USD", "5", "0")).toEqual([]);
    expect(posting(CHILD, "0.00", "EUR", "5", "5.00")).toEqual([]);
    expect(posting(CHILD, "5", "USD", "5", "0")).toEqual(["foreign-company-balance"]);
    expect(posting(PARENT, "5", "EUR", "5", "0")).toEqual(["native-exposure"]);
    expect(posting(PARENT, "5", "EUR", "5.001", "0")).toEqual(["native-exposure"]);
  });
});

describe("credit pair review", () => {
  const parents = buildPhase2ParentReview(docs, PARENT, AS_OF);
  const run = (change: Partial<Documents>, known = parents) =>
    buildPhase2CreditReview({ ...docs, ...change }, PARENT, [CHILD, CHILD], known);
  it("names every reason a pair stays held", () => {
    expect(run({})).toHaveLength(1);
    expect(run({ settings: [] })[0]).toMatchObject({
      childCreditAccountId: null,
      heldReasons: ["missing-child-credit-setting"],
    });
    expect(run({ settings: [] }, [])[0].heldReasons).toEqual([
      "missing-child-credit-setting",
      "ambiguous-or-missing-parent-receivable",
    ]);
    expect(run({ links: [link(1, [CHILD, 11], [TARGET, 1])] })[0].heldReasons).toEqual(["different-counterparty-link"]);
    expect(run({ links: [link(1, [CHILD, 11], [PARENT, 12])] })[0]).toMatchObject({
      originalParentReceivableAccountId: null,
      heldReasons: ["ambiguous-or-missing-parent-receivable"],
    });
    expect(run(withAccount(8, { active: false }))[0].heldReasons).toEqual(["parent-account-unavailable"]);
  });
});

describe("review amounts and container text", () => {
  it("converts cents exactly, including negatives and trailing zeros", () => {
    expect([null, "12", "-0.5", "3.1000"].map(cents)).toEqual([0n, 1200n, -50n, 310n]);
    expect([0n, -5n, 12345n].map(amount)).toEqual(["0.00", "-0.05", "123.45"]);
    for (const bad of ["1.005", "1e3", "", "+1"]) expect(() => cents(bad)).toThrow("Non-cent");
  });
  it("needs a whole container token", () => {
    expect(exactContainerToken("xABCD1 abcd1", " abcd1 ")).toBe(true);
    expect(exactContainerToken("ABCD12", "ABCD1")).toBe(false);
    expect(exactContainerToken(null, "ABCD1")).toBe(false);
    expect(exactContainerToken("anything", " ")).toBe(false);
    expect(exactContainerToken("A".repeat(101), "A".repeat(101))).toBe(false);
  });
});
