/** Refusals and fallbacks the accounting services decide without the database. */
import { describe, expect, it } from "vitest";

import type { voucherEntries } from "../shared/schema";
import { loadVoucherPreviewBookBalances } from "../server/services/accounting/balances/loadVoucherPreviewBookBalances";
import { recordFreightStatementHandoverTx } from "../server/services/accounting/accountMigration/statementHandoverFreight";
import { collectCustomerLedgerPairs } from "../server/services/accounting/customerLinkedLedgerValidation";
import { loadVoucherWithEntries } from "../server/services/accounting/database-posting-dependencies/databasePostingDependenciesHelpers";
import { buildFactoryDaybookPosting } from "../server/services/accounting/daybookConvergence";
import { balanceMoney } from "../server/services/accounting/golden-coast-hadi-transfer/parseGoldenCoastTransferInput";
import { buildGoldenCoastFreshStartExcelFundingPosting } from "../server/services/accounting/golden-coast-container-offload/goldenCoastContainerOffload";
import { planGoldenCoastPhase6SpecialLocationDeduction } from "../server/services/accounting/golden-coast/goldenCoastSpecialLocationDeduction";
import { applyPhase3InventoryMovement } from "../server/services/accounting/inventoryValuation";
import { validateManualVoucherEntryAmounts } from "../server/services/accounting/manualVoucherEntryValidation";
import { computePaymentReceiptVoucherTotals } from "../server/services/accounting/payment-receipt-voucher-posting/computePaymentReceiptVoucherTotals";
import { allocatePayrollAccountingAmounts } from "../server/services/accounting/payrollAccountingAmounts";
import { inventoryMovementVoucherNumber } from "../server/services/accounting/perpetualInventory/inventoryMovementJournal";
import { relievedValue } from "../server/services/accounting/perpetualInventory/saleCogs";
import { dualCurrencyFields } from "../server/services/accounting/voucher/dualCurrencyFields";
import { ledgerExactMirrorLine } from "../server/services/accounting/voucher/voucherCorrectionLedgerMirror";
import { standardDebit } from "../server/services/containers/accounting/syncVoucherEntries";
import { MoneyDecimal } from "../server/lib/money";
import { transactionOver } from "./helpers/fakeClientTransaction";

type Entry = typeof voucherEntries.$inferSelect;
type FundingInput = Parameters<typeof buildGoldenCoastFreshStartExcelFundingPosting>[0];
type DeductionInput = Parameters<typeof planGoldenCoastPhase6SpecialLocationDeduction>[0];
type HandoverInput = Parameters<typeof recordFreightStatementHandoverTx>[1];
type PaymentInput = Parameters<typeof computePaymentReceiptVoucherTotals>[0];
const entry = (over: Partial<Entry>) => ({ id: 7, ledgerAccountId: 3, narration: null, ...over }) as Entry;

describe("an input a posting cannot use is refused with its reason", () => {
  it.each<[string, () => unknown]>([
    [
      "gcSalesCashDebitBalanceUsd has unsupported precision",
      () => balanceMoney("1.1234567", "gcSalesCashDebitBalanceUsd"),
    ],
    [
      "invoiceTotalUsd must be positive with at most two decimals",
      () =>
        buildGoldenCoastFreshStartExcelFundingPosting({
          container: { companyId: 1 },
          invoiceTotalUsd: "10.001",
        } as FundingInput),
    ],
    [
      "deductionPerQtyUsd must be numeric",
      () =>
        planGoldenCoastPhase6SpecialLocationDeduction({
          salePlan: { companyId: 1, locationId: 2, totalQty: "3", revenueUsd: "30" },
          deductionPerQtyUsd: JSON.parse("null"),
        } as DeductionInput),
    ],
    [
      "Customer linked-ledger IDs must be positive integers",
      () => collectCustomerLedgerPairs([{ customerId: 0, ledgerAccountId: 5 }]),
    ],
    [
      "Entry 1 has an invalid debitAmount",
      () => validateManualVoucherEntryAmounts([{ debitAmount: true, creditAmount: "1" }], { optional: true }),
    ],
    [
      "Payroll net salary and advances must not be negative",
      () => allocatePayrollAccountingAmounts({ netSalary: "-1", advances: "0", bonus: "0" }),
    ],
    [
      "Invalid voucher totalAmount: ten",
      () =>
        buildFactoryDaybookPosting({
          companyId: 1,
          voucher: { voucherType: "Payment", totalAmount: "ten" } as Parameters<
            typeof buildFactoryDaybookPosting
          >[0]["voucher"],
        }),
    ],
  ])("%s", (message, act) => {
    expect(act).toThrow(message);
  });

  it("a stock movement journal needs a company, a source type and a source id", () => {
    const source = { companyId: 4, sourceType: "merge", sourceId: 9 };
    expect(inventoryMovementVoucherNumber(source)).toBe("INV-MOVE-4-merge-9");
    expect(() => inventoryMovementVoucherNumber({ ...source, companyId: 0 })).toThrow();
    expect(() => inventoryMovementVoucherNumber({ ...source, sourceId: "a b" })).toThrow();
  });

  it("a repeated request whose stored voucher is gone is reported as damaged, not posted again", async () => {
    const tx = await transactionOver(() => ({ rows: [] }));
    const load = (voucherId: number) => loadVoucherWithEntries({ tx, companyId: 1, voucherId, idempotencyKey: "k" });
    await expect(load(0)).rejects.toMatchObject({
      code: "POSTING_IDEMPOTENCY_CORRUPT",
      message: "Idempotency marker k has no valid voucher reference",
    });
    await expect(load(5)).rejects.toMatchObject({
      code: "POSTING_IDEMPOTENCY_CORRUPT",
      message: expect.stringContaining("references a missing voucher"),
    });
  });

  it("a freight creditor of the parent that is not a liability is not handed over", async () => {
    const statements: string[] = [];
    const tx = await transactionOver((text) => {
      statements.push(text);
      return { rows: [] };
    });
    const input = { data: { original: { accountType: "Cash" } } } as HandoverInput;
    await expect(recordFreightStatementHandoverTx(tx, input)).rejects.toThrow(
      "A parent freight creditor must be a liability account."
    );
    expect(statements).toEqual([]);
  });
});

describe("values worked out without a full record", () => {
  it("a zero stock movement keeps quantity, rate and value", () => {
    const state = { quantity: new MoneyDecimal(5), averageRate: new MoneyDecimal(2), totalValue: new MoneyDecimal(10) };
    const after = applyPhase3InventoryMovement(state, { quantityDelta: 0, unitCost: 99 });
    expect([after.quantity.toNumber(), after.averageRate.toNumber(), after.totalValue.toNumber()]).toEqual([5, 2, 10]);
  });

  it("the value a sale relieved is the fall of the row's value when no exact move is recorded", () => {
    const row = { previousTotalValue: 100.555, newTotalValue: 40 };
    expect(relievedValue(row).toString()).toBe("60.56");
    expect(relievedValue({ ...row, valueDelta: "-61" }).toString()).toBe("61");
  });

  it("an empty dollar line stores no currency amounts; a foreign line without a rate is refused", () => {
    const line = { debitAmount: "10", creditAmount: "0" };
    expect(dualCurrencyFields({ debitAmount: "0", creditAmount: "0" }, "USD", null)).toEqual({});
    expect(() => dualCurrencyFields(line, "CFA", null)).toThrow(
      expect.objectContaining({ code: "POSTING_EXCHANGE_RATE_REQUIRED" })
    );
  });

  it("the mirror of an old line without currency fields swaps nothing but its own amounts", () => {
    const mirrored = ledgerExactMirrorLine({ ledgerAccountId: 3, debitAmount: "12.5", creditAmount: "0" });
    expect(mirrored).toMatchObject({ ledgerAccountId: 3 });
    expect([Number(mirrored.debitAmount), Number(mirrored.creditAmount)]).toEqual([12.5, 0]);
  });

  it("an empty container line is a debit only when it names a purchase and no supplier", () => {
    const empty = { debitAmount: "0", creditAmount: "0" };
    expect(standardDebit(entry({ ...empty, narration: "Purchases CNT-1" }))).toBe(true);
    expect(standardDebit(entry({ ...empty, narration: "Freight" }))).toBe(false);
    expect(standardDebit(entry({ ...empty, narration: "Purchases", supplierId: 4 }))).toBe(false);
  });

  it("a preview line without an account has no balance", async () => {
    expect(await loadVoucherPreviewBookBalances(1, "Journal", [{ id: 1, debitAmount: "5" }])).toEqual({
      cashAccountBalance: "",
      entryBalances: {},
      poSupplierBalance: null,
    });
  });

  it("a payment line on a fixed asset is posted on that asset, an unknown kind on nothing", async () => {
    const tx = await transactionOver(() => ({ rows: [] }));
    const input = { companyId: 1, voucherType: "Payment", currency: "USD", exchangeRate: null, entries: [] };
    const { buildAccountField } = computePaymentReceiptVoucherTotals(
      input as Partial<PaymentInput> as PaymentInput,
      tx
    );
    expect(await buildAccountField("fixedAsset", 8)).toEqual({ fixedAssetId: 8 });
    expect(await buildAccountField("unknown", 8)).toEqual({});
  });
});
