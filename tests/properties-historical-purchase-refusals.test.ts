import { describe, expect, it } from "vitest";
import {
  verifyLegacyPeriodicPurchase,
  verifyLegacySubsidiaryPurchase,
} from "../server/services/intercompany/payment-core/historicalPeriodicPurchaseEvidence";
import type {
  HistoricalParentProof,
  Line,
  Phase2ParentCandidate,
  Po,
  SubsidiaryEvidence,
} from "../server/services/intercompany/payment-core/historicalPurchaseEvidenceTypes";

const PARENT = 10;
const CHILD = 20;
const KEY = `${CHILD}:PO-01:parent-intercompany`;
type Voucher = SubsidiaryEvidence["voucherRows"][number];
type NamedPo = Po & { poNumber: string };

const po: NamedPo = {
  id: 1,
  companyId: CHILD,
  poNumber: "PO-01",
  supplierId: 7,
  voucherId: 3,
  currency: "USD",
  freightPaidBy: "parent",
  freight: "20.00",
  freightOwnAccountId: null,
  freightParentAccountId: 9,
  nativeLineCount: null,
  historicalExchangeRate: null,
};
const account = (id: number, companyId: number, code: string, accountType: string) => ({
  id,
  companyId,
  code,
  accountType,
  active: true,
  deletedAt: null,
});
const voucher = (id: number, companyId: number, voucherType: string, voucherNumber: string): Voucher => ({
  id,
  companyId,
  voucherType,
  voucherNumber,
  optional: false,
  deletedAt: null,
  reversalOfVoucherId: null,
  currency: "USD",
  voucherDate: "2026-01-01",
  effectiveDate: null,
  totalAmount: "100.00",
});
const line = (companyId: number, voucherId: number, target: Partial<Line>, debit: string, credit: string): Line => ({
  companyId,
  voucherId,
  ledgerAccountId: null,
  supplierId: null,
  bankAccountId: null,
  fixedAssetId: null,
  employeeId: null,
  customerId: null,
  factorySupplierId: null,
  debitAmount: debit,
  creditAmount: credit,
  baseDebitAmount: null,
  baseCreditAmount: null,
  transactionCurrency: "USD",
  ...target,
});
const ledger = (ledgerAccountId: number) => ({ ledgerAccountId });
const supplier = { supplierId: 7 };
const marker = {
  companyId: PARENT,
  sourceId: KEY,
  sourceType: "po-import",
  voucherId: 4,
  idempotencyKey: `infra:po-import:${KEY}`,
};
const evidence = (): SubsidiaryEvidence => ({
  inventoryCutovers: [
    { companyId: CHILD, cutover: null },
    { companyId: PARENT, cutover: null },
  ],
  pos: [{ id: 1, companyId: CHILD, poNumber: "PO-01", voucherId: 3 }],
  supplierMasters: [{ id: 7, companyId: PARENT }],
  ledgerMasters: [
    account(8, CHILD, "PURCHASES", "Expense"),
    account(9, PARENT, "FREIGHT", "Liability"),
    account(10, CHILD, "PARENT", "Liability"),
    account(11, PARENT, "CHILD", "Asset"),
  ],
  settings: [{ companyId: CHILD, parentCreditAccountId: 10 }],
  links: [
    { sourceCompanyId: PARENT, destCompanyId: CHILD, sourceLedgerAccountId: 11, destLedgerAccountId: 10, active: true },
  ],
  voucherRows: [voucher(3, CHILD, "Purchase", "LOCAL"), voucher(4, PARENT, "Journal", "IC-20-PO-01-123")],
  entries: [
    line(CHILD, 3, ledger(8), "100.00", "0"),
    line(CHILD, 3, ledger(10), "0", "100.00"),
    line(PARENT, 4, ledger(11), "100.00", "0"),
    line(PARENT, 4, supplier, "0", "80.00"),
    line(PARENT, 4, ledger(9), "0", "20.00"),
  ],
  postingMarkers: [],
  parentMarkers: [marker],
});
interface Args {
  po?: Partial<NamedPo>;
  landed?: string;
  asOf?: string;
  proof?: HistoricalParentProof;
  candidate?: Phase2ParentCandidate;
}
const verify = (d: SubsidiaryEvidence, args: Args = {}) =>
  verifyLegacySubsidiaryPurchase(
    d,
    { ...po, ...args.po },
    PARENT,
    args.landed ?? "100.00",
    args.asOf ?? "2026-02-01",
    args.proof,
    args.candidate
  );
type Change = (d: SubsidiaryEvidence) => Partial<SubsidiaryEvidence>;
const voucherChange =
  (id: number, change: Partial<Voucher>): Change =>
  (d) => ({ voucherRows: d.voucherRows.map((v) => (v.id === id ? { ...v, ...change } : v)) });
const entryChange =
  (index: number, change: Partial<Line>): Change =>
  (d) => ({ entries: d.entries.map((e, i) => (i === index ? { ...e, ...change } : e)) });
const accountChange =
  (id: number, change: Partial<SubsidiaryEvidence["ledgerMasters"][number]>): Change =>
  (d) => ({ ledgerMasters: d.ledgerMasters.map((a) => (a.id === id ? { ...a, ...change } : a)) });
const reversalOf = (id: number): Voucher => ({ ...voucher(90, CHILD, "Journal", "R"), reversalOfVoucherId: id });

describe("subsidiary purchase evidence that must be held", () => {
  const master = "Original supplier must belong";
  const mapping = "account mapping required";
  const voucherError = "missing, reversed or mismatched";
  const legs = "legs do not reconcile";
  const receivable = "receivable debit required";
  it.each<[string, Args, string]>([
    ["the parent's own order", { po: { companyId: PARENT } }, master],
    ["another supplier", { po: { supplierId: 99 } }, master],
    ["a euro order", { po: { currency: "EUR" } }, master],
    ["an order with native lines", { po: { nativeLineCount: 2 } }, master],
    ["an order with an exchange rate", { po: { historicalExchangeRate: "1.1" } }, master],
    ["a zero landed amount", { landed: "0" }, "Positive exact original"],
    ["a sub-cent landed amount", { landed: "100.001" }, "cent-exact"],
    ["a voucher after the review date", { asOf: "2025-12-31" }, voucherError],
    ["freight equal to the whole amount", { po: { freight: "100" } }, "freight credit requires"],
    ["free freight charged to the parent", { po: { freight: null } }, "freight credit requires"],
    ["a freight account that is the receivable", { po: { freightParentAccountId: 11 } }, "freight credit requires"],
    ["a missing freight account", { po: { freightParentAccountId: null } }, "freight credit requires"],
    ["a child freight account", { po: { freightOwnAccountId: 5 } }, "freight credit requires"],
    ["an unknown freight payer", { po: { freightPaidBy: "broker" } }, "Unsupported original subsidiary freight"],
    [
      "a supplier payer with a parent account",
      { po: { freightPaidBy: "supplier" } },
      "Unsupported original subsidiary",
    ],
  ])("holds %s", (_name, args, message) => {
    expect(() => verify(evidence(), args)).toThrow(message);
  });

  it.each<[string, Change, string]>([
    [
      "a company already on perpetual stock",
      (d) => ({ inventoryCutovers: d.inventoryCutovers.map((c) => ({ ...c, cutover: "2026-01-01" })) }),
      "periodic accounting evidence",
    ],
    [
      "a missing stock basis",
      (d) => ({ inventoryCutovers: d.inventoryCutovers.slice(1) }),
      "periodic accounting evidence",
    ],
    [
      "a goods-in-transit voucher",
      (d) => ({ voucherRows: [...d.voucherRows, voucher(5, CHILD, "Journal", "GIT-PO-1")] }),
      "GIT evidence",
    ],
    [
      "a goods-in-transit marker",
      () => ({ postingMarkers: [{ companyId: CHILD, sourceType: "perpetual-po-git", sourceId: "1" }] }),
      "GIT evidence",
    ],
    ["no Purchases account", accountChange(8, { code: "OTHER" }), mapping],
    ["an inactive Purchases account", accountChange(8, { active: false }), mapping],
    ["a deleted parent-credit account", accountChange(10, { deletedAt: new Date(0) }), mapping],
    ["no parent-credit setting", () => ({ settings: [] }), mapping],
    [
      "Purchases used as the parent credit",
      () => ({ settings: [{ companyId: CHILD, parentCreditAccountId: 8 }] }),
      mapping,
    ],
    ["a journal instead of a purchase", voucherChange(3, { voucherType: "Journal" }), voucherError],
    ["an optional purchase", voucherChange(3, { optional: true }), voucherError],
    ["a deleted purchase", voucherChange(3, { deletedAt: new Date(0) }), voucherError],
    ["a purchase in euros", voucherChange(3, { currency: "EUR" }), voucherError],
    ["a purchase of another company", voucherChange(3, { companyId: 30 }), voucherError],
    ["a purchase that is itself a reversal", voucherChange(3, { reversalOfVoucherId: 1 }), voucherError],
    ["a reversed purchase", (d) => ({ voucherRows: [...d.voucherRows, reversalOf(3)] }), voucherError],
    [
      "a purchase shared by two orders",
      (d) => ({ pos: [...d.pos, { ...d.pos[0], id: 2, poNumber: "PO-02" }] }),
      "Shared original purchase",
    ],
    [
      "two orders with one number",
      (d) => ({ pos: [...d.pos, { ...d.pos[0], id: 2, voucherId: 77 }] }),
      "Ambiguous original subsidiary PO",
    ],
    ["a third purchase leg", (d) => ({ entries: [...d.entries, line(CHILD, 3, ledger(8), "1", "0")] }), legs],
    ["a purchase leg of another company", entryChange(0, { companyId: 30 }), legs],
    ["a purchase debit to another account", entryChange(0, { ledgerAccountId: 9 }), legs],
    ["a short parent credit", entryChange(1, { creditAmount: "99.99" }), legs],
    ["parent journal on another date", voucherChange(4, { effectiveDate: "2026-01-02" }), "accounting dates differ"],
    ["a parent leg of another company", entryChange(3, { companyId: CHILD }), "Foreign original parent"],
    ["a split parent debit", (d) => ({ entries: [...d.entries, line(PARENT, 4, ledger(11), "1", "0")] }), receivable],
    ["a parent debit to a liability", accountChange(11, { accountType: "Liability" }), receivable],
    ["an inactive receivable", accountChange(11, { active: false }), receivable],
    ["a short parent debit", entryChange(2, { debitAmount: "99.00" }), receivable],
    [
      "a link to another counterparty",
      (d) => ({ links: [...d.links, { ...d.links[0], sourceLedgerAccountId: 12 }] }),
      "different counterparty",
    ],
    [
      "a reversed link to another company",
      (d) => ({
        links: [
          ...d.links,
          {
            sourceCompanyId: CHILD,
            sourceLedgerAccountId: 10,
            destCompanyId: 30,
            destLedgerAccountId: 1,
            active: true,
          },
        ],
      }),
      "different counterparty",
    ],
    ["a leg with both sides", entryChange(0, { creditAmount: "5" }), "unsupported lines"],
    ["a leg without a side", entryChange(0, { debitAmount: null }), "unsupported lines"],
    ["a euro leg", entryChange(0, { transactionCurrency: "EUR" }), "unsupported lines"],
    ["a base debit that differs", entryChange(0, { baseDebitAmount: "90" }), "unsupported lines"],
    ["a base credit that differs", entryChange(1, { baseCreditAmount: "90" }), "unsupported lines"],
    ["a leg with two accounts", entryChange(0, { supplierId: 7 }), "unsupported lines"],
    [
      "a marker of another source type",
      () => ({ parentMarkers: [{ ...marker, sourceType: "manual" }] }),
      "Conflicting original parent posting",
    ],
    [
      "a marker of another company",
      () => ({ parentMarkers: [{ ...marker, companyId: CHILD }] }),
      "Conflicting original parent posting",
    ],
    [
      "a marker with another key",
      () => ({ parentMarkers: [{ ...marker, idempotencyKey: "x" }] }),
      "Conflicting original parent posting",
    ],
    [
      "a journal claimed by another order",
      () => ({ parentMarkers: [marker, { ...marker, sourceId: "other" }] }),
      "Conflicting original parent posting",
    ],
    [
      "a second journal with the number",
      (d) => ({ voucherRows: [...d.voucherRows, voucher(5, PARENT, "Journal", "IC-20-PO-01-456")] }),
      "Conflicting original parent posting",
    ],
    [
      "an unmarked journal claimed elsewhere",
      () => ({ parentMarkers: [{ ...marker, sourceId: "other" }] }),
      "belongs to another recorded PO",
    ],
    [
      "no matching parent journal",
      (d) => ({ parentMarkers: [], ...voucherChange(4, { voucherNumber: "X" })(d) }),
      "Unique original parent journal",
    ],
  ])("holds %s", (_name, change, message) => {
    const d = evidence();
    expect(() => verify({ ...d, ...change(d) })).toThrow(message);
  });

  it("accepts a matching base amount, a missing leg currency and the link written the other way round", () => {
    const d = evidence();
    const entries = d.entries.map((e) => ({
      ...e,
      transactionCurrency: null,
      baseDebitAmount: e.debitAmount,
      baseCreditAmount: e.creditAmount,
    }));
    const links = [
      {
        sourceCompanyId: CHILD,
        sourceLedgerAccountId: 10,
        destCompanyId: PARENT,
        destLedgerAccountId: 11,
        active: true,
      },
      { sourceCompanyId: 1, sourceLedgerAccountId: 1, destCompanyId: 2, destLedgerAccountId: 2, active: false },
    ];
    expect(verify({ ...d, entries, links })).toMatchObject({
      parentProofKind: "recorded",
      needsExplicitParentProof: false,
      supplierCredit: "80.00",
      freightCredit: "20.00",
      freightAccountId: 9,
    });
  });
});

describe("reviewed parent candidate for a repeated order number", () => {
  const candidate: Phase2ParentCandidate = {
    poId: 1,
    companyId: CHILD,
    status: "matched-legacy",
    originalParentCompanyId: PARENT,
    parentVoucherId: 4,
    parentReceivableAccountId: 11,
    candidates: [{ voucherId: 4, receivableAccountId: 11, recorded: false, containerEvidence: true }],
  };
  const repeated = (): SubsidiaryEvidence => {
    const d = evidence();
    return { ...d, parentMarkers: [], pos: [...d.pos, { ...d.pos[0], id: 2, voucherId: 77 }] };
  };
  it("uses the reviewed journal but still asks for an explicit proof", () => {
    expect(verify(repeated(), { candidate })).toMatchObject({ parentVoucherId: 4, needsExplicitParentProof: true });
    const recorded = { ...candidate, candidates: [{ ...candidate.candidates[0], recorded: true }] };
    expect(verify({ ...repeated(), parentMarkers: [marker] }, { candidate: recorded }).parentProofKind).toBe(
      "recorded"
    );
  });
  it.each<[string, Partial<Phase2ParentCandidate>]>([
    ["another order", { poId: 9 }],
    ["another company", { companyId: 30 }],
    ["another parent", { originalParentCompanyId: 30 }],
    ["a held review", { status: "held" }],
    ["two candidates", { candidates: [...candidate.candidates, ...candidate.candidates] }],
    ["another journal", { parentVoucherId: 5 }],
    ["another receivable", { parentReceivableAccountId: 12 }],
    ["no container evidence", { candidates: [{ ...candidate.candidates[0], containerEvidence: false }] }],
  ])("ignores a candidate for %s", (_name, change) => {
    expect(() => verify(repeated(), { candidate: { ...candidate, ...change } })).toThrow("Ambiguous original");
  });
  it("refuses a candidate that contradicts the recorded markers or accounts", () => {
    expect(() => verify({ ...repeated(), parentMarkers: [marker] }, { candidate })).toThrow("durable original parent");
    expect(() => verify({ ...repeated(), parentMarkers: [{ ...marker, sourceId: "other" }] }, { candidate })).toThrow(
      "another recorded PO"
    );
    const other = {
      ...candidate,
      parentReceivableAccountId: 12,
      candidates: [{ ...candidate.candidates[0], receivableAccountId: 12 }],
    };
    expect(() => verify(repeated(), { candidate: other })).toThrow("original account evidence changed");
  });
});

describe("same-company periodic purchase", () => {
  const own: NamedPo = {
    ...po,
    companyId: PARENT,
    freightPaidBy: "supplier",
    freight: "0",
    freightParentAccountId: null,
  };
  const d = (): SubsidiaryEvidence => ({
    ...evidence(),
    ledgerMasters: [account(8, PARENT, "PURCHASES", "Expense"), account(9, PARENT, "FREIGHT", "Liability")],
    voucherRows: [voucher(3, PARENT, "Purchase", "P")],
    entries: [line(PARENT, 3, ledger(8), "100", "0"), line(PARENT, 3, supplier, "0", "100")],
    parentMarkers: [],
  });
  const run = (change: Change = () => ({}), poChange: Partial<NamedPo> = {}) =>
    verifyLegacyPeriodicPurchase({ ...d(), ...change(d()) }, { ...own, ...poChange }, "100.00", "2026-02-01");
  it("reconciles supplier and freight credits and holds everything else", () => {
    expect(run()).toMatchObject({ supplierCredit: "100.00", freightCredit: "0.00", freightAccountId: null });
    expect(() => run(accountChange(8, { active: false }))).toThrow("Unique original Purchases");
    expect(() => run(entryChange(1, { supplierId: 6 }))).toThrow("credit split do not reconcile");
    expect(() => run(entryChange(0, { ledgerAccountId: 9 }))).toThrow("credit split do not reconcile");
    expect(() => run(undefined, { freightPaidBy: "broker" })).toThrow("Unsupported freight payer");
    expect(() => run(undefined, { freightOwnAccountId: 9 })).toThrow("Unsupported freight payer");
    expect(() => run(voucherChange(3, { totalAmount: "99" }))).toThrow("mismatched");
    const parentPaid = { freightPaidBy: "parent", freight: "20", freightParentAccountId: 9 };
    const split = [
      line(PARENT, 3, ledger(8), "100", "0"),
      line(PARENT, 3, supplier, "0", "80"),
      line(PARENT, 3, ledger(9), "0", "19"),
    ];
    expect(() => run(() => ({ entries: split }), parentPaid)).toThrow("credit split do not reconcile");
  });
});
