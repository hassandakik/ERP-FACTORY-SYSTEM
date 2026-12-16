import assert from "node:assert/strict";
import { test } from "vitest";
import { positionDestination, statementTarget } from "../client/src/lib/netPositionNavigation";

test("computed balances open their report and existing ledgers retain their destination", () => {
  const url = (code: string, category = "") => positionDestination({ code, category }, 12, false);
  assert.equal(url("STOCK_OTW"), "/tracking");
  assert.equal(url("COMPUTED", "Inventory"), "/inventory?tab=by-location&view=all-stock");
  assert.equal(url("PREPAID_RENT"), "/erp/rental/shops");
  assert.equal(url("WORKER_LEDGER"), "/payroll?section=advances&tab=advances");
  assert.equal(url("COMPUTED", "Other"), undefined);
  const row = { id: 17, category: "Loans", code: "L" };
  assert.equal(positionDestination(row, 12, false), "/ledger-monthly/17");
  assert.equal(positionDestination(row, 22, true), "/properties/ledger-monthly/17");
});

test("payroll, receivables and supplier statements resolve by party and company", () => {
  for (const companyId of [2, 43]) {
    for (const code of ["PAYROLL_EMPLOYEE", "EMPLOYEE_RECEIVABLE", "SUP"]) {
      const partyKind = code === "SUP" ? "supplier" : "employee";
      const row = { code, partyKind, partyId: 9, category: "" };
      const href = positionDestination(row, companyId, false);
      assert.ok(href);
      const url = new URL(href, "https://example.test");
      assert.equal(url.pathname, partyKind === "supplier" ? "/parties" : "/payroll");
      assert.equal(statementTarget(url.search, companyId), 9);
      assert.equal(statementTarget(url.search, companyId + 1), undefined);
      assert.equal(positionDestination({ ...row, partyId: null }, companyId, false), undefined);
    }
  }
  assert.equal(statementTarget("?statementCompany=1&statementId=-1", 1), undefined);
});

test("Properties uses its own supplier, rental and tracking routes", () => {
  const row = { code: "SUP", category: "Supplier", partyKind: "supplier", partyId: 42 };
  assert.equal(positionDestination(row, 7, true), "/properties/suppliers?statementId=42&statementCompany=7");
  assert.equal(positionDestination({ code: "STOCK_OTW", category: "" }, 7, true), "/properties/tracking");
  assert.equal(positionDestination({ code: "PREPAID_RENT", category: "" }, 7, true), "/properties/rentals?tab=shops");
});
