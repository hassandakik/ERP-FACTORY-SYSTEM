import { describe, expect, it } from "vitest";
import { buildFxCorrectionPreview } from "../server/services/accounting/fx-revaluation-correction/buildFxCorrectionPreview";
import { FX_REVALUATION_RATE_CONVENTION } from "../server/services/accounting/fxRevaluationPosting";
import {
  assessManualFxCorrection,
  type FxRepairAuditLine,
  type FxRepairAuditVoucher,
} from "../server/services/accounting/manual-fx-correction-verification/manualFxCorrectionAudit";
import { fxAccount, fxValuation } from "./helpers/fxValuationFixture";

type Input = Parameters<typeof buildFxCorrectionPreview>[0];
type OriginalEntry = Input["originalEntries"][number];

const entry = (over: Partial<OriginalEntry> = {}): OriginalEntry => {
  const row: Partial<OriginalEntry> = {
    ledger_account_id: 10,
    bank_account_id: null,
    customer_id: null,
    base_debit_amount: "0",
    base_credit_amount: "12.50",
    transaction_currency: "CFA",
    historical_exchange_rate: "612",
    rate_convention: FX_REVALUATION_RATE_CONVENTION,
    narration: null,
    ...over,
  };
  return row as OriginalEntry;
};

const source: Partial<Input["source"]> = { voucher_number: "FX-7", total_amount: "12.5" };
const input = (over: Partial<Input> = {}): Input => ({
  valuation: fxValuation([fxAccount("ledger", 10, "100", "90")]),
  blockers: [],
  rates: new Map([
    ["CFA", { currency: "CFA", rate: "612", direction: "FOREIGN_PER_USD", effectiveDate: "2026-10-27" }],
  ]),
  targetDate: "2026-10-27",
  source: source as Input["source"],
  originalDate: "2026-10-27",
  reversalDate: "2026-10-28",
  originalEntries: [entry()],
  today: "2026-11-01",
  ...over,
});

describe("correcting the amounts of an FX revaluation on its own date", () => {
  it("replaces one account's amount and derives the voucher total again", () => {
    const { preview, entries } = buildFxCorrectionPreview(
      input({
        valuation: fxValuation([
          fxAccount("ledger", 10, "100", "90"),
          fxAccount("bank", 5, "10", "9", { manualFxBookOverride: true }),
        ]),
      }),
      [{ accountKind: "ledger", accountId: 10, adjustmentUsd: "8" }],
      7
    );
    expect(preview).toMatchObject({
      status: "ready",
      originalUsdTotal: "12.50",
      correctedUsdTotal: "8.00",
      netGainUsd: "8.00",
      bookOverrideKeys: ["bank:5", "ledger:10"],
      lines: [{ adjustmentUsd: "8.00", automaticAdjustmentUsd: "-12.50", manuallyOverridden: true }],
    });
    expect(preview.previewKey).toMatch(/^[0-9a-f]{64}$/);
    expect(entries).toMatchObject([
      {
        ledgerAccountId: 10,
        debitAmount: "8.00",
        creditAmount: "0",
        narration: expect.stringContaining("Manual USD FX"),
      },
    ]);
  });

  it("refuses to post nothing at all", () => {
    const { preview, entries } = buildFxCorrectionPreview(
      input(),
      [{ accountKind: "ledger", accountId: 10, adjustmentUsd: "0" }],
      7
    );
    expect(entries).toEqual([]);
    expect(preview).toMatchObject({
      status: "blocked",
      previewKey: null,
      blockers: ["At least one nonzero USD adjustment is required."],
    });
  });

  it.each([
    [{ accountId: 11, adjustmentUsd: "1" }, "Only one adjustment per verified original FX account may be edited."],
    [
      { accountId: 10, adjustmentUsd: "1.234" },
      "Each USD adjustment must be a signed amount with no more than two decimal places.",
    ],
  ])("answers 400 for the edit %o", (edit, message) => {
    expect(() => buildFxCorrectionPreview(input(), [{ accountKind: "ledger", ...edit }], 7)).toThrow(
      expect.objectContaining({ name: "FxCorrectionError", status: 400, message })
    );
  });

  const unknown = "Cannot verify original FX account ";
  it.each([
    ["an account that is not valued", entry({ ledger_account_id: 99 }), unknown + "ledger:99"],
    ["a bank that is not valued", entry({ ledger_account_id: null, bank_account_id: 4 }), unknown + "bank:4"],
    ["a customer booked on another ledger", entry({ customer_id: 3 }), unknown + "customer:3"],
    [
      "a missing posted amount",
      entry({ base_debit_amount: null }),
      "An original FX line is missing its posted USD or currency amounts.",
    ],
    [
      "a missing currency",
      entry({ transaction_currency: null }),
      "An original FX line is missing its posted USD or currency amounts.",
    ],
    [
      "an amount on both sides",
      entry({ base_debit_amount: "3" }),
      "An original FX line has invalid posted USD amounts.",
    ],
    [
      "a fraction of a cent",
      entry({ base_credit_amount: "1.005" }),
      "An original FX line has invalid posted USD amounts.",
    ],
  ])("blocks %s", (_label, original, blocker) => {
    const valuation = fxValuation([
      fxAccount("ledger", 10, "100", "90"),
      fxAccount("customer", 3, "10", "9", { linkedLedgerId: 44 }),
    ]);
    const { preview } = buildFxCorrectionPreview(input({ valuation, originalEntries: [original] }), [], 7);
    expect(preview.status).toBe("blocked");
    expect(preview.blockers).toContain(blocker);
    expect(preview.blockers).toContain("No eligible historical FX adjustment was found on the selected date.");
  });

  it("blocks a deleted account and the same account twice, and ignores the counter line", () => {
    const deleted = fxValuation([fxAccount("ledger", 10, "100", "90", { deleted: true })]);
    expect(buildFxCorrectionPreview(input({ valuation: deleted }), [], 7).preview.blockers).toContain(
      unknown + "ledger:10"
    );
    const twice = [entry(), entry(), entry({ rate_convention: "IDENTITY", ledger_account_id: 1 })];
    const { preview } = buildFxCorrectionPreview(input({ originalEntries: twice }), [], 7);
    expect(preview.lines).toHaveLength(1);
    expect(preview.blockers).toEqual([unknown + "ledger:10"]);
  });
});

describe("moving an FX revaluation to another date", () => {
  it("revalues every open foreign balance at that date's rate", () => {
    const valuation = fxValuation([
      fxAccount("ledger", 10, "100", "90"),
      fxAccount("bank", 5, "20", "26.5", { nativeBalancesByCurrency: { USD: "5", CFA: "10", ZMW: "500" } }),
      fxAccount("customer", 3, "10", "11", { linkedLedgerId: 44 }),
      fxAccount("customer", 4, "10", "12"),
      fxAccount("ledger", 11, "100", "100"),
      fxAccount("ledger", 12, "100", "90", { nativeBalancesByCurrency: { USD: "100" } }),
      fxAccount("ledger", 13, "100", "90", { deleted: true }),
      fxAccount("ledger", 14, "100", "90", { eligibility: "needs_review" }),
    ]);
    const rates: Input["rates"] = new Map([
      ["CFA", { currency: "CFA", rate: "612", direction: "FOREIGN_PER_USD", effectiveDate: "2026-10-20" }],
      ["ZMW", { currency: "ZMW", rate: "0.05", direction: "USD_PER_FOREIGN", effectiveDate: "2026-10-20" }],
    ]);
    const { preview, entries } = buildFxCorrectionPreview(input({ valuation, rates, targetDate: "2026-10-20" }), [], 7);
    expect(preview).toMatchObject({
      status: "ready",
      bookOverrideKeys: [],
      correctedUsdTotal: "10.00",
      netGainUsd: "-0.50",
    });
    expect(entries).toMatchObject([
      { ledgerAccountId: 10, creditAmount: "10.00", debitAmount: "0" },
      { bankAccountId: 5, debitAmount: "6.50", transactionCurrency: "ZMW", historicalExchangeRate: "20.0000000000" },
      { customerId: 3, ledgerAccountId: 44, debitAmount: "1.00" },
      { customerId: 4, debitAmount: "2.00" },
    ]);
    expect(entries[3]).not.toHaveProperty("ledgerAccountId");
  });

  it("blocks an unverified balance and a missing rate", () => {
    const valuation = fxValuation([
      fxAccount("ledger", 10, "100", "90", { provisional: true }),
      fxAccount("ledger", 11, "100", "90", { nativeBalancesByCurrency: { EUR: "80" } }),
    ]);
    const { preview } = buildFxCorrectionPreview(input({ valuation, targetDate: "2026-10-20" }), [], 7);
    expect(preview.blockers).toEqual([
      "Cannot verify historical monetary balance for Account 10",
      "Historic rate missing for EUR on 2026-10-20",
      "At least one nonzero USD adjustment is required.",
      "No eligible historical FX adjustment was found on the selected date.",
    ]);
  });
});

describe("checking a manual FX repair", () => {
  const line = (over: Partial<FxRepairAuditLine>): FxRepairAuditLine => ({
    voucherId: 1,
    lineId: 1,
    ledgerId: null,
    bankId: null,
    customerId: null,
    debitUsd: "0",
    creditUsd: "0",
    currency: "USD",
    nativeDebit: null,
    nativeCredit: null,
    rateConvention: "IDENTITY",
    accountCode: null,
    accountName: null,
    accountType: null,
    ...over,
  });
  const voucher = (over: Partial<FxRepairAuditVoucher>): FxRepairAuditVoucher => ({
    id: 1,
    voucherNumber: "JV-1",
    sourceType: "manual-journal",
    reversalOfVoucherId: null,
    deleted: false,
    optional: false,
    lines: [],
    ...over,
  });
  const counter = (over: Partial<FxRepairAuditLine> = {}) =>
    line({ ledgerId: 9, accountCode: "FX-REVALUATION", accountType: "Indirect Expense", debitUsd: "30", ...over });
  const original = voucher({
    lines: [counter(), line({ bankId: 5, creditUsd: "20" }), line({ customerId: 3, ledgerId: 44, creditUsd: "10" })],
  });
  const reversal = voucher({
    id: 2,
    sourceType: "voucher-reversal",
    reversalOfVoucherId: 1,
    lines: [
      counter({ debitUsd: "0", creditUsd: "30" }),
      line({ bankId: 5, debitUsd: "20" }),
      line({ customerId: 3, ledgerId: 44, debitUsd: "10" }),
    ],
  });
  const baseOnly = { currency: "CFA", rateConvention: "BASE_ONLY_REVALUATION" };
  const repair = (over: Partial<FxRepairAuditVoucher> = {}) =>
    voucher({
      id: 3,
      sourceType: "fx-unrealized-revaluation",
      lines: [
        counter(),
        line({ ...baseOnly, bankId: 5, creditUsd: "20" }),
        line({ ...baseOnly, customerId: 3, ledgerId: 44, creditUsd: "10" }),
      ],
      ...over,
    });
  const balance = (accountKey: string, over = {}) => ({
    accountKey,
    bookClosingUsd: "50.00",
    currentTranslatedUsd: "50.001",
    nativeBalancesByCurrency: { CFA: "30600", USD: "1" },
    provisional: false,
    ...over,
  });
  const assess = (over: Partial<Parameters<typeof assessManualFxCorrection>[0]> = {}) =>
    assessManualFxCorrection({
      originalVoucherId: 1,
      original,
      reversals: [reversal],
      automaticFxVouchers: [repair()],
      balances: [balance("bank:5"), balance("customer:3")],
      ...over,
    });

  it("verifies the reversed voucher, the new journal and the closing balances together", () => {
    expect(assess()).toMatchObject({
      status: "verified",
      blockers: [],
      reversalVoucherId: 2,
      replacementVoucherId: 3,
      originalFxLossUsd: "30.00",
      matchedAccountAdjustmentsUsd: { "bank:5": "-20.00", "customer:3": "-10.00" },
      untouchedNativeForeignBalances: { "bank:5": { CFA: "30600" }, "customer:3": { CFA: "30600" } },
    });
  });

  it.each([
    ["a missing original", { original: null }, "ORIGINAL_VOUCHER_NOT_FOUND"],
    ["a deleted original", { original: { ...original, deleted: true } }, "ORIGINAL_VOUCHER_NOT_POSTED_MANUAL"],
    ["two reversals", { reversals: [reversal, { ...reversal, id: 4 }] }, "MULTIPLE_ACTIVE_REVERSALS"],
    [
      "a partial reversal",
      { reversals: [{ ...reversal, lines: reversal.lines.slice(1) }] },
      "REVERSAL_DOES_NOT_EXACTLY_CANCEL_ORIGINAL",
    ],
    ["two matching journals", { automaticFxVouchers: [repair(), repair({ id: 4 })] }, "DUPLICATE_MATCHING_FX_JOURNALS"],
    [
      "a journal older than the reversal",
      { automaticFxVouchers: [repair({ id: 1 })] },
      "EXISTING_UNRECONCILED_FX_JOURNAL",
    ],
    ["no closing balance", { balances: [balance("bank:5")] }, "ACCOUNT_VALUATION_UNRESOLVED:customer:3"],
    [
      "a closing balance off the current rate",
      { balances: [balance("bank:5", { bookClosingUsd: "49" }), balance("customer:3")] },
      "CLOSING_TRANSLATION_MISMATCH:bank:5",
    ],
    [
      "no foreign balance left",
      { balances: [balance("bank:5", { nativeBalancesByCurrency: { USD: "1" } }), balance("customer:3")] },
      "FOREIGN_BALANCE_MISSING:bank:5",
    ],
  ])("blocks %s", (_label, over, blocker) => {
    const result = assess(over);
    expect(result.status).toBe("blocked");
    expect(result.blockers).toContain(blocker);
  });

  it.each([
    ["nothing reversed yet", { reversals: [] }, "reverse_original"],
    ["reversed and no journal", { automaticFxVouchers: [] }, "post_base_only"],
  ])("names the next step with %s", (_label, over, status) => {
    expect(assess(over)).toMatchObject({ status, blockers: [] });
  });

  it("asks to reclassify a counter account that is not an indirect expense", () => {
    const wrongType = { ...original, lines: [counter({ accountType: "Expense" }), ...original.lines.slice(1)] };
    expect(assess({ original: wrongType })).toMatchObject({
      status: "reclassify_fx_account",
      blockers: ["FX_COUNTER_TYPE_NOT_INDIRECT_EXPENSE"],
    });
  });

  it("refuses an original with two counters, no monetary line or an unbalanced total", () => {
    const { blockers } = assess({ original: { ...original, lines: [counter(), counter()] } });
    expect(blockers).toEqual(["ORIGINAL_FX_COUNTER_AMBIGUOUS", "ORIGINAL_FX_MOVEMENTS_MISSING"]);
    const cash = line({ ledgerId: 7, accountType: "Cash", creditUsd: "1" });
    expect(assess({ original: { ...original, lines: [counter(), cash] } }).blockers).toEqual([
      "ORIGINAL_FX_VOUCHER_NOT_BALANCED",
    ]);
  });
});
