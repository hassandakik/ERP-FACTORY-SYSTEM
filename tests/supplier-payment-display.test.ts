// Moved from a node:test file: the module imports through the @/ alias, which plain node cannot resolve.
import { test } from "vitest";
import assert from "node:assert/strict";
import { voucherValue, paymentDisplay } from "../client/src/pages/factory/factory-suppliers/supplierPaymentDisplay";

const format = (value: string) =>
  Number(value).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const voucher = { id: 1, voucherDate: "2026-12-01", voucherNumber: "PV" };
const eur = { ...voucher, currency: "EUR", debitAmount: "14959.87", exchangeRate: "1.1155" };

test("supplier reference uses the system quote independently of the posted debit", () => {
  const { currency, usdAmount } = voucherValue({
    ...eur,
    transactionCurrency: "EUR",
    transactionDebitAmount: "13411",
    baseDebitAmount: "14959.87",
    baseCreditAmount: "0",
  });
  assert.equal(usdAmount, 14959.87);
  const row = paymentDisplay("PV", currency, usdAmount, new Map([["EUR", 1.1555]]), format);
  assert.equal(row.ref, "PV (USD 14,959.87 · System rate $1.1555/EUR)");
  assert.equal(row.amount, "14,959.87");
  assert.equal(row.filterRef, "PV");
  assert.match(paymentDisplay("PV", currency, usdAmount, new Map(), format).ref, /System rate unavailable/);
});

test("legacy foreign vouchers follow ledger conversion and exclude unknown rates", () => {
  assert.equal(voucherValue({ ...eur, debitAmount: "100", exchangeRate: "1.25" }).usdAmount, 125);
  for (const exchangeRate of [null, "1", "0", "invalid"]) {
    assert.equal(voucherValue({ ...eur, exchangeRate }).usdAmount, null);
  }
});

test("line currency wins over voucher header and USD references stay plain", () => {
  const line = voucherValue({ ...eur, transactionCurrency: "USD", baseDebitAmount: "100", baseCreditAmount: "0" });
  assert.equal(paymentDisplay("PV", line.currency, line.usdAmount, new Map(), format).ref, "PV");
  assert.equal(voucherValue({ ...voucher, currency: "USD", debitAmount: "100" }).usdAmount, 100);
});
