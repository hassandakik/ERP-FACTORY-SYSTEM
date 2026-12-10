import { describe, expect, it } from "vitest";
import { payrollPaymentLines } from "../server/services/payroll/payrollPaymentCurrency";
import { buildErpVoucherEntries } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
describe("ERP payroll payment currency", () => {
  const lines = [{ employeeId: 1, debit: "2150" }, { ledgerAccountId: 2, credit: "2150" }];
  it("preserves the existing USD path", () => expect(payrollPaymentLines(lines, null, "native")).toBe(lines));
  it("books a native K2150 withdrawal as USD100 and preserves original K2150", () => {
    const rows = buildErpVoucherEntries(payrollPaymentLines(lines, "21.5", "native"));
    expect(Number(rows[0].debitAmount)).toBe(100);
    expect(Number(rows[1].creditAmount)).toBe(100);
    expect(rows[1].transactionCurrency).toBe("ZMW");
    expect(Number(rows[1].transactionCreditAmount)).toBe(2150);
  });
  it("pays a USD salary in its native equivalent", () => {
    const rows = buildErpVoucherEntries(payrollPaymentLines([{ ledgerAccountId: 1, debit: "100" }, { ledgerAccountId: 2, credit: "100" }], "21.5", "usd"));
    expect(Number(rows[1].transactionCreditAmount)).toBe(2150);
    expect(Number(rows[1].creditAmount)).toBe(100);
  });
});
