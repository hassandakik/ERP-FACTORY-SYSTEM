/**
 * Applying an Admin FX date correction
 * (applyFxCorrection in server/services/accounting/fx-revaluation-correction/fxRevaluationCorrection.ts).
 *
 * Same seams as tests/fx-revaluation-correction.test.ts: the database, the
 * valuation and the posting/audit services are mocked so each refusal can be
 * checked to stop before anything is reversed, posted or audited, and the
 * replacement journal's gain/loss line can be checked exactly.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  execute: vi.fn(),
  txExecute: vi.fn(),
  getValuation: vi.fn(),
  closedThrough: vi.fn(),
  businessDate: vi.fn(),
  reverse: vi.fn(),
  post: vi.fn(),
  systemAccounts: vi.fn(),
  audit: vi.fn(),
}));
vi.mock("../server/db", () => ({
  db: {
    execute: mocks.execute,
    transaction: (run: (tx: object) => Promise<unknown>) => run({ execute: mocks.txExecute }),
  },
}));
vi.mock("../server/services/accounting/monetary-fx/monetaryFxValuationService", () => ({
  getMonetaryFxValuation: mocks.getValuation,
}));
vi.mock("../server/services/accounting/companyBusinessDate", () => ({ companyBusinessDate: mocks.businessDate }));
vi.mock("../server/services/accounting/voucherCorrection", () => ({
  companyClosedThroughTx: mocks.closedThrough,
  reverseVoucherTx: mocks.reverse,
}));
vi.mock("../server/services/accounting/database-posting-dependencies/databasePostingDependencies", () => ({
  createDatabasePostingDependencies: vi.fn(),
}));
vi.mock("../server/services/accounting/erp-voucher-posting/erpVoucherPosting", () => ({ postErpEntriesTx: mocks.post }));
vi.mock("../server/services/accounting/system-accounts/systemAccounts", () => ({ ensureSystemAccounts: mocks.systemAccounts }));
vi.mock("../server/services/audit", () => ({ writeAuditEvent: mocks.audit }));

import { applyFxCorrection, previewFxCorrection } from "../server/services/accounting/fx-revaluation-correction/fxRevaluationCorrection";

const source = {
  id: 130,
  voucher_number: "JV-9-2026-000009",
  voucher_date: "2026-11-20",
  effective_date: null,
  total_amount: "2.00",
  optional: false,
  deleted: false,
  reversed: false,
  later_fx: false,
};
const sourceLines = [
  {
    id: 1,
    rate_convention: "BASE_ONLY_REVALUATION",
    transaction_currency: "CFA",
    transaction_debit_amount: "0",
    transaction_credit_amount: "0",
    historical_exchange_rate: "613.0000000000",
  },
  {
    id: 2,
    rate_convention: "IDENTITY",
    transaction_currency: "USD",
    transaction_debit_amount: "2",
    transaction_credit_amount: "0",
    historical_exchange_rate: "1.0000000000",
  },
];
const valuation = {
  baseCurrency: "USD",
  businessDate: "2026-11-19",
  accounts: [
    {
      accountKind: "ledger",
      id: 10,
      name: "CASH",
      deleted: false,
      eligibility: "cash_bank",
      linkedLedgerId: null,
      nativeBalancesByCurrency: { CFA: "6130.000000" },
      provisional: false,
      currentTranslatedUsd: "10.000000",
      bookClosingUsd: "12.000000",
      translationDifferenceUsd: "-2.000000",
    },
  ],
  rates: [{ currency: "CFA", rate: "613.0000000000", direction: "FOREIGN_PER_USD", effectiveDate: "2026-11-19" }],
};
const actor = { userId: "u1", username: "admin" };
const REASON = "FX revaluation posted on the wrong business date";
const GAIN = [{ accountKind: "ledger" as const, accountId: 10, adjustmentUsd: "3.00" }];

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.businessDate.mockResolvedValue("2026-11-21");
  mocks.closedThrough.mockResolvedValue(null);
  mocks.getValuation.mockResolvedValue(valuation);
  // Each preview reads the source voucher, then its lines.
  mocks.execute.mockImplementation(async () => {
    const call = mocks.execute.mock.calls.length;
    return { rows: call % 2 === 1 ? [source] : sourceLines };
  });
  mocks.txExecute.mockResolvedValue({ rows: [{ n: "2" }] });
  mocks.systemAccounts.mockResolvedValue([{ state: "ok", accountId: 77 }]);
  mocks.reverse.mockResolvedValue({ reversal: { id: 131, voucherNumber: "JV-REV-131" } });
  mocks.post.mockResolvedValue({ voucher: { id: 132, voucherNumber: "JV-NEW-132" } });
});

async function previewKey(overrides = [] as typeof GAIN) {
  const key = (await previewFxCorrection(9, 130, "2026-11-19", overrides)).preview.previewKey as string;
  mocks.execute.mockClear();
  return key;
}

function apply(input: Partial<Parameters<typeof applyFxCorrection>[0]> & { previewKey: string }) {
  return applyFxCorrection({ companyId: 9, voucherId: 130, targetDate: "2026-11-19", reason: REASON, actor, ...input });
}

function expectNothingWritten() {
  expect(mocks.reverse).not.toHaveBeenCalled();
  expect(mocks.post).not.toHaveBeenCalled();
  expect(mocks.audit).not.toHaveBeenCalled();
}

describe("applyFxCorrection refusals", () => {
  it("requires an audit reason before opening a transaction", async () => {
    await expect(apply({ previewKey: "x", reason: "  short  " })).rejects.toMatchObject({
      status: 400,
      code: "FX_CORRECTION_REASON_REQUIRED",
    });
    expect(mocks.txExecute).not.toHaveBeenCalled();
    expectNothingWritten();
  });

  it("requires a specific reason for manually adjusted USD amounts", async () => {
    const key = await previewKey(GAIN);
    for (const reason of [REASON, "Adjusted by hand."]) {
      await expect(apply({ previewKey: key, amountOverrides: GAIN, reason })).rejects.toMatchObject({
        status: 400,
        code: "FX_CORRECTION_OVERRIDE_REASON_REQUIRED",
      });
    }
    expectNothingWritten();
  });

  it("refuses a stale or blocked preview", async () => {
    await expect(apply({ previewKey: "0".repeat(64) })).rejects.toMatchObject({
      status: 409,
      code: "FX_CORRECTION_PREVIEW_STALE",
    });
    const key = await previewKey();
    mocks.getValuation.mockResolvedValue({ ...valuation, rates: [{ ...valuation.rates[0], rate: "600.0000000000" }] });
    await expect(apply({ previewKey: key })).rejects.toMatchObject({ code: "FX_CORRECTION_PREVIEW_STALE" });
    expectNothingWritten();
  });

  it("refuses when the FX revaluation account is missing or misclassified", async () => {
    const key = await previewKey();
    for (const status of [[], [{ state: "wrong_type", accountId: 77 }], [{ state: "missing" }]]) {
      mocks.systemAccounts.mockResolvedValueOnce(status);
      await expect(apply({ previewKey: key })).rejects.toMatchObject({
        status: 409,
        code: "FX_CORRECTION_COUNTER_INVALID",
      });
    }
    expectNothingWritten();
  });

  it("refuses when the period was closed after the preview", async () => {
    const key = await previewKey();
    mocks.closedThrough.mockResolvedValueOnce(null).mockResolvedValueOnce("2026-11-19");
    await expect(apply({ previewKey: key })).rejects.toMatchObject({
      status: 409,
      code: "FX_CORRECTION_PERIOD_CLOSED",
    });
    expectNothingWritten();
  });
});

describe("applyFxCorrection", () => {
  it("reverses the original and posts the replacement with an FX loss line and the next revision", async () => {
    const key = await previewKey();
    // A period closed before both dates does not block the correction.
    mocks.closedThrough.mockResolvedValueOnce(null).mockResolvedValueOnce("2026-11-18");
    const result = await apply({ previewKey: key });
    expect(result).toEqual({
      originalVoucherNumber: "JV-9-2026-000009",
      reversalVoucherNumber: "JV-REV-131",
      correctedVoucherNumber: "JV-NEW-132",
      correctedVoucherId: 132,
      targetDate: "2026-11-19",
    });
    expect(mocks.reverse.mock.calls[0][1]).toMatchObject({ voucherId: 130, reversalDate: "2026-11-20" });
    const posted = mocks.post.mock.calls[0][1];
    expect(posted).toMatchObject({ voucherDate: "2026-11-19", source: { revision: 3 } });
    expect(posted.entries.at(-1)).toMatchObject({
      ledgerAccountId: 77,
      debitAmount: "2.00",
      creditAmount: "0",
      narration: "Unrealized FX loss (dated correction)",
    });
    expect(mocks.audit.mock.calls[0][0].changes.fxCorrection.new).toMatchObject({
      reversalVoucherId: 131,
      replacementVoucherId: 132,
      manualUsdAdjustments: [],
    });
  });

  it("books a manual gain on the credit side and records the approved amount", async () => {
    const key = await previewKey(GAIN);
    mocks.txExecute.mockResolvedValue({ rows: [] });
    const reason = "Bank confirmed the CFA balance at the corrected rate";
    await apply({ previewKey: key, amountOverrides: GAIN, reason });
    const posted = mocks.post.mock.calls[0][1];
    expect(posted.source.revision).toBe(1);
    expect(posted.entries.at(-1)).toMatchObject({
      ledgerAccountId: 77,
      debitAmount: "0",
      creditAmount: "3.00",
      baseCreditAmount: "3.00",
      transactionCreditAmount: "3.00",
      narration: "Unrealized FX gain (dated correction)",
    });
    expect(mocks.audit.mock.calls[0][0].changes.fxCorrection.new.manualUsdAdjustments).toEqual([
      { accountKind: "ledger", accountId: 10, currency: "CFA", automaticUsd: "-2.00", approvedUsd: "3.00" },
    ]);
  });

  it("replaces a same-date Zambia journal atomically with a balanced manual amount", async () => {
    const zmwRows = [
      { ...sourceLines[0], transaction_currency: "ZMW", historical_exchange_rate: "20.9000000000",
        ledger_account_id: 10, bank_account_id: null, customer_id: null, base_debit_amount: "0",
        base_credit_amount: "2.00", narration: "FX revaluation" },
      sourceLines[1],
    ];
    mocks.execute.mockImplementation(async () => ({
      rows: mocks.execute.mock.calls.length % 2 === 1 ? [source] : zmwRows,
    }));
    mocks.getValuation.mockResolvedValue({ ...valuation, accounts: [{ ...valuation.accounts[0],
      nativeBalancesByCurrency: { ZMW: "209.00" }, bookClosingUsd: "10.00",
      currentTranslatedUsd: "10.00", translationDifferenceUsd: "0.00" }] });
    const targetDate = "2026-11-20";
    const amountOverrides = [{ accountKind: "ledger" as const, accountId: 10, adjustmentUsd: "3.25" }];
    const key = (await previewFxCorrection(19, 130, targetDate, amountOverrides)).preview.previewKey as string;
    mocks.execute.mockClear();
    await apply({ companyId: 19, targetDate, previewKey: key, amountOverrides,
      reason: "Manual USD FX revaluation adjustment" });
    expect(mocks.reverse).toHaveBeenCalledTimes(1);
    expect(mocks.reverse.mock.calls[0][1]).toMatchObject({ voucherId: 130, reversalDate: targetDate });
    expect(mocks.post.mock.calls[0][1]).toMatchObject({ companyId: 19, voucherDate: targetDate,
      entries: [
        { ledgerAccountId: 10, baseDebitAmount: "3.25", transactionCurrency: "ZMW",
          transactionDebitAmount: "0", transactionCreditAmount: "0" },
        { ledgerAccountId: 77, baseCreditAmount: "3.25", transactionCurrency: "USD" },
      ] });
    expect(mocks.audit.mock.calls[0][0].changes.fxCorrection.new.bookOverrideKeys).toEqual(["ledger:10"]);
  });

  it("adds no gain/loss line when the account adjustments offset each other", async () => {
    const [cash] = valuation.accounts;
    const bank = { ...cash, id: 11, name: "BANK", bookClosingUsd: "8.000000", translationDifferenceUsd: "2.000000" };
    mocks.getValuation.mockResolvedValue({ ...valuation, accounts: [cash, bank] });
    const key = await previewKey();
    await apply({ previewKey: key });
    const posted = mocks.post.mock.calls[0][1];
    expect(posted.entries.map((entry: { ledgerAccountId: number }) => entry.ledgerAccountId)).toEqual([10, 11]);
    expect(mocks.reverse).toHaveBeenCalledTimes(1);
  });
});
