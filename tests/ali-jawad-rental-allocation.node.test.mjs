import test from "node:test";
import assert from "node:assert/strict";
import { repairAliJawadRentalAllocation } from "../server/startup/repairAliJawadRentalAllocation.mjs";

function fixture({ repaired = false, changedJournal = false } = {}) {
  const writes = [];
  const client = { async query(sql, args) {
    if (sql.includes("current_setting")) return { rows: [{ company: null }] };
    if (sql.includes("set_config") || sql.includes("advisory_xact_lock")) return { rows: [] };
    if (sql.includes("SELECT id FROM property_contracts")) return { rows: [{ id: 42 }] };
    if (sql.includes("SELECT id FROM property_payments")) return { rows: repaired ? [] : [{ id: 447 }, { id: 554 }] };
    if (sql.includes("SELECT id FROM property_monthly_ledger")) return { rows: [{ id: 913605 }, { id: 921398 }] };
    if (sql.includes("SELECT v.id FROM vouchers")) return { rows: [16761, 16762, 18635, 19240].map(id => ({ id })) };
    if (sql.includes("FROM voucher_entries")) return { rows: [{ count: 8, matched: changedJournal ? 7 : 8 }] };
    if (sql.includes("UPDATE property_")) { writes.push(sql); return { rowCount: 1 }; }
    throw new Error("Unexpected query: " + sql);
  }};
  return { client, writes };
}

test("relinks verified November and December receipts and recognition without voucher changes", async () => {
  const { client, writes } = fixture();
  assert.equal(await repairAliJawadRentalAllocation(client), 1);
  assert.equal(writes.length, 3);
  assert.match(writes[0], /accrual_voucher_id=16762/);
  assert.match(writes[1], /month=12, expected_amount=2950/);
  assert.match(writes[1], /accrual_voucher_id=18635/);
  assert.match(writes[2], /ledger_row_id=913605, for_month=12/);
});

test("already corrected or changed voucher evidence cannot cause a second repair", async () => {
  for (const options of [{ repaired: true }, { changedJournal: true }]) {
    const { client, writes } = fixture(options);
    assert.equal(await repairAliJawadRentalAllocation(client), 0);
    assert.equal(writes.length, 0);
  }
});
