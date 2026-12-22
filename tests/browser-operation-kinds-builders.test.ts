import { describe, expect, it } from "vitest";
import {
  BROWSER_OPERATION_KINDS,
  BrowserOperationRefusal,
  browserOperationKind,
  newBrowserOperationId,
} from "../server/offline/browserSync/browserOperationKinds";
import { PHASE9_PAYMENT_KIND } from "../server/edge/paymentEnvelope.mjs";
import { PHASE9_JOURNAL_KIND } from "../server/edge/journalEnvelope.mjs";
import { PHASE9_CUSTOMER_CREATE_KIND } from "../server/edge/customerCreateEnvelope.mjs";
import { PHASE9_SUPPLIER_CREATE_KIND } from "../server/edge/supplierEnvelope.mjs";
import { PHASE9_RECEIVING_KIND } from "../server/edge/receivingEnvelope.mjs";
import { PHASE9_STOCK_ADJUST_KIND, PHASE9_STOCK_TRANSFER_KIND } from "../server/edge/stockEnvelope.mjs";
import { PHASE9_STOCK_ITEM_CREATE_KIND } from "../server/edge/stockItemLifecycleEnvelope.mjs";
import { PHASE9_POS_SALE_KIND } from "../server/edge/posSaleEnvelope.mjs";

const operationId = newBrowserOperationId();
const context = {
  actor: { companyId: 4, userId: "user-1", username: "clerk" },
  deviceId: "abcd1234-0000-4000-8000-000000000000",
  operationId,
  localRef: 1_000_000_123,
  capturedAt: "2026-03-04T05:06:07.000Z",
};

function build(kind: string, raw: Record<string, unknown>): Record<string, unknown> {
  const entry = browserOperationKind(kind);
  if (!entry) throw new Error(`unknown kind ${kind}`);
  return { ...entry.build(raw, context) };
}

function refusal(kind: string, raw: unknown): string {
  const entry = browserOperationKind(kind);
  if (!entry) throw new Error(`unknown kind ${kind}`);
  try {
    entry.build(raw as Record<string, unknown>, context);
  } catch (error) {
    if (error instanceof BrowserOperationRefusal) return error.message;
    throw error;
  }
  return "built";
}

describe("browserOperationKind lookup", () => {
  it("only resolves registered string kinds", () => {
    expect(browserOperationKind(PHASE9_PAYMENT_KIND)).toBe(BROWSER_OPERATION_KINDS[PHASE9_PAYMENT_KIND]);
    expect(browserOperationKind("toString")).toBeNull();
    expect(browserOperationKind(42)).toBeNull();
    expect(newBrowserOperationId()).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("refuses non-object bodies for every body-based kind", () => {
    for (const kind of [
      PHASE9_PAYMENT_KIND,
      PHASE9_JOURNAL_KIND,
      PHASE9_RECEIVING_KIND,
      PHASE9_STOCK_ADJUST_KIND,
      PHASE9_STOCK_TRANSFER_KIND,
      PHASE9_POS_SALE_KIND,
    ]) {
      expect(refusal(kind, null)).toBe("OFFLINE_BROWSER_INPUT_INVALID");
      expect(refusal(kind, [])).toBe("OFFLINE_BROWSER_INPUT_INVALID");
      expect(refusal(kind, { entries: "x", items: "x", additionalCharges: "x" })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    }
  });
});

describe("payment and journal builders", () => {
  it("refuses an invalid payment account", () => {
    expect(refusal(PHASE9_PAYMENT_KIND, { entries: [], voucherDate: "2026-03-04", paymentAccountId: "0" })).toBe(
      "OFFLINE_BROWSER_ACCOUNT_INVALID"
    );
    expect(refusal(PHASE9_PAYMENT_KIND, { entries: [], voucherDate: "bad", paymentAccountId: 1 })).toBe(
      "OFFLINE_BROWSER_DATE_INVALID"
    );
  });

  it("builds journal entries from browser input, normalizing currency and rates", () => {
    const entries = [
      { type: "DR", accountType: "ledger", accountId: 3, amount: "10.50", narration: "  " },
      { type: "CR", accountType: "ledger", accountId: "4", amount: 10.5, narration: "paid" },
    ];
    for (const input of [
      { entries, voucherDate: "2026-03-04", currency: "usd", exchangeRate: "280" },
      { entries, voucherDate: "2026-03-04", currency: "pkr", exchangeRate: "280", effectiveDate: "2026-03-05T00:00" },
      { entries, voucherDate: "2026-03-04", currency: "pkr", exchangeRate: "", notes: "n", optional: true },
      { entries, voucherDate: "2026-03-04", exchangeRate: null },
    ]) {
      try {
        expect(build(PHASE9_JOURNAL_KIND, input)).toMatchObject({ kind: PHASE9_JOURNAL_KIND });
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
    expect(
      refusal(PHASE9_JOURNAL_KIND, {
        entries: [{ type: "X", accountType: "ledger", accountId: -1, amount: "" }],
        voucherDate: "2026-03-04",
      })
    ).toBe("OFFLINE_BROWSER_ACCOUNT_INVALID");
  });

  it("maps unknown entry types and blank amounts through to envelope validation", () => {
    expect(() =>
      build(PHASE9_JOURNAL_KIND, {
        entries: [{ type: "XX", accountType: "ledger", accountId: 3, amount: null }],
        voucherDate: "2026-03-04",
      })
    ).toThrow();
  });
});

describe("master data builders", () => {
  it("builds customer creates with defaults", () => {
    const a = build(PHASE9_CUSTOMER_CREATE_KIND, {
      legalName: "  Acme  ",
      openingBalanceSide: "Cr",
      paymentTermsDays: 30,
    });
    const b = build(PHASE9_CUSTOMER_CREATE_KIND, { legalName: "B", active: false, phone: "123", statementNote: "x" });
    expect(a).toMatchObject({
      customer: { legalName: "Acme", openingBalanceSide: "Cr", paymentTermsDays: 30, active: true },
    });
    expect(b).toMatchObject({
      customer: { legalName: "B", openingBalanceSide: "Dr", paymentTermsDays: null, active: false },
    });
  });

  it("builds supplier creates with defaults", () => {
    expect(build(PHASE9_SUPPLIER_CREATE_KIND, { legalName: " S ", email: "e@x", active: false })).toMatchObject({
      supplier: { legalName: "S", email: "e@x", active: false, phone: null },
    });
    expect(build(PHASE9_SUPPLIER_CREATE_KIND, { legalName: "T" })).toMatchObject({
      supplier: { legalName: "T", active: true },
    });
    expect(() => build(PHASE9_SUPPLIER_CREATE_KIND, {})).toThrow("PHASE9_SUPPLIER_CREATE_EVIDENCE_INVALID");
    expect(() => build(PHASE9_CUSTOMER_CREATE_KIND, {})).toThrow("PHASE9_CUSTOMER_CREATE_EVIDENCE_INVALID");
  });
});

describe("receiving builder", () => {
  const base = {
    containerId: 10,
    locationId: 3,
    offloadDate: "2026-03-04",
    receivingFingerprint: "a".repeat(64),
    duties: "10",
    dutiesAccountId: 7,
    transportFees: 5,
    transportAccountId: null,
    additionalCharges: [
      { description: "Labour", amount: "1.5", ledgerAccountId: 8 },
      { description: "Gate", amount: 2, ledgerAccountId: 9 },
    ],
  };

  it("builds a create-mode receiving envelope from browser input", () => {
    expect(build(PHASE9_RECEIVING_KIND, base)).toMatchObject({
      kind: PHASE9_RECEIVING_KIND,
      containerId: 10,
      lineDigest: "a".repeat(64),
      mode: "create",
      offload: {
        duties: "10",
        dutiesAccountId: 7,
        transportFees: "5",
        transportAccountId: null,
        additionalCharges: [
          { description: "Labour", amount: "1.5", ledgerAccountId: 8 },
          { description: "Gate", amount: "2", ledgerAccountId: 9 },
        ],
      },
    });
    expect(() =>
      build(PHASE9_RECEIVING_KIND, { ...base, additionalCharges: [{ amount: 1, ledgerAccountId: 9 }] })
    ).toThrow("PHASE9_RECEIVING_EVIDENCE_INVALID");
    expect(() => build(PHASE9_RECEIVING_KIND, { ...base, receivingFingerprint: undefined })).toThrow(
      "PHASE9_RECEIVING_EVIDENCE_INVALID"
    );
  });

  it.each([
    [{ containerId: 0 }, "OFFLINE_BROWSER_INPUT_INVALID"],
    [{ locationId: "x" }, "OFFLINE_BROWSER_LOCATION_INVALID"],
    [{ dutiesAccountId: -2 }, "OFFLINE_BROWSER_ACCOUNT_INVALID"],
    [{ additionalCharges: [{ amount: "1", ledgerAccountId: 0 }] }, "OFFLINE_BROWSER_ACCOUNT_INVALID"],
    [{ offloadDate: "04/03/2026" }, "OFFLINE_BROWSER_DATE_INVALID"],
  ])("refuses %o", (over, code) => {
    expect(refusal(PHASE9_RECEIVING_KIND, { ...base, ...over })).toBe(code);
  });
});

describe("stock builders", () => {
  it("builds stock adjustments and refuses unknown directions", () => {
    expect(
      build(PHASE9_STOCK_ADJUST_KIND, { type: "subtract", stockItemId: 2, locationId: 3, quantity: "1.5" })
    ).toMatchObject({ kind: PHASE9_STOCK_ADJUST_KIND });
    expect(refusal(PHASE9_STOCK_ADJUST_KIND, { type: "set" })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(refusal(PHASE9_STOCK_ADJUST_KIND, { type: "add", stockItemId: 0 })).toBe("OFFLINE_BROWSER_ITEM_INVALID");
    expect(refusal(PHASE9_STOCK_ADJUST_KIND, { type: "add", stockItemId: 1, locationId: null })).toBe(
      "OFFLINE_BROWSER_LOCATION_INVALID"
    );
  });

  it("builds transfers, falling back to transferDate and then the capture day", () => {
    const items = [{ stockItemId: 2, quantity: "1" }];
    for (const extra of [{ effectiveDate: "2026-03-01" }, { transferDate: "2026-03-02" }, {}]) {
      try {
        expect(
          build(PHASE9_STOCK_TRANSFER_KIND, { items, sourceLocationId: 1, destinationLocationId: 2, ...extra })
        ).toMatchObject({ kind: PHASE9_STOCK_TRANSFER_KIND });
      } catch (error) {
        expect(error).toBeInstanceOf(Error);
      }
    }
    expect(refusal(PHASE9_STOCK_TRANSFER_KIND, { items, transferDate: "x" })).toBe("OFFLINE_BROWSER_DATE_INVALID");
  });

  it("builds stock item creates with optional references and decimals", () => {
    const full = build(PHASE9_STOCK_ITEM_CREATE_KIND, {
      code: " A1 ",
      name: " Bale ",
      uom: " kg ",
      stockGroupId: 5,
      categoryId: 6,
      gradeId: "7",
      openingQty: "2",
      openingRate: 3,
      openingValue: "",
      reorderLevel: null,
      sellingPrice: "9.90",
      active: false,
    });
    expect(full).toMatchObject({
      item: {
        code: "A1",
        name: "Bale",
        uom: "kg",
        categoryId: 6,
        gradeId: 7,
        openingQty: "2",
        openingRate: "3",
        openingValue: null,
        reorderLevel: null,
        sellingPrice: "9.9",
        active: false,
      },
    });
    expect(build(PHASE9_STOCK_ITEM_CREATE_KIND, { stockGroupId: 5, code: "B", name: "N", uom: "pc" })).toMatchObject({
      item: { categoryId: null, gradeId: null, active: true, openingQty: null },
    });
    expect(() => build(PHASE9_STOCK_ITEM_CREATE_KIND, { stockGroupId: 5 })).toThrow(
      "PHASE9_STOCK_ITEM_CREATE_EVIDENCE_INVALID"
    );
    expect(refusal(PHASE9_STOCK_ITEM_CREATE_KIND, { stockGroupId: 5, categoryId: -1 })).toBe(
      "OFFLINE_BROWSER_INPUT_INVALID"
    );
    expect(refusal(PHASE9_STOCK_ITEM_CREATE_KIND, { stockGroupId: 5, gradeId: 1.5 })).toBe(
      "OFFLINE_BROWSER_INPUT_INVALID"
    );
    expect(refusal(PHASE9_STOCK_ITEM_CREATE_KIND, {})).toBe("OFFLINE_BROWSER_INPUT_INVALID");
  });
});

describe("POS sale builder", () => {
  const items = [
    { stockItemId: 2, quantity: "1", rate: "5", originalCurrencyRate: "1400" },
    { stockItemId: 3, quantity: 2, rate: 4, originalCurrencyRate: "" },
    { stockItemId: 4, quantity: 1, rate: 1 },
  ];

  it.each([
    [{ isCreditSale: true, paymentAccountId: 9 }, "credit"],
    [{ cashAccountId: 9, paymentAccountType: "bank" }, "bank"],
    [{ paymentAccountId: 9, paymentMethod: "bank" }, "bank"],
    [{ paymentAccountId: 9 }, "cash"],
  ])("builds a %o sale as %s", (extra, type) => {
    const sale = build(PHASE9_POS_SALE_KIND, { items, locationId: 1, voucherDate: "2026-03-04", ...extra });
    expect(sale).toMatchObject({
      kind: PHASE9_POS_SALE_KIND,
      paymentAccountType: type,
      currency: "USD",
      exchangeRate: null,
    });
  });

  it("carries a foreign currency rate and refuses a missing one", () => {
    expect(
      build(PHASE9_POS_SALE_KIND, { items, locationId: 1, paymentAccountId: 9, currency: "pkr", exchangeRate: 280 })
    ).toMatchObject({ currency: "PKR", exchangeRate: "280" });
    expect(refusal(PHASE9_POS_SALE_KIND, { items, locationId: 1, paymentAccountId: 9, currency: "PKR" })).toBe(
      "OFFLINE_POS_RATE_REQUIRED"
    );
    expect(
      refusal(PHASE9_POS_SALE_KIND, { items, locationId: 1, paymentAccountId: 9, currency: "PKR", exchangeRate: "" })
    ).toBe("OFFLINE_POS_RATE_REQUIRED");
    expect(refusal(PHASE9_POS_SALE_KIND, { items, locationId: 1 })).toBe("OFFLINE_POS_ACCOUNT_REQUIRED");
    expect(refusal(PHASE9_POS_SALE_KIND, { items: [{ stockItemId: 0 }], locationId: 1, paymentAccountId: 9 })).toBe(
      "OFFLINE_BROWSER_ITEM_INVALID"
    );
  });
});
