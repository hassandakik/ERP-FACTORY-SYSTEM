import { describe, expect, it } from "vitest";
import {
  erpNetPositionAccountDecision,
  selectErpNetPositionAccounts,
  type ErpNetPositionPolicyContext,
  type ErpNetPositionReport,
} from "../server/services/accounting/erpNetPositionAccountPolicy";
import { OCTOBER_2026_PAYROLL_OVERPAYMENT_ACCOUNT } from "../server/lib/payrollOverpaymentReporting";

const context = (report: ErpNetPositionReport, overrides: Partial<ErpNetPositionPolicyContext> = {}) => ({
  report,
  companyId: 12,
  isSupplierPartner: false,
  customerLedgerIds: new Set<number>([6]),
  ...overrides,
});
const accounts = [
  { id: 1, name: "Cash", accountType: "Cash" },
  { id: 2, name: "Loan", accountType: "Loan" },
  { id: 3, name: "Loans", accountType: "Loans" },
  { id: 4, name: "Supplier Payable", accountType: "Liability", subType: "sp_payable" },
  { id: 5, name: "SP-HADI-IC", accountType: "Asset", subType: "sp_hadi_intercompany" },
  { id: 6, name: "Customer Ledger", accountType: "Cash" },
  { id: 7, name: "SP Stock", accountType: "Asset", subType: "sp_stock" },
  { id: 8, name: "SP Clearing", accountType: "Asset", subType: "sp_cost_clearing" },
  { id: 9, name: "Insurance Payable", accountType: "Liability" },
  { id: 10, name: OCTOBER_2026_PAYROLL_OVERPAYMENT_ACCOUNT, accountType: "Asset" },
  { id: 11, name: "Ordinary Asset", accountType: "Asset" },
];

describe("shared ERP net-position pre-classification policy", () => {
  it("preserves each existing generic ERP report profile", () => {
    const ids = (report: ErpNetPositionReport) =>
      selectErpNetPositionAccounts(accounts, context(report)).map((account) => account.id);
    expect(ids("live")).toEqual([1, 2, 3, 4, 5, 9, 11]);
    expect(ids("historical")).toEqual([1, 2, 3, 4, 5, 9, 11]);
    expect(ids("excel")).toEqual([1, 2, 3, 4, 5, 10, 11]);
  });

  it("preserves supplier-partner loan and payable eligibility, including the historical exception", () => {
    const ids = (report: ErpNetPositionReport) =>
      selectErpNetPositionAccounts(accounts, context(report, { isSupplierPartner: true })).map((account) => account.id);
    expect(ids("live")).toEqual([1, 2, 3, 4]);
    expect(ids("excel")).toEqual([1, 2, 3, 4]);
    expect(ids("historical")).toEqual([1, 2, 3, 4, 5]);
  });

  it("explains exclusions without mutating inputs or applying company 12 rules elsewhere", () => {
    expect(erpNetPositionAccountDecision(accounts[5], context("live"))).toBe(
      "customer_ledger_counted_by_party_engine"
    );
    expect(erpNetPositionAccountDecision(accounts[6], context("live"))).toBe("supplier_partner_internal_stock");
    expect(erpNetPositionAccountDecision(accounts[8], context("excel"))).toBe("excel_insurance_liability");
    expect(erpNetPositionAccountDecision(accounts[9], context("live"))).toBe("management_payroll_overpayment");
    expect(erpNetPositionAccountDecision(accounts[9], context("live", { companyId: 13 }))).toBe("included");
    const input = Object.freeze(accounts.map((account) => Object.freeze({ ...account })));
    expect(selectErpNetPositionAccounts(input, context("live"))).toHaveLength(7);
    expect(input).toHaveLength(11);
  });
});
