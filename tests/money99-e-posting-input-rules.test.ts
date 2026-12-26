/** What a posting, a stock reversal or a payroll allocation refuses before it writes anything. Pure functions. */
import { describe, expect, it, vi } from "vitest";

import { MoneyDecimal } from "../server/lib/money";
import { buildCompanyTransferPostingRequest } from "../server/services/accounting/companyTransferPosting";
import { buildContainerSalePostingRequest } from "../server/services/accounting/containerSalePosting";
import {
  buildErpVoucherEntries,
  erpPostingSource,
  postErpVoucherTx,
  type ErpVoucherPostingInput,
} from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { buildGoldenCoastPhase1PostingBatch } from "../server/services/accounting/golden-coast/goldenCoastPostingBatch";
import { allocateVoucherNumberTx } from "../server/services/accounting/voucher/voucherNumbering";
import {
  checkCharges,
  checkInventory,
} from "../server/services/factory/post-offload-reconciliation/offloadReconciliationChecks";
import {
  blockerForProposal,
  buildRepairBlockerIndex,
  type RepairCheck,
} from "../server/services/inventory/historical-sales-cost-repair-loaders/historicalSalesCostRepairTypes";
import { buildExactStockMovementReversal } from "../server/services/inventory/stockMovementReversal";
import { planAdvanceAllocation } from "../server/services/payroll/closedAdvanceDeductionCorrection";
import { transactionOver } from "./helpers/fakeClientTransaction";

const coded = (code: string, message: string | RegExp) =>
  expect.objectContaining({
    code,
    message: typeof message === "string" ? message : expect.stringMatching(message),
  });

describe("an ERP voucher", () => {
  const voucher = (over: Partial<ErpVoucherPostingInput>): ErpVoucherPostingInput => ({
    companyId: 1,
    voucherType: "Journal",
    voucherDate: "2026-12-15",
    lines: [],
    source: { type: "test", id: 1 },
    ...over,
  });

  it("needs a source, and no line may carry a negative amount", () => {
    expect(erpPostingSource({ type: " rent ", id: 5, revision: 2 })).toEqual({
      sourceType: "rent",
      sourceId: "5:2",
      idempotencyKey: "rent:5:2",
    });
    for (const source of [
      { type: "", id: 5 },
      { type: "rent", id: " " },
    ])
      expect(() => erpPostingSource(source)).toThrow(
        coded("POSTING_SOURCE_REQUIRED", "A posting source type and id are required")
      );
    expect(() =>
      buildErpVoucherEntries([
        { ledgerAccountId: 1, debit: 5 },
        { ledgerAccountId: 2, credit: -5 },
      ])
    ).toThrow(coded("POSTING_AMOUNT_INVALID", "Line 2 has a negative amount"));
  });

  it("is refused without a statement when it is a second HADI rent expense or lacks its native amounts", async () => {
    const answer = vi.fn(() => ({ rows: [] }));
    const tx = await transactionOver(answer);
    await expect(
      postErpVoucherTx(
        tx,
        voucher({
          lines: [
            { ledgerAccountId: 1007, debit: "300" },
            { ledgerAccountId: 867, credit: "300" },
          ],
        })
      )
    ).rejects.toThrow(coded("HADI_LINKED_RENT_DUPLICATE_EXPENSE_BLOCKED", /Reconcile the original rent accrual first/));
    await expect(
      postErpVoucherTx(
        tx,
        voucher({
          companyId: 2,
          currency: "zmw",
          lines: [
            { ledgerAccountId: 5, debit: "300" },
            { ledgerAccountId: 6, credit: "300" },
          ],
        })
      )
    ).rejects.toThrow(
      coded("POSTING_TRANSACTION_AMOUNT_REQUIRED", "A ZMW voucher needs each line's ZMW amount and rate")
    );
    expect(answer).not.toHaveBeenCalled();
  });
});

describe("a company transfer and a container sale", () => {
  const transfer = {
    companyId: 1,
    voucherNumber: "PY-1",
    voucherType: "Payment" as const,
    voucherDate: "2026-06-15",
    amount: "50",
    debitLedgerAccountId: 3,
    creditLedgerAccountId: 4,
    clientRequestId: "transfer-request-0001",
    sourceType: "simple-company-transfer" as const,
    sourceSide: "from" as const,
  };
  const sale = {
    companyId: 1,
    containerId: 9,
    voucherNumber: "SV-1",
    voucherDate: "2026-06-15",
    totalAmount: "50",
    customerLedgerAccountId: 3,
    commissionAccountId: 4,
  };

  it("accept a positive amount between two accounts", () => {
    expect(buildCompanyTransferPostingRequest(transfer).amount).toBe("50");
    expect(buildContainerSalePostingRequest(sale).amount).toBe("50");
  });

  it.each([
    [{ debitLedgerAccountId: 0 }, "POSTING_TARGET_ID_INVALID", /must be a positive integer/],
    [{ amount: "fifty" }, "POSTING_AMOUNT_INVALID", /^Transfer amount is invalid$/],
    [{ amount: "0" }, "POSTING_AMOUNT_INVALID", /^Transfer amount must be positive$/],
  ])("a transfer with %j is refused", (over, code, message) => {
    expect(() => buildCompanyTransferPostingRequest({ ...transfer, ...over })).toThrow(coded(code, message));
  });

  it("a transfer in a third currency is refused, whatever the caller sends", () => {
    const sent: typeof transfer = JSON.parse(JSON.stringify({ ...transfer, transactionCurrency: "EUR" }));
    expect(() => buildCompanyTransferPostingRequest(sent)).toThrow("Unsupported transfer currency");
  });

  it.each([
    [{ customerLedgerAccountId: 1.5 }, "POSTING_TARGET_ID_INVALID", /^customerLedgerAccountId must be/],
    [{ totalAmount: "-" }, "POSTING_AMOUNT_INVALID", /^Container sale amount is invalid$/],
    [{ totalAmount: -1 }, "POSTING_AMOUNT_INVALID", /^Container sale amount must be positive$/],
    [{ commissionAccountId: 3 }, "POSTING_TARGET_INVALID", /accounts must be different/],
  ])("a container sale with %j is refused", (over, code, message) => {
    expect(() => buildContainerSalePostingRequest({ ...sale, ...over })).toThrow(coded(code, message));
  });
});

describe("a voucher number", () => {
  const input = { companyId: 7, voucherType: "Journal", voucherDate: "2026-06-15" };

  it("needs a company, a date and a type", async () => {
    const answer = vi.fn(() => ({ rows: [] }));
    const tx = await transactionOver(answer);
    const refused = async (over: Partial<typeof input>, message: string) =>
      expect(allocateVoucherNumberTx(tx, { ...input, ...over })).rejects.toThrow(
        coded("VOUCHER_NUMBER_INPUT_INVALID", message)
      );
    await refused({ companyId: 0 }, "A valid companyId is required to number a voucher");
    await refused({ voucherDate: "15/06/2026" }, "A voucher date (YYYY-MM-DD) is required to number a voucher");
    await refused({ voucherType: " " }, "A voucher type is required to number a voucher");
    expect(answer).not.toHaveBeenCalled();
  });

  it("is not guessed when ten thousand numbers in a row are already used", async () => {
    let written = 0;
    const tx = await transactionOver((text) => {
      if (/SELECT last_value/.test(text)) return { rows: [{ last_value: "4" }] };
      if (/AS taken/.test(text)) return { rows: [{ taken: 1 }] };
      written += 1;
      return { rows: [] };
    });
    await expect(allocateVoucherNumberTx(tx, input)).rejects.toThrow(
      coded("VOUCHER_NUMBER_EXHAUSTED", /after 10000 existing numbers in .*-7-2026/)
    );
    expect(written).toBe(0);
  });
});

it("a stock reversal needs a valid original movement and a full source", () => {
  const original = {
    id: 901,
    companyId: 12,
    stockItemId: 44,
    locationId: 8,
    quantityDelta: "-5.5",
    unitCost: "2.25",
    movementKind: "transfer" as const,
    sourceType: "stock-transfer",
    sourceId: "77",
    reversalOfMovementId: null,
  };
  const source = { sourceType: "stock-transfer-reversal", sourceId: "77", idempotencyKey: "r:77" };
  const reverse = (over: Partial<typeof original>, occurredAt = "2026-06-15T10:00:00Z") =>
    buildExactStockMovementReversal({ original: { ...original, ...over }, occurredAt, source });
  expect(() => reverse({})).not.toThrow();
  expect(() => reverse({ stockItemId: 0 })).toThrow(
    coded("STOCK_REVERSAL_ORIGINAL_INVALID", "original.stockItemId must be a positive integer")
  );
  expect(() => reverse({}, " ")).toThrow(coded("STOCK_REVERSAL_INPUT_REQUIRED", "occurredAt is required"));
  expect(() => reverse({ quantityDelta: "Infinity" })).toThrow(
    coded("STOCK_REVERSAL_ORIGINAL_INVALID", "original.quantityDelta is invalid")
  );
  expect(() => reverse({ unitCost: "-1" })).toThrow(
    coded("STOCK_REVERSAL_ORIGINAL_INVALID", "original.unitCost must be non-negative")
  );
});

describe("a corrected salary deduction", () => {
  const money = (value: string) => new MoneyDecimal(value);
  const plan = (after: string, current: [number, string][], over = {}) =>
    [
      ...planAdvanceAllocation({
        current: new Map(current.map(([id, amount]) => [id, money(amount)])),
        after: money(after),
        openAdvances: [],
        ...over,
      }),
    ].map(([id, amount]) => [id, amount.toFixed(2)]);

  it("adds to the one open advance, or follows the allocation the user chose", () => {
    const openAdvances = [
      { id: 1, open: money("20") },
      { id: 2, open: money("0") },
    ];
    expect(plan("50", [[1, "30"]], { openAdvances })).toEqual([[1, "50.00"]]);
    const explicit = [{ salaryAdvanceId: 2, amount: "40.00" }];
    expect(plan("40", [[1, "30"]], { explicit })).toEqual([
      [2, "40.00"],
      [1, "0.00"],
    ]);
  });

  it("is not spread by guesswork", () => {
    const twice = [1, 1].map((salaryAdvanceId) => ({ salaryAdvanceId, amount: "20.00" }));
    expect(() => plan("40", [], { explicit: twice })).toThrow("Choose each salary advance once.");
    expect(() => plan("50", [], { explicit: [{ salaryAdvanceId: 1, amount: "20.00" }] })).toThrow(
      "Advance allocations must add up to the corrected deduction."
    );
    const split: [number, string][] = [
      [1, "30"],
      [2, "10"],
    ];
    expect(() => plan("20", split)).toThrow("This deduction was split across several advances");
  });
});

it("a post-offload check without a stock row, a replay result or a charge says so", () => {
  const inventory: string[] = [];
  const accounting: string[] = [];
  checkInventory(0, inventory, { id: 1, rate_per_kg_usd: "2" }, { rows: [], rowCount: 0 }, null);
  checkCharges(0, accounting);
  expect(inventory).toEqual([
    "container has no linked raw-stock row",
    "historical replay result is missing from the post-offload response",
  ]);
  expect(accounting).toEqual(["container has no post-offload charge rows to reconcile"]);
});

it("an item-wide block holds every location of the item, a legacy one only legacy evidence", () => {
  const block = (stockItemId: number, code: string): RepairCheck => ({
    companyId: 3,
    locationId: null,
    stockItemId,
    code,
    status: "block",
  });
  const index = buildRepairBlockerIndex([block(10, "NEGATIVE_STOCK"), block(11, "LEGACY_PROOF_MISSING")]);
  const held = (stockItemId: number, evidence: "legacy" | "canonical") =>
    blockerForProposal(index, { salesItemId: 1, companyId: 3, locationId: 4, stockItemId, evidence })?.code;
  expect(held(10, "canonical")).toBe("NEGATIVE_STOCK");
  expect(held(11, "legacy")).toBe("LEGACY_PROOF_MISSING");
  expect(held(11, "canonical")).toBeUndefined();
  expect(held(12, "legacy")).toBeUndefined();
});

it("a Golden Coast event other than a sale posts one primary voucher", () => {
  const batch = buildGoldenCoastPhase1PostingBatch({
    companyId: 7,
    clientRequestId: "gc-req-0001",
    voucherNumber: "GC-1",
    voucherDate: "2026-06-15",
    exchangeRate: null,
    event: {
      type: "partner_cash_contribution",
      partnerName: "Partner",
      amountUsd: "100",
      cashAccount: { kind: "ledger", id: 1 },
      partnerCapitalAccount: { kind: "ledger", id: 3 },
    },
  });
  expect(batch.postings.map((posting) => posting.role)).toEqual(["primary"]);
  expect(
    batch.postings[0].request.entries.map((e) => [e.ledgerAccountId, Number(e.debitAmount), Number(e.creditAmount)])
  ).toEqual([
    [1, 100, 0],
    [3, 0, 100],
  ]);
});
