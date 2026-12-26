import assert from "node:assert/strict";
import test from "node:test";
import { formerLedgerView } from "../client/src/pages/properties/property-rental/formerLedgerView.ts";
import { formerRentLedger } from "../shared/formerRentalStatement.ts";
import { readFileSync } from "node:fs";

test("former statement reuses ledger rows, excludes future charges, and separates payments without changing recorded totals", () => {
  const tenant = {
    companyId: 13,
    unitId: 39,
    contractId: 28,
    tenantName: "Former tenant",
    currency: "USD",
    startDate: "2026-01-01",
    endDate: "2026-01-31",
  };
  const rows = [
    { id: 1, period: "2026-01", dueDate: "2026-01-01", expected: "1000", paid: "1000", notes: null },
    { id: 2, period: "2026-02", dueDate: "2026-02-01", expected: "1000", paid: "100", notes: null },
  ];
  const payment = (id, kind, status) => ({
    id,
    date: "2026-01-01",
    period: "2026-01",
    amount: "100",
    currency: "USD",
    kind,
    status,
    voucherId: 99,
    notes: null,
  });
  const statement = {
    tenant,
    monthlyRent: "1000",
    guaranteeRequired: "500",
    guaranteePostedAmount: "500",
    guaranteePostedToStatement: false,
    ...formerRentLedger(rows, tenant.endDate),
    payments: [
      payment(1, "Rent", "POSTED"),
      payment(2, "Rent", "SCHEDULED"),
      payment(3, "Guarantee receipt", "POSTED"),
      payment(4, "Rent", "VOID"),
      payment(5, "Guarantee applied to rent", "HISTORICAL"),
    ],
  };
  const result = formerLedgerView(statement, { id: 999, tenantName: "Current tenant" });
  assert.equal(result.contract.id, 28);
  assert.equal(result.contract.tenantName, "Former tenant");
  assert.equal(result.contract.status, "ENDED");
  assert.equal(result.ledger[1].expectedAsOf, 0);
  assert.equal(result.ledger[1].allPostedPaid, 100);
  assert.equal(result.ledger[1].isDue, false);
  assert.equal(statement.balance, "-100.00");
  assert.deepEqual(
    result.postedPayments.map((p) => p.id),
    [1, 5]
  );
  assert.deepEqual(
    result.scheduledPayments.map((p) => p.id),
    [2]
  );
  assert.deepEqual(
    result.guaranteePayments.map((p) => p.id),
    [3]
  );
  assert.match(result.postedPayments[0].notes, /Voucher #99/);
});
test("history is wired into both occupied and vacant units and uses ended-contract scoped read-only exports", () => {
  const read = (name) => readFileSync(new URL("../client/src/pages/properties/" + name, import.meta.url), "utf8");
  assert.doesNotMatch(read("PropertiesRentalsHub.tsx"), /FormerTenants|former-tenants/);
  const components = "property-rental/components/";
  for (const file of ["VacantUnitActionTabs.tsx", "UnitContractActionTabParts.tsx"])
    assert.match(read(components + file), /<FormerTenantHistory/);
  assert.match(read(components + "FormerTenantHistory.tsx"), /readOnly formerStatement=\{data\}/);
  assert.match(read(components + "useLedgerViewState.tsx"), /formerContractId=\$\{formerStatement.tenant.contractId\}/);
});
