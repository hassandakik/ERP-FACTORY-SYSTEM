import { describe, expect, it } from "vitest";
import {
  buildArticleCodeStockCountRecord,
  buildAuthoritativeStockSnapshot,
  patchInventoryStockRows,
  patchVerificationSummaryStock,
} from "../server/services/factory/authoritativeStockPatch";
import {
  containerFreightFxRateToUsd,
  normalizeFactoryVoucherEntryAmounts,
  normFactoryEntry,
} from "../server/services/factory/factoryVoucherEntryAmounts";
import {
  conversionPreview,
  replayFxAgentWallet,
  settlementPreview,
  walletCurrentUsd,
  type FxAgentWalletEvent,
} from "../server/services/factory/fxAgentWalletState";

const snapshot = buildAuthoritativeStockSnapshot([
  { productId: 1, articleCode: " A-1 ", baleCount: 2, totalWeight: 90 },
  { productId: null, articleCode: "a-1", baleCount: 3, totalWeight: 130 },
  { productId: 2, articleCode: "", baleCount: 4, totalWeight: 180 },
  { productId: 2, articleCode: "B-2", baleCount: 1, totalWeight: 45 },
  { productId: 3, articleCode: "C-3", baleCount: Number.NaN, totalWeight: -5 },
]);

describe("counted stock on factory pages", () => {
  it("adds rows of one article or product together", () => {
    expect(snapshot.byArticleCode.get("a-1")).toEqual({
      productId: 1,
      articleCode: "A-1",
      baleCount: 5,
      totalWeight: 220,
    });
    expect(snapshot.byProductId.get(2)).toEqual({ productId: 2, articleCode: "B-2", baleCount: 5, totalWeight: 225 });
    expect(snapshot.byProductId.get(3)).toMatchObject({ baleCount: 0, totalWeight: 0 });
    expect(buildArticleCodeStockCountRecord(["A-1", "zz", " "], snapshot)).toEqual({ "A-1": 5, zz: 0, " ": 0 });
  });
  it("replaces stock by article, then by product, and shows zero for an uncounted item", () => {
    const rows = [
      { articleCode: "a-1", quantity: 99, availableQty: 99, reservedQty: 4, reservations: [1], loadingCount: 2 },
      { articleCode: "unknown", productId: 2, totalCost: 1, productionPrice: "2.5" },
      { articleCode: "unknown", totalCost: 7, productionPrice: "n/a" },
      { productId: 77 },
      { name: "no key" },
      "text",
      null,
    ];
    expect(patchInventoryStockRows(rows, snapshot)).toEqual([
      {
        articleCode: "a-1",
        quantity: 5,
        availableQty: 5,
        reservedQty: 0,
        reservations: [],
        loadingCount: 0,
        baleCount: 5,
        totalWeight: 220,
      },
      { articleCode: "unknown", productId: 2, totalCost: 12.5, productionPrice: "2.5", baleCount: 5, totalWeight: 225 },
      { articleCode: "unknown", totalCost: 7, productionPrice: "n/a", baleCount: 0, totalWeight: 0 },
      { productId: 77, baleCount: 0, totalWeight: 0 },
      { name: "no key" },
      "text",
      null,
    ]);
    expect(patchInventoryStockRows({ message: "error" }, snapshot)).toEqual({ message: "error" });
  });
  it("patches each list of a verification summary and leaves other bodies alone", () => {
    const body = {
      id: 9,
      comparison: [{ articleCode: "A-1" }, { x: 1 }, 5],
      proformaLines: [{ productId: 2 }],
      loadedItems: null,
    };
    expect(patchVerificationSummaryStock(body, snapshot)).toEqual({
      id: 9,
      comparison: [{ articleCode: "A-1", stockQty: 5, stockTotalWeight: 220 }, { x: 1 }, 5],
      proformaLines: [{ productId: 2, stockQty: 5 }],
      loadedItems: null,
    });
    for (const other of [null, "x", [1]]) expect(patchVerificationSummaryStock(other, snapshot)).toEqual(other);
  });
});

describe("factory voucher line amounts", () => {
  const line = (change: Partial<Parameters<typeof normalizeFactoryVoucherEntryAmounts>[0]>) => () =>
    normalizeFactoryVoucherEntryAmounts({
      transactionCurrency: "EUR",
      transactionDebitAmount: "10",
      transactionCreditAmount: "0",
      fxRateToUsd: "1.1",
      ...change,
    });
  it("refuses amounts, currencies and rates it cannot post", () => {
    expect(line({})().baseDebitAmount).toBe("11.000000");
    expect(line({ transactionCurrency: "" })).toThrow("three-letter code");
    expect(line({ transactionDebitAmount: "abc" })).toThrow("transactionDebitAmount must be a finite number.");
    expect(line({ transactionDebitAmount: Infinity })).toThrow("must be a finite number.");
    expect(line({ transactionDebitAmount: "-1" })).toThrow("cannot be negative");
    expect(line({ transactionCreditAmount: "-1" })).toThrow("cannot be negative");
    expect(line({ transactionCreditAmount: "1" })).toThrow("exactly one positive");
    expect(line({ fxRateToUsd: 0 })).toThrow("rate must be positive");
  });
  it("applies the same limits to posted entries", () => {
    expect(normFactoryEntry(null, "5", "0", null)).toMatchObject({
      transactionCurrency: "USD",
      debitAmount: "5.000000",
    });
    expect(normFactoryEntry("eur", "0", "5", "1.2")).toMatchObject({
      transactionCurrency: "EUR",
      creditAmount: "6.000000",
    });
    const refuse =
      (debit: string, credit: string, currency = "USD", rate: string | null = null) =>
      () =>
        normFactoryEntry(currency, debit, credit, rate);
    expect(refuse("-1", "0")).toThrow("transactionDebitAmount must be");
    expect(refuse("0", "-1")).toThrow("transactionCreditAmount must be");
    expect(refuse("1", "2")).toThrow("cannot have both debit (1) and credit (2)");
    expect(refuse("0", "0")).toThrow("must have either debit or credit");
    expect(refuse("1", "0", "EUR", "")).toThrow("Factory fxRateToUsd for EUR is required.");
    expect(refuse("1", "0", "EUR", "abc")).toThrow("must be numeric");
    expect(refuse("1", "0", "EUR", "-1")).toThrow("must be a positive finite rate");
  });
  it("uses the freight rate only when freight has its own currency", () => {
    const container = {
      currencyCode: "EUR",
      fxRateToUsd: "1.10",
      fxRateConfirmed: true,
      freightCurrencyCode: null,
      freightFxRateToUsd: "0.70",
      freightFxRateConfirmed: true,
    };
    expect(containerFreightFxRateToUsd(container)).toBe(1.1);
    expect(containerFreightFxRateToUsd({ ...container, freightCurrencyCode: "AUD" })).toBe(0.7);
    expect(containerFreightFxRateToUsd({ ...container, freightCurrencyCode: "USD" })).toBe(1);
    expect(containerFreightFxRateToUsd({ ...container, currencyCode: null })).toBe(1);
    expect(() => containerFreightFxRateToUsd({ ...container, fxRateToUsd: null, fxRateConfirmed: null })).toThrow();
    expect(() =>
      containerFreightFxRateToUsd({
        ...container,
        freightCurrencyCode: "AUD",
        freightFxRateToUsd: null,
        freightFxRateConfirmed: null,
      })
    ).toThrow();
  });
});

describe("FX agent wallet limits", () => {
  const event = (
    kind: FxAgentWalletEvent["kind"],
    sourceAmount: string,
    targetAmount: string,
    sourceBookUsd: string
  ) => ({
    kind,
    sourceAmount,
    targetAmount,
    sourceBookUsd,
  });
  const bought = event("USD_TO_EUR", "110", "100", "110");
  it("refuses to run the wallet below zero or strand its book value", () => {
    expect(() => replayFxAgentWallet("-1", [])).toThrow("Negative wallet opening balance");
    expect(() => replayFxAgentWallet("200", [event("USD_TO_EUR", "0", "1", "0")])).toThrow(
      "Invalid FX agent operation"
    );
    expect(() => replayFxAgentWallet("200", [bought, event("EUR_SETTLEMENT", "101", "1", "1")])).toThrow(
      "EUR wallet has insufficient balance"
    );
    expect(() => replayFxAgentWallet("200", [bought, event("EUR_SETTLEMENT", "100", "109", "109")])).toThrow(
      "Unallocated final EUR book basis"
    );
    expect(() => replayFxAgentWallet("200", [bought, event("EUR_TO_USD_REVERSAL", "100", "109", "109")])).toThrow(
      "Unallocated final EUR book basis"
    );
  });
  it("refuses previews that round to nothing", () => {
    expect(() => conversionPreview("0.000001", "1000")).toThrow("below supported precision");
    expect(() => settlementPreview("0.001", "1", { eur: "10", eurBookUsd: "11" })).toThrow("USD payout below");
    const state = replayFxAgentWallet("200", [bought]);
    expect(walletCurrentUsd(state, "1.2")).toBe("210.00");
    expect(() => walletCurrentUsd(state, "0")).toThrow("Current EUR rate is missing");
  });
});
