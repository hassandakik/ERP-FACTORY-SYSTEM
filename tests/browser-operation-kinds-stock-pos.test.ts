/**
 * Stock and POS envelope builders of the standalone browser offline mode
 * (server/offline/browserSync/browserOperationKinds.ts) and the browser
 * input schemas that run before an operation is saved
 * (shared/browserTransactionInput.ts).
 */
import { describe, expect, it } from "vitest";
import { browserOperationKind } from "../server/offline/browserSync/browserOperationKinds";
import { assertBrowserTransactionInput } from "../shared/browserTransactionInput";

const context = {
  actor: { companyId: 3, userId: "u1", username: "alice" },
  deviceId: "abcd1234-0000-4000-8000-000000000000",
  operationId: "11111111-1111-4111-8111-111111111111",
  localRef: 1_000_000_005,
  capturedAt: "2026-12-01T10:00:00.000Z",
};

function build(kind: string, input: Record<string, unknown>): Record<string, unknown> {
  const operation = browserOperationKind(kind);
  if (!operation) throw new Error(`unknown kind ${kind}`);
  return { ...operation.build(input, context) };
}
function refusal(kind: string, input: Record<string, unknown>): string {
  try {
    build(kind, input);
  } catch (error) {
    if (error instanceof Error) return error.message;
  }
  return "accepted";
}

describe("stock adjustments, transfers and item creation", () => {
  it("records a quick adjustment at the capture time", () => {
    expect(
      build("stock.quick-adjust.v1", { type: "subtract", stockItemId: 1, locationId: 2, quantity: "3" })
    ).toMatchObject({
      direction: "subtract",
      quantity: "3.000",
      occurredAt: context.capturedAt,
      businessDate: "2026-12-01",
    });
    expect(refusal("stock.quick-adjust.v1", { type: "set", stockItemId: 1, locationId: 2, quantity: "3" })).toBe(
      "OFFLINE_BROWSER_INPUT_INVALID"
    );
    expect(refusal("stock.quick-adjust.v1", { type: "add", stockItemId: 1, locationId: 2 })).not.toBe("accepted");
  });

  it("refuses a transfer without items", () => {
    expect(refusal("stock.transfer.v1", { destinationLocationId: 2, items: {} })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
  });

  it("creates a stock item with optional category, grade and opening values", () => {
    const full = build("stock.item-create.v1", {
      code: " C1 ",
      name: " Rice ",
      uom: " kg ",
      stockGroupId: 2,
      categoryId: 3,
      gradeId: 4,
      openingQty: "1.5",
      sellingPrice: 2,
      active: false,
    });
    expect(full.item).toMatchObject({
      code: "C1",
      name: "Rice",
      uom: "kg",
      categoryId: 3,
      gradeId: 4,
      openingQty: "1.5",
      sellingPrice: "2",
      openingRate: null,
      active: false,
    });
    const bare = build("stock.item-create.v1", {
      code: "C2",
      name: "Beans",
      uom: "kg",
      stockGroupId: 2,
      openingRate: "",
    });
    expect(bare.item).toMatchObject({ categoryId: null, gradeId: null, openingRate: null, active: true });
    expect(refusal("stock.item-create.v1", { code: "C3", name: "N", uom: "kg" })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
  });
});

describe("POS sales", () => {
  const sale = { items: [{ stockItemId: 1, quantity: "1", rate: "2" }], locationId: 2 };

  it("chooses cash, bank or credit from the sale and names the laptop invoice", () => {
    const cash = build("pos.sale.v1", { ...sale, cashAccountId: 4, voucherDate: "2026-11-30" });
    expect(cash).toMatchObject({
      paymentAccountType: "cash",
      paymentAccountId: 4,
      currency: "USD",
      exchangeRate: null,
      voucherDate: "2026-11-30",
      lanInvoiceNumber: "LAN-ABCD-000005",
    });
    expect(build("pos.sale.v1", { ...sale, paymentAccountId: 5, paymentMethod: "bank" })).toMatchObject({
      paymentAccountType: "bank",
      voucherDate: "2026-12-01",
    });
    expect(build("pos.sale.v1", { ...sale, paymentAccountId: 5, paymentAccountType: "bank" })).toMatchObject({
      paymentAccountType: "bank",
    });
    expect(build("pos.sale.v1", { ...sale, paymentAccountId: 5, isCreditSale: true })).toMatchObject({
      paymentAccountType: "credit",
    });
  });

  it("keeps a foreign sale's rate and each item's original currency rate", () => {
    const foreign = build("pos.sale.v1", {
      ...sale,
      items: [
        { stockItemId: 1, quantity: "1", rate: "2", originalCurrencyRate: "3" },
        { stockItemId: 2, quantity: "2", rate: "4", originalCurrencyRate: "" },
      ],
      paymentAccountId: 4,
      currency: "zmw",
      exchangeRate: 20,
      notes: "till 2",
    });
    expect(foreign).toMatchObject({ currency: "ZMW", exchangeRate: "20", notes: "till 2" });
    expect(foreign.items).toEqual([
      { stockItemId: 1, quantity: "1.000", rate: "2.00", originalCurrencyRate: "3" },
      { stockItemId: 2, quantity: "2.000", rate: "4.00", originalCurrencyRate: null },
    ]);
  });

  it("refuses a sale without items, a paid-into account or a foreign rate", () => {
    expect(refusal("pos.sale.v1", { ...sale, items: null, cashAccountId: 4 })).toBe("OFFLINE_BROWSER_INPUT_INVALID");
    expect(refusal("pos.sale.v1", sale)).toBe("OFFLINE_POS_ACCOUNT_REQUIRED");
    expect(refusal("pos.sale.v1", { ...sale, cashAccountId: 4, currency: "ZMW" })).toBe("OFFLINE_POS_RATE_REQUIRED");
    expect(refusal("pos.sale.v1", { ...sale, cashAccountId: 4, currency: "ZMW", exchangeRate: "" })).toBe(
      "OFFLINE_POS_RATE_REQUIRED"
    );
    expect(refusal("pos.sale.v1", { ...sale, cashAccountId: 4, items: [{ quantity: "1", rate: "2" }] })).toBe(
      "OFFLINE_BROWSER_ITEM_INVALID"
    );
  });
});

describe("assertBrowserTransactionInput", () => {
  const accepts = (kind: string, input: Record<string, unknown>) => () => assertBrowserTransactionInput(kind, input, 3);

  it("refuses another company or an invalid company scope", () => {
    expect(() => assertBrowserTransactionInput("stock.item-create.v1", {}, 0)).toThrow("OFFLINE_SCOPE_MISMATCH");
    expect(accepts("stock.item-create.v1", { companyId: 4 })).toThrow("OFFLINE_SCOPE_MISMATCH");
    expect(accepts("unknown.kind", {})).toThrow("OFFLINE_BROWSER_INPUT_INVALID");
  });

  it("requires a rate exactly when a payment is not in USD", () => {
    const payment = {
      voucherType: "Receipt",
      voucherDate: "2026-12-01",
      paymentAccountType: "bank",
      paymentAccountId: 4,
      entries: [{ accountType: "customer", accountId: 9, amount: "10" }],
    };
    expect(accepts("voucher.payment-receipt.v1", { ...payment, currency: "ZMW", exchangeRate: "20" })).not.toThrow();
    expect(accepts("voucher.payment-receipt.v1", { ...payment, currency: "ZMW" })).toThrow();
    expect(accepts("voucher.payment-receipt.v1", { ...payment, exchangeRate: "20" })).toThrow();
  });

  it("accepts only balanced journals in whole cents", () => {
    const line = (type: string, amount: string) => ({ type, accountType: "ledger", accountId: 1, amount });
    const journal = (entries: unknown[]) => ({ voucherDate: "2026-12-01", entries });
    expect(accepts("voucher.journal.v1", journal([line("DR", "1.50"), line("CR", "1.5")]))).not.toThrow();
    expect(accepts("voucher.journal.v1", journal([line("DR", "1.50"), line("CR", "1.49")]))).toThrow();
    expect(accepts("voucher.journal.v1", journal([line("DR", "0.00"), line("CR", "0")]))).toThrow();
    expect(accepts("voucher.journal.v1", journal([line("CR", "2"), line("CR", "2")]))).toThrow();
  });

  it("requires accounts exactly for non-zero receiving duties and transport", () => {
    const receiving = {
      containerId: 2,
      locationId: 3,
      offloadDate: "2026-12-01",
      receivingFingerprint: "b".repeat(64),
      duties: "0",
      transportFees: "5",
      transportAccountId: 7,
      additionalCharges: [],
    };
    expect(accepts("receiving.container-offload.v1", receiving)).not.toThrow();
    expect(accepts("receiving.container-offload.v1", { ...receiving, dutiesAccountId: 6 })).toThrow();
    expect(accepts("receiving.container-offload.v1", { ...receiving, transportAccountId: null })).toThrow();
    expect(accepts("receiving.container-offload.v1", { ...receiving, duties: "3", dutiesAccountId: 6 })).not.toThrow();
  });

  it("refuses factory scan references with padding or control characters", () => {
    const scan = { scanType: "daily", companyId: 3, businessDate: "2026-12-01", baleId: 9 };
    expect(accepts("factory.request.v1", { ...scan, referenceNumber: "REF-9" })).not.toThrow();
    expect(accepts("factory.request.v1", { ...scan, referenceNumber: " REF-9" })).toThrow();
    expect(accepts("factory.request.v1", { ...scan, referenceNumber: "REF\u00079" })).toThrow();
    expect(accepts("factory.request.v1", { ...scan, referenceNumber: "REF\u007f9" })).toThrow();
  });

  it("refuses a transfer with conflicting dates or no distinct source", () => {
    const transfer = { destinationLocationId: 2, sourceLocationId: 1, items: [{ stockItemId: 5, quantity: "1" }] };
    expect(accepts("stock.transfer.v1", transfer)).not.toThrow();
    expect(
      accepts("stock.transfer.v1", { ...transfer, effectiveDate: "2026-12-01", transferDate: "2026-12-01" })
    ).not.toThrow();
    expect(
      accepts("stock.transfer.v1", { ...transfer, effectiveDate: "2026-12-01", transferDate: "2026-12-02" })
    ).toThrow();
    expect(accepts("stock.transfer.v1", { ...transfer, sourceLocationId: 2 })).toThrow();
    expect(
      accepts("stock.transfer.v1", {
        destinationLocationId: 2,
        items: [{ stockItemId: 5, quantity: "1", sourceLocationId: 1 }],
      })
    ).not.toThrow();
    expect(
      accepts("stock.transfer.v1", { destinationLocationId: 2, items: [{ stockItemId: 5, quantity: "1" }] })
    ).toThrow();
  });

  it("requires exactly one paid-into account consistent with the sale type", () => {
    const sale = { locationId: 2, items: [{ stockItemId: 1, quantity: "1", rate: "2" }] };
    expect(accepts("pos.sale.v1", { ...sale, cashAccountId: 4 })).not.toThrow();
    expect(accepts("pos.sale.v1", { ...sale, cashAccountId: 4, paymentAccountId: 5 })).toThrow();
    expect(accepts("pos.sale.v1", sale)).toThrow();
    expect(
      accepts("pos.sale.v1", { ...sale, paymentAccountId: 5, paymentAccountType: "bank", paymentMethod: "cash" })
    ).toThrow();
    expect(
      accepts("pos.sale.v1", { ...sale, paymentAccountId: 5, paymentAccountType: "bank", paymentMethod: "bank" })
    ).not.toThrow();
    expect(accepts("pos.sale.v1", { ...sale, paymentAccountId: 5, isCreditSale: true })).not.toThrow();
    expect(accepts("pos.sale.v1", { ...sale, paymentAccountId: 5, paymentAccountType: "credit" })).toThrow();
    expect(accepts("pos.sale.v1", { ...sale, cashAccountId: 5, paymentMethod: "bank" })).toThrow();
  });
});
