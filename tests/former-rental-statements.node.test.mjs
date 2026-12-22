import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { formerRentLedger, formerStatementTables } from "../shared/formerRentalStatement.ts";

const row = (id, date, expected, paid) => ({
  id,
  period: date.slice(0, 7),
  dueDate: date,
  expected,
  paid,
  notes: null,
});
test("ended contract stops charging at its actual end date and retains prepaid credit", () => {
  const result = formerRentLedger(
    [
      row(1, "2026-04-15", "3700.00", "3700.00"),
      row(2, "2026-05-15", "3700.00", "3700.00"),
      row(3, "2026-06-15", "3700.00", "100.00"),
    ],
    "2026-05-15"
  );
  assert.equal(result.totalExpected, "7400.00");
  assert.equal(result.totalPaid, "7500.00");
  assert.equal(result.balance, "-100.00");
  assert.equal(result.ledger[2].expected, "0.00");
});
test("preserves recorded cents and zero-balance ended contracts without synthesizing periods", () => {
  assert.equal(
    formerRentLedger([row(1, "2026-01-01", "0.30", "0.10"), row(2, "2026-02-01", "0.10", "0.30")], "2026-02-01")
      .balance,
    "0.00"
  );
  assert.deepEqual(formerRentLedger([], "2026-02-01"), {
    ledger: [],
    totalExpected: "0.00",
    totalPaid: "0.00",
    balance: "0.00",
  });
});
test("export renders uncertain guarantee evidence without making up a balance", () => {
  const tenant = {
    companyId: 13,
    contractId: 28,
    unitId: 39,
    tenantName: "Old tenant",
    unitNumber: "A",
    locationGroup: "Group",
    unitType: "WAREHOUSE",
    currency: "USD",
    startDate: "2026-01-01",
    endDate: "2026-05-05",
  };
  const s = {
    tenant,
    monthlyRent: "1000",
    guaranteeRequired: "8000",
    guaranteePostedAmount: "8000",
    guaranteePostedToStatement: false,
    guaranteeReceipts: "0",
    guaranteeRefunds: "0",
    guaranteeApplied: "0",
    guaranteeNet: null,
    notes: null,
    statementNote: null,
    allocationMismatch: false,
    ...formerRentLedger([], tenant.endDate),
    payments: [],
    guaranteeVouchers: [],
  };
  const tables = formerStatementTables(s);
  assert.equal(tables[0].rows.find((r) => r[0] === "Net matched guarantee vouchers (USD)")[1], "Not verified");
  assert.equal(tables[2].rows.length, 0);
});
test("archive read scope is by selected company, ended status, contract and unit and never posts", () => {
  const source = readFileSync(new URL("../server/services/rental/formerTenantReads.ts", import.meta.url), "utf8");
  for (const snippet of [
    "eq(propertyContracts.companyId, companyId)",
    'eq(propertyContracts.module, "PROPERTIES")',
    'eq(propertyContracts.status, "ENDED")',
    "eq(propertyContracts.id, contractId)",
    "eq(propertyContracts.unitId, unitId)",
  ])
    assert.ok(source.includes(snippet));
  assert.doesNotMatch(source, /\bdb\.(insert|update|delete|execute|transaction)\(/);
});
