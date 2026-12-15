import assert from "node:assert/strict";
import test from "node:test";
import { recordReversedChargeRemovalsSql, visibleVoucherChargeSql, removeRetiredLocalChargeSql, visibleDaybookChargeSql } from "../server/services/intercompany/retiredLocalChargeDaybook.ts";

test("only the exact, permanently retired local payment leaves Daybook", {
  skip: !process.env.DATABASE_URL && !process.env.TEST_PGLITE,
}, async () => {
  const embedded = process.env.TEST_PGLITE === "1";
  const db = embedded ? new (await import("@electric-sql/pglite")).PGlite()
    : new (await import("pg")).Client({ connectionString: process.env.DATABASE_URL });
  if (!embedded) await db.connect();
  try {
    const setup = `
      CREATE TEMP TABLE vouchers(id int, company_id int, optional boolean, deleted_at timestamp,
        voucher_type text, source_module text, posted_by_engine boolean, reversal_of_voucher_id int);
      CREATE TEMP TABLE intercompany_receipt_local_charge_vouchers(voucher_id int, destination_company_id int,
        trade_id int, receipt_generation text);
      CREATE TEMP TABLE intercompany_destination_receipts(id int, local_charge_voucher_id int, trade_id int,
        destination_company_id int, relationship_id int, accounting_basis text);
      CREATE TEMP TABLE intercompany_audit_events(id serial, event_key text unique, relationship_id int,
        source_company_id int, actor_user_id text, event_type text, source_reference text, payload jsonb);
      INSERT INTO vouchers SELECT i, 7, i <> 3, null, 'Payment', 'INTERCOMPANY_CONTAINER', true, null
        FROM generate_series(1,5) i;
      INSERT INTO intercompany_receipt_local_charge_vouchers VALUES
        (1,7,10,''),(2,7,10,''),(3,7,10,'new'),(4,7,10,'new');
      INSERT INTO intercompany_destination_receipts VALUES
        (20,1,10,7,9,'historical-periodic'),(21,3,10,7,9,'historical-periodic');`;
    if (embedded) await db.exec(setup);
    else await db.query(setup);
    const temp = sql => sql.replaceAll("public.", "pg_temp.");
    const remove = async (id, company = 7) =>
      (await db.query(temp(removeRetiredLocalChargeSql), [company, id, "admin"])).rows.length;
    assert.equal(await remove(2), 0, "suspension alone is insufficient");
    await db.query(`INSERT INTO intercompany_audit_events(event_key,relationship_id,event_type,payload)
      VALUES ('ic-linked-receipt-reversed:20',9,'intercompany-linked-receipt-reversed',
        '{"mode":"periodic-same-day-void","retiredVoucherIds":[1,2]}')`);
    const visible = async () => (await db.query(
      "SELECT id FROM pg_temp.vouchers WHERE " + temp(visibleVoucherChargeSql) + " ORDER BY id"
    )).rows.map(row => row.id);
    assert.deepEqual(await visible(), [3,4,5], "earlier reversal without manual deletion");
    assert.equal(await remove(2, 8), 0);
    assert.equal(await remove(3), 0, "posted replacement");
    assert.equal(await remove(4), 0, "different receipt generation");
    assert.equal(await remove(5), 0, "unrelated intercompany payment");
    await db.query("BEGIN");
    assert.equal(await remove(2), 1);
    await db.query("ROLLBACK");
    const automatic = async company => (await db.query(temp(recordReversedChargeRemovalsSql) +
      "1 AND v.company_id = $1 ON CONFLICT (event_key) DO NOTHING RETURNING id", [company])).rows.length;
    assert.equal(await automatic(8), 0);
    assert.equal(await automatic(7), 2);
    assert.equal(await automatic(7), 0);
    assert.deepEqual(await visible(), [3,4,5], "posted replacement and temporary hold survive");
    assert.equal(await remove(2), 0, "no duplicate removal");
    const result = await db.query("SELECT v.id FROM pg_temp.vouchers v WHERE " + temp(visibleDaybookChargeSql) + " ORDER BY v.id");
    assert.deepEqual(result.rows.map(row => row.id), [3,4,5]);
    assert.equal((await db.query("SELECT id FROM pg_temp.vouchers WHERE deleted_at IS NULL")).rows.length, 5);
  } finally {
    if (embedded) await db.close();
    else await db.end();
  }
});
