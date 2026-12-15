/**
 * The database-free rules of the central posting engine
 * (centralPostingEngineHelpers.ts and centralPostingEngineParts.ts): request
 * validation and its exact refusals, the idempotency fingerprint's canonical
 * form, the accounting-target shapes, and the foreign-currency tolerances.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { VoucherEntryInsertFields } from "../server/services/accounting/account/accountingTypes";
import {
  amount,
  buildPostingRequestFingerprint,
  foreignTransactionCurrencyUnbalanced,
  hasSupportedPostingTargetShape,
  isForeignCurrencyRequest,
  isVerifiedMixedZmwCashTransfer,
  populatedPostingTargets,
  requiredText,
  type CentralPostingRequest,
} from "../server/services/accounting/centralPostingEngineHelpers";
import { validateCentralPostingRequest } from "../server/services/accounting/centralPostingEngineParts";

/** A NULL text column, which the declared type does not admit. */
const missingText: unknown = null;

function request(overrides: Partial<CentralPostingRequest> = {}): CentralPostingRequest {
  return {
    voucher: {
      companyId: 1,
      voucherNumber: "JV-0001",
      voucherType: "JOURNAL",
      voucherDate: "2026-07-18",
      totalAmount: "100",
    },
    entries: [
      { ledgerAccountId: 10, debitAmount: "100", creditAmount: "0" },
      { bankAccountId: 20, debitAmount: "0", creditAmount: "100" },
    ],
    source: { sourceType: "test-document", sourceId: "doc-1", idempotencyKey: "test-document:doc-1:v1" },
    ...overrides,
  };
}

function refusal(input: CentralPostingRequest) {
  try {
    validateCentralPostingRequest(input);
  } catch (error) {
    const { code, message, name } = error as { code: string; message: string; name: string };
    return { name, code, message };
  }
  throw new Error("expected the posting to be refused");
}

const sha = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

describe("requiredText and amount", () => {
  it("trims text and refuses blank or missing values by field name", () => {
    expect(requiredText("  JV-1 ", "voucherNumber")).toBe("JV-1");
    for (const value of [null, undefined, "", "   "]) {
      expect(() => requiredText(value, "voucherType")).toThrowError(
        expect.objectContaining({ code: "POSTING_SOURCE_REQUIRED", message: "voucherType is required" })
      );
    }
  });

  it("reads a missing amount as zero and refuses invalid or negative amounts with the line number", () => {
    expect(amount(undefined, "debitAmount", 0).toFixed()).toBe("0");
    expect(() => amount("abc", "debitAmount", 2)).toThrowError(
      expect.objectContaining({ code: "POSTING_AMOUNT_INVALID", message: "Entry 3 has an invalid debitAmount" })
    );
    for (const value of ["-0.01", "Infinity", "NaN"]) {
      expect(() => amount(value, "creditAmount", 1)).toThrowError(
        expect.objectContaining({
          code: "POSTING_AMOUNT_INVALID",
          message: "Entry 2 creditAmount must be a finite non-negative amount",
        })
      );
    }
  });
});

describe("validateCentralPostingRequest refusals", () => {
  it("requires a positive integer company", () => {
    for (const companyId of [0, -1, 1.5]) {
      expect(refusal(request({ voucher: { ...request().voucher, companyId } }))).toEqual({
        name: "PostingValidationError",
        code: "POSTING_COMPANY_INVALID",
        message: "A valid companyId is required",
      });
    }
  });

  it("lets the engine number a voucher with no number, but refuses a blank one", () => {
    const { voucherNumber: _omitted, ...unnumbered } = request().voucher;
    expect(validateCentralPostingRequest(request({ voucher: unnumbered }))).toEqual({
      debitTotal: "100",
      creditTotal: "100",
    });
    expect(
      validateCentralPostingRequest(request({ voucher: { ...unnumbered, voucherNumber: missingText as string } }))
    ).toEqual({ debitTotal: "100", creditTotal: "100" });
    expect(refusal(request({ voucher: { ...unnumbered, voucherNumber: "  " } })).message).toBe(
      "voucherNumber is required"
    );
  });

  it("names each missing voucher and source field", () => {
    const base = request();
    expect(refusal(request({ voucher: { ...base.voucher, voucherType: " " } })).message).toBe(
      "voucherType is required"
    );
    expect(refusal(request({ voucher: { ...base.voucher, voucherDate: "" } })).message).toBe("voucherDate is required");
    expect(refusal(request({ source: { ...base.source, sourceType: "" } })).message).toBe("sourceType is required");
    expect(refusal(request({ source: { ...base.source, sourceId: "" } })).message).toBe("sourceId is required");
    expect(refusal(request({ source: { ...base.source, idempotencyKey: "" } })).message).toBe(
      "idempotencyKey is required"
    );
  });

  it("requires at least two entries", () => {
    expect(refusal(request({ entries: [request().entries[0]] }))).toMatchObject({
      code: "POSTING_ENTRIES_REQUIRED",
      message: "A balanced voucher requires at least two entries",
    });
  });

  it("names the entry with an invalid amount, target or side", () => {
    const [debit] = request().entries;
    expect(
      refusal(request({ entries: [debit, { bankAccountId: 20, debitAmount: "x", creditAmount: "100" }] })).message
    ).toBe("Entry 2 has an invalid debitAmount");
    expect(
      refusal(request({ entries: [debit, { bankAccountId: 20, debitAmount: "0", creditAmount: "x" }] })).message
    ).toBe("Entry 2 has an invalid creditAmount");
    expect(refusal(request({ entries: [debit, { debitAmount: "0", creditAmount: "100" }] }))).toEqual({
      name: "PostingValidationError",
      code: "POSTING_TARGET_INVALID",
      message: "Entry 2 must reference one accounting target or a verified customer and linked ledger pair",
    });
    expect(
      refusal(request({ entries: [debit, { bankAccountId: 20, debitAmount: "5", creditAmount: "100" }] }))
    ).toEqual({
      name: "PostingValidationError",
      code: "POSTING_ENTRY_SIDE_INVALID",
      message: "Entry 2 must contain either a debit or a credit, but not both",
    });
  });

  it("reports both totals of an unbalanced voucher and refuses an all-zero one", () => {
    expect(
      refusal(
        request({
          entries: [
            { ledgerAccountId: 10, debitAmount: "100", creditAmount: "0" },
            { bankAccountId: 20, debitAmount: "0", creditAmount: "99.99" },
          ],
        })
      ).message
    ).toBe("Voucher is not balanced: debit=100 credit=99.99");
  });

  it("refuses a voucher balanced in USD but not in its single foreign transaction currency", () => {
    const entries: VoucherEntryInsertFields[] = [
      {
        ledgerAccountId: 10,
        debitAmount: "10",
        creditAmount: "0",
        transactionCurrency: "ZMW",
        transactionDebitAmount: "250",
        transactionCreditAmount: "0",
      },
      {
        bankAccountId: 20,
        debitAmount: "0",
        creditAmount: "10",
        transactionCurrency: "ZMW",
        transactionDebitAmount: "0",
        transactionCreditAmount: "249",
      },
    ];
    expect(refusal(request({ voucher: { ...request().voucher, totalAmount: "10" }, entries }))).toEqual({
      name: "PostingValidationError",
      code: "POSTING_UNBALANCED",
      message: "Voucher is not balanced in its transaction currency",
    });
  });

  it("allows per-line conversion noise only on a foreign-currency voucher", () => {
    const entries: VoucherEntryInsertFields[] = [
      { ledgerAccountId: 10, debitAmount: "10.000002", creditAmount: "0", transactionCurrency: "XOF" },
      { bankAccountId: 20, debitAmount: "0", creditAmount: "10", transactionCurrency: "XOF" },
    ];
    const voucher = { ...request().voucher, totalAmount: "10.000002" };
    expect(validateCentralPostingRequest(request({ voucher, entries }))).toEqual({
      debitTotal: "10.000002",
      creditTotal: "10",
    });
    const tooMuch = [{ ...entries[0], debitAmount: "10.000003" }, entries[1]];
    expect(refusal(request({ voucher: { ...voucher, totalAmount: "10.000003" }, entries: tooMuch })).code).toBe(
      "POSTING_UNBALANCED"
    );
    const usd = entries.map(({ transactionCurrency: _currency, ...entry }) => entry);
    expect(refusal(request({ voucher, entries: usd })).code).toBe("POSTING_UNBALANCED");
  });

  it("refuses an invalid or mismatched declared total with the debit total", () => {
    expect(refusal(request({ voucher: { ...request().voucher, totalAmount: "abc" } }))).toEqual({
      name: "PostingValidationError",
      code: "POSTING_TOTAL_INVALID",
      message: "totalAmount is invalid",
    });
    expect(refusal(request({ voucher: { ...request().voucher, totalAmount: "99" } }))).toEqual({
      name: "PostingValidationError",
      code: "POSTING_TOTAL_MISMATCH",
      message: "totalAmount must equal the balanced debit total (100)",
    });
  });
});

describe("buildPostingRequestFingerprint", () => {
  const fullEntry: VoucherEntryInsertFields = {
    ledgerAccountId: 1,
    bankAccountId: 2,
    fixedAssetId: 3,
    supplierId: 4,
    employeeId: 5,
    customerId: 6,
    factorySupplierId: 7,
    debitAmount: "10.500000",
    creditAmount: "0.000000",
    narration: "Line",
    transactionCurrency: "ZMW",
    transactionDebitAmount: "262.50",
    transactionCreditAmount: "0",
    baseDebitAmount: "10.5",
    baseCreditAmount: "0",
    historicalExchangeRate: "25.000000",
    rateConvention: "TRANSACTION_PER_BASE",
  };

  const full: CentralPostingRequest = {
    voucher: {
      companyId: 3,
      voucherNumber: " JV-7 ",
      voucherType: " JOURNAL ",
      voucherDate: " 2026-07-18 ",
      totalAmount: "10.500000",
      description: "Desc",
      locationId: 9,
      optional: true,
      currency: "ZMW",
      exchangeRate: "25.0000",
      effectiveDate: "2026-07-19",
      sourceModule: "pos",
    },
    entries: [fullEntry, {}],
    source: { sourceType: " test-document ", sourceId: " doc-9 ", idempotencyKey: "k" },
    actor: { userId: 1, username: "first" },
  };

  const emptyEntry = {
    ledgerAccountId: null,
    bankAccountId: null,
    fixedAssetId: null,
    supplierId: null,
    employeeId: null,
    customerId: null,
    factorySupplierId: null,
    debitAmount: "0",
    creditAmount: "0",
    narration: null,
    transactionCurrency: null,
    transactionDebitAmount: null,
    transactionCreditAmount: null,
    baseDebitAmount: null,
    baseCreditAmount: null,
    historicalExchangeRate: null,
    rateConvention: null,
  };

  it("hashes every financial field in a fixed, normalized form", () => {
    expect(buildPostingRequestFingerprint(full)).toBe(
      sha({
        companyId: 3,
        voucherNumber: "JV-7",
        voucherType: "JOURNAL",
        voucherDate: "2026-07-18",
        totalAmount: "10.5",
        description: "Desc",
        locationId: 9,
        optional: true,
        currency: "ZMW",
        exchangeRate: "25",
        effectiveDate: "2026-07-19",
        sourceModule: "pos",
        sourceType: "test-document",
        sourceId: "doc-9",
        entries: [
          {
            ledgerAccountId: 1,
            bankAccountId: 2,
            fixedAssetId: 3,
            supplierId: 4,
            employeeId: 5,
            customerId: 6,
            factorySupplierId: 7,
            debitAmount: "10.5",
            creditAmount: "0",
            narration: "Line",
            transactionCurrency: "ZMW",
            transactionDebitAmount: "262.5",
            transactionCreditAmount: "0",
            baseDebitAmount: "10.5",
            baseCreditAmount: "0",
            historicalExchangeRate: "25",
            rateConvention: "TRANSACTION_PER_BASE",
          },
          emptyEntry,
        ],
      })
    );
  });

  it("fills defaults for omitted voucher fields and treats blank decimals as absent", () => {
    const minimal: CentralPostingRequest = {
      voucher: {
        companyId: 3,
        voucherType: "JOURNAL",
        voucherDate: "2026-07-18",
        totalAmount: "1",
        exchangeRate: "  ",
        description: null,
      },
      entries: [{}],
      source: { sourceType: "test-document", sourceId: "doc-9", idempotencyKey: "k" },
    };
    expect(buildPostingRequestFingerprint(minimal)).toBe(
      sha({
        companyId: 3,
        voucherNumber: null,
        voucherType: "JOURNAL",
        voucherDate: "2026-07-18",
        totalAmount: "1",
        description: null,
        locationId: null,
        optional: false,
        currency: "USD",
        exchangeRate: null,
        effectiveDate: null,
        sourceModule: null,
        sourceType: "test-document",
        sourceId: "doc-9",
        entries: [emptyEntry],
      })
    );
  });

  it("ignores the actor and the display number of server-numbered sources, but not other numbers", () => {
    const withActor = { ...full, actor: { userId: 2, username: "second", reason: "retry" } };
    expect(buildPostingRequestFingerprint(withActor)).toBe(buildPostingRequestFingerprint(full));

    const numbered = (sourceType: string, voucherNumber: string | undefined) =>
      buildPostingRequestFingerprint({
        ...full,
        voucher: { ...full.voucher, voucherNumber },
        source: { ...full.source, sourceType },
      });
    for (const sourceType of ["manual-journal", " payment-receipt "]) {
      expect(numbered(sourceType, "MJ-1")).toBe(numbered(sourceType, "MJ-2"));
      expect(numbered(sourceType, "MJ-1")).toBe(numbered(sourceType, undefined));
    }
    expect(numbered("test-document", "MJ-1")).not.toBe(numbered("test-document", "MJ-2"));
    expect(numbered("test-document", "  ")).toBe(numbered("test-document", undefined));
  });
});

describe("posting target shapes", () => {
  it("lists the populated targets in a fixed order, ignoring null and undefined", () => {
    expect(
      populatedPostingTargets({ customerId: 6, ledgerAccountId: 1, bankAccountId: null, supplierId: undefined })
    ).toEqual(["ledgerAccountId", "customerId"]);
    expect(populatedPostingTargets({ fixedAssetId: 0 })).toEqual(["fixedAssetId"]);
  });

  it("accepts one target, or exactly a customer with its linked ledger", () => {
    expect(hasSupportedPostingTargetShape({ employeeId: 1 })).toBe(true);
    expect(hasSupportedPostingTargetShape({ customerId: 1, ledgerAccountId: 2 })).toBe(true);
    expect(hasSupportedPostingTargetShape({})).toBe(false);
    expect(hasSupportedPostingTargetShape({ customerId: 1, bankAccountId: 2 })).toBe(false);
    expect(hasSupportedPostingTargetShape({ supplierId: 1, ledgerAccountId: 2 })).toBe(false);
    expect(hasSupportedPostingTargetShape({ customerId: 1, ledgerAccountId: 2, bankAccountId: 3 })).toBe(false);
  });
});

describe("isVerifiedMixedZmwCashTransfer", () => {
  const usdLeg: VoucherEntryInsertFields = {
    ledgerAccountId: 1,
    transactionCurrency: "USD",
    transactionDebitAmount: "10",
    transactionCreditAmount: "0",
    baseDebitAmount: "10",
    baseCreditAmount: "0",
    rateConvention: "IDENTITY",
  };
  const zmwLeg: VoucherEntryInsertFields = {
    bankAccountId: 2,
    transactionCurrency: "ZMW",
    transactionDebitAmount: "0",
    transactionCreditAmount: "249.9",
    baseDebitAmount: "0",
    baseCreditAmount: "9.996",
    rateConvention: "TRANSACTION_PER_BASE",
  };
  const transfer = (overrides: Partial<CentralPostingRequest> = {}, entries = [usdLeg, zmwLeg]) =>
    isVerifiedMixedZmwCashTransfer(
      request({
        source: { sourceType: "zambia-cash-currency-transfer", sourceId: "t", idempotencyKey: "t" },
        voucher: { ...request().voucher, currency: "usd" },
        entries,
        ...overrides,
      })
    );

  it("recognises one USD and one ZMW leg in either order, in a USD voucher", () => {
    expect(transfer()).toBe(true);
    expect(transfer({}, [zmwLeg, usdLeg])).toBe(true);
    expect(transfer({ voucher: { ...request().voucher, currency: undefined } })).toBe(true);
  });

  it("refuses any other source, voucher currency, leg count or leg currencies", () => {
    expect(transfer({ source: request().source })).toBe(false);
    expect(transfer({ voucher: { ...request().voucher, currency: "ZMW" } })).toBe(false);
    expect(transfer({}, [usdLeg, zmwLeg, zmwLeg])).toBe(false);
    expect(transfer({}, [usdLeg, usdLeg])).toBe(false);
    expect(transfer({}, [zmwLeg, zmwLeg])).toBe(false);
    expect(transfer({}, [{ ...usdLeg, transactionCurrency: null }, zmwLeg])).toBe(false);
  });

  it("refuses a leg missing any dual-currency amount or carrying the wrong rate convention", () => {
    for (const field of ["transactionDebitAmount", "transactionCreditAmount", "baseDebitAmount", "baseCreditAmount"]) {
      expect(transfer({}, [usdLeg, { ...zmwLeg, [field]: null }])).toBe(false);
    }
    expect(transfer({}, [{ ...usdLeg, rateConvention: "TRANSACTION_PER_BASE" }, zmwLeg])).toBe(false);
    expect(transfer({}, [usdLeg, { ...zmwLeg, rateConvention: "IDENTITY" }])).toBe(false);
  });
});

describe("isForeignCurrencyRequest", () => {
  const foreign = (currency: string | null | undefined, entries: VoucherEntryInsertFields[] = request().entries) =>
    isForeignCurrencyRequest(request({ voucher: { ...request().voucher, currency }, entries }));

  it("normalizes the voucher currency and defaults it to USD", () => {
    expect(foreign(undefined)).toBe(false);
    expect(foreign(null)).toBe(false);
    expect(foreign(" usd ")).toBe(false);
    expect(foreign(" zmw ")).toBe(true);
  });

  it("is foreign when any line has a non-identity convention or a non-USD currency", () => {
    const usd = { ledgerAccountId: 1 };
    expect(
      foreign("USD", [usd, { ledgerAccountId: 2, rateConvention: "IDENTITY", transactionCurrency: " usd " }])
    ).toBe(false);
    expect(
      foreign("USD", [usd, { ledgerAccountId: 2, rateConvention: "TRANSACTION_PER_BASE", transactionCurrency: "USD" }])
    ).toBe(true);
    expect(foreign("USD", [usd, { ledgerAccountId: 2, transactionCurrency: " zmw " }])).toBe(true);
    expect(foreign("USD", [usd, { ledgerAccountId: 2, rateConvention: null, transactionCurrency: null }])).toBe(false);
  });
});

describe("foreignTransactionCurrencyUnbalanced", () => {
  const line = (
    currency: string | null | undefined,
    debit: string | null,
    credit: string | null
  ): VoucherEntryInsertFields => ({
    transactionCurrency: currency,
    transactionDebitAmount: debit,
    transactionCreditAmount: credit,
  });

  it("compares transaction amounts when every line shares one foreign currency", () => {
    expect(foreignTransactionCurrencyUnbalanced([line("ZMW", "250", "0"), line(" zmw ", "0", "250")])).toBe(false);
    expect(foreignTransactionCurrencyUnbalanced([line("ZMW", "250", "0"), line(" zmw ", "0", "249")])).toBe(true);
  });

  it("does not apply to mixed, missing or USD transaction currencies", () => {
    expect(foreignTransactionCurrencyUnbalanced([line("ZMW", "250", "0"), line("XOF", "0", "1")])).toBe(false);
    expect(foreignTransactionCurrencyUnbalanced([line(null, "250", "0"), line(undefined, "0", "1")])).toBe(false);
    expect(foreignTransactionCurrencyUnbalanced([line("USD", "250", "0"), line(" usd ", "0", "1")])).toBe(false);
  });

  it("does not apply when any line lacks a transaction amount", () => {
    expect(foreignTransactionCurrencyUnbalanced([line("ZMW", null, "0"), line("ZMW", "0", "1")])).toBe(false);
    expect(foreignTransactionCurrencyUnbalanced([line("ZMW", "250", "0"), line("ZMW", "0", null)])).toBe(false);
  });
});
