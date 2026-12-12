// @vitest-environment node
import { describe, expect, it } from "vitest";
import { assertBrowserTransactionInput } from "../../shared/browserTransactionInput";

const payment = {
  voucherType: "Receipt", voucherDate: "2026-12-10", paymentAccountType: "bank", paymentAccountId: 15,
  entries: [{ accountType: "customer", accountId: 13, amount: "13.20" }], currency: "USD",
};
const line = { stockItemId: 1, quantity: "2.250", rate: "0.393100" };
const pos = { locationId: 2, paymentAccountType: "cash", paymentAccountId: 3, items: [line] };
const transfer = { destinationLocationId: 3, items: [{ ...line, sourceLocationId: 2 }], allowNegativeInventory: false };
const stockItem = { code: "BOX", name: "Box", stockGroupId: 3, uom: "PCS", companyId: 7 };
const change = { stockItemId: 5, locationId: 2, type: "subtract", quantity: "3" };
const journal = {
  voucherDate: "2026-12-10", currency: "USD", optional: false,
  entries: [
    { type: "DR", accountType: "ledger", accountId: 3, amount: "0.10" },
    { type: "DR", accountType: "ledger", accountId: 4, amount: "0.20" },
    { type: "CR", accountType: "ledger", accountId: 5, amount: "0.30" },
  ],
};
const cases: Array<[string, Record<string, unknown>]> = [
  ["voucher.journal.v1", journal],
  ["voucher.payment-receipt.v1", payment],
  ["voucher.payment-receipt.v1", { ...payment, voucherType: "Payment", currency: "ZMW", exchangeRate: "24.20" }],
  ["stock.quick-adjust.v1", change],
  ["stock.transfer.v1", transfer],
  ["stock.item-create.v1", stockItem],
  ["pos.sale.v1", pos],
];

describe("shared browser transaction input", () => {
  it.each(cases)("accepts a complete %s and rejects extra authority", (kind, input) => {
    expect(() => assertBrowserTransactionInput(kind, input, 7)).not.toThrow();
    for (const field of ["actorUserId", "targetCompanyId", "voucherId", "managerPassword", "override"]) {
      expect(() => assertBrowserTransactionInput(kind, { ...input, [field]: "spoof" }, 7)).toThrow();
    }
  });

  const refused: Array<[string, Record<string, unknown>]> = [
    ["voucher.payment-receipt.v1", { ...payment, intercompanyMirror: {} }],
    ["voucher.payment-receipt.v1", { ...payment, paymentAccountNarration: "would be lost" }],
    ["voucher.payment-receipt.v1", { ...payment, voucherDate: "2026-02-29" }],
    ["voucher.payment-receipt.v1", { ...payment, currency: "ZMW", exchangeRate: 0 }],
    ["voucher.payment-receipt.v1", { ...payment, entries: [{ ...payment.entries[0], amount: "-2" }] }],
    ["stock.quick-adjust.v1", { ...change, quantity: "1e3" }],
    ["stock.quick-adjust.v1", { ...change, type: "set" }],
    ["stock.item-create.v1", { ...stockItem, companyId: 9 }],
    ["stock.transfer.v1", { ...transfer, destinationLocationId: 2 }],
    ["stock.transfer.v1", { ...transfer, items: [line] }],
    ["stock.transfer.v1", { ...transfer, items: [] }],
    ["pos.sale.v1", { ...pos, shiftId: 3 }],
    ["pos.sale.v1", { ...pos, items: [{ ...line, quantity: "1.0009" }] }],
    ["pos.sale.v1", { ...pos, items: [{ ...line, rate: NaN }] }],
    ["pos.sale.v1", { ...pos, isCreditSale: true }],
    ["pos.sale.v1", { ...pos, cashAccountId: 3 }],
    ["pos.sale.v1", { ...pos, clientSaleId: "not-a-uuid" }],
    ["voucher.journal.v1", payment],
    ["voucher.journal.v1", { ...journal, currency: "ZMW", exchangeRate: "24" }],
    ["voucher.journal.v1", { ...journal, optional: true }],
    ["voucher.journal.v1", { ...journal, goldenCoastOwnerWithdrawalTemplate: false }],
    ["voucher.journal.v1", { ...journal, entries: journal.entries.slice(0, 2) }],
    ["voucher.journal.v1", { ...journal, entries: journal.entries.map((line, i) =>
      i === 2 ? { ...line, amount: "0.31" } : line) }],
    ["voucher.journal.v1", { ...journal, entries: journal.entries.map((line, i) =>
      i === 2 ? { ...line, accountType: "customer" } : line) }],
  ];
  it.each(refused)("refuses an unsafe or incomplete %s", (kind, input) => {
    expect(() => assertBrowserTransactionInput(kind, input, 7)).toThrow();
  });
});
