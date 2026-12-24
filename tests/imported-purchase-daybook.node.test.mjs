import assert from "node:assert/strict";
import test from "node:test";
import {
  revisedImportedPurchaseAmountSql,
  revisedHistoricalSourcePurchaseSql,
  visibleImportedPurchaseAdjustmentSql,
} from "../server/services/intercompany/importedPurchaseDaybook.ts";

test(
  "imported source purchase includes freight once across multiple POs and mirrors destination",
  {
    skip: !process.env.DATABASE_URL,
  },
  async () => {
    const { Client } = await import("pg");
    const db = new Client({ connectionString: process.env.DATABASE_URL });
    await db.connect();
    try {
      await db.query(`
      CREATE TEMP TABLE vouchers(id int, company_id int, voucher_type text, currency text, total_amount numeric,
        optional boolean DEFAULT false, deleted_at timestamp, source_module text DEFAULT 'INTERCOMPANY_CONTAINER');
      CREATE TEMP TABLE accounting_posting_requests(company_id int, voucher_id int, source_id text, source_type text);
      CREATE TEMP TABLE intercompany_trades(id int, physical_container_id int, state text, original_supplier_po_id int,
        destination_po_id int, source_company_id int, destination_company_id int);
      CREATE TEMP TABLE intercompany_trade_source_pos(trade_id int, source_po_id int);
      CREATE TEMP TABLE purchase_orders(id int, company_id int, container_id int, voucher_id int, items_total numeric,
        freight numeric, surcharge numeric, fumigation numeric, document_charges numeric, other_charges numeric, discount numeric);
      CREATE TEMP TABLE intercompany_trade_revisions(id bigint, trade_id int, state text, kind text, evidence jsonb,
        posted_voucher_ids int[]);
      INSERT INTO vouchers(id,company_id,voucher_type,currency,total_amount) VALUES
        (1,13,'Purchase','USD',41334.10),(2,1,'Purchase','USD',41334.10),
        (3,13,'Journal','USD',9029.89),(4,13,'Journal','USD',9029.89),(5,13,'Journal','USD',18059.78),
        (6,1,'Journal','USD',9029.89),(7,13,'Journal','USD',9029.89),(8,8,'Journal','USD',9029.89),
        (9,13,'Purchase','USD',40742.85),(10,13,'Purchase','USD',100);
      INSERT INTO purchase_orders VALUES
        (100,13,9,1,20000,4000,334.10,0,0,0,0),
        (101,13,9,1,21000,5029.89,0,0,0,0,0),
        (102,1,9,2,41000,9029.89,334.10,0,0,0,0),
        (103,13,10,9,40742.85,9029.89,0,0,0,0,0),
        (104,13,11,10,100,0,0,0,0,0,0);
      INSERT INTO intercompany_trades VALUES (10,9,'active',100,102,13,1),(11,10,'active',103,NULL,13,1),
        (12,11,'active',104,NULL,13,1);
      INSERT INTO intercompany_trade_source_pos VALUES (10,100),(10,101),(11,103),(12,104);
      INSERT INTO intercompany_trade_revisions VALUES
        (50,10,'completed','shared_invoice_confirm','{}',ARRAY[3,4,5,6,8]),
        (51,11,'completed','line_edit','{"historicalAdjustment":true}',ARRAY[7]),
        (52,12,'posting','line_edit','{"historicalAdjustment":true}',ARRAY[7]);
      INSERT INTO accounting_posting_requests VALUES
        (13,1,'27:9','ic-container-source-purchase'),(1,2,'27:9','ic-container-destination'),
        (13,3,'50:100','ic-phase3-source-adjustment'),(13,4,'50','ic-phase3-source-sale'),
        (13,5,'50','ic-phase3-source-cost'),(1,6,'50','ic-phase3-destination-git'),
        (13,7,'50:100','ic-phase3-source-adjustment'),(8,8,'50','ic-phase3-destination-git'),
        (13,9,'10','properties-historical-otw-source-po'),(13,10,'11','properties-historical-otw-source-po');
    `);
      const before = (await db.query("SELECT * FROM vouchers ORDER BY id")).rows;
      const result = (
        await db.query(`SELECT v.id, (${revisedImportedPurchaseAmountSql})::text AS amount,
      ${revisedHistoricalSourcePurchaseSql} AS show_historical FROM vouchers v
      WHERE ${visibleImportedPurchaseAdjustmentSql} ORDER BY v.id`)
      ).rows;
      assert.deepEqual(
        result.map((r) => r.id),
        [1, 2, 7, 8, 9, 10]
      );
      assert.equal(result[0].amount, "50363.99");
      assert.equal(result[1].amount, "50363.99");
      assert.equal(result.find((r) => r.id === 9).show_historical, true);
      assert.equal(result.find((r) => r.id === 10).show_historical, false);
      assert.deepEqual((await db.query("SELECT * FROM vouchers ORDER BY id")).rows, before);
    } finally {
      await db.end();
    }
  }
);
