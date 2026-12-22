import test from "node:test";
import assert from "node:assert/strict";
import { statementPeriods } from "../server/services/rental/statementPeriods.ts";

const row = (month, expectedAmount, paidAmount) => ({ id: month, year: 2026, month, expectedAmount, paidAmount, notes: null });
const rows = [row(10, "0", "0"), row(11, "2950", "5900"), row(12, "2950", "0")];
const receipts = ["2026-12-05", "2026-10-28"].map((paymentDate, id) => ({
  id, paymentDate, ledgerRowId: 11, amount: "2950", postingStatus: "POSTED", forYear: 2026, forMonth: 11,
}));
const project = (payments = receipts, ledger = rows, reserved = false) =>
  statementPeriods(ledger, payments, "2026-11-01", "2026-12-22",
    (year, month) => [year, month, "01"].join("-"), (r) => Number(r.paidAmount), () => reserved);

test("advance covers November and the December receipt covers December", () => {
  const result = project();
  assert.deepEqual(result.ledger.map((r) => [r.month, Number(r.paidAmount)]), [[11, 2950], [12, 2950]]);
  assert.deepEqual(result.payments.map((p) => [p.paymentDate, p.forMonth]), [["2026-12-05", 12], ["2026-10-28", 11]]);
  assert.equal(receipts[0].ledgerRowId, 11);
  assert.equal(rows[1].paidAmount, "5900");
  assert.equal(project(result.payments, result.ledger).adjusted.size, 0);
});

test("preserve scheduled, partial, already covered and meaningful pre-contract activity", () => {
  assert.equal(project(receipts, rows, true).adjusted.size, 0);
  assert.equal(project([{ ...receipts[0], amount: "200" }, receipts[1]]).adjusted.size, 0);
  assert.equal(project(receipts, [...rows.slice(0, 2), row(12, "2950", "50")]).adjusted.size, 0);
  assert.equal(project(receipts, [row(10, "0", "50"), ...rows.slice(1)]).ledger.length, 3);
});
