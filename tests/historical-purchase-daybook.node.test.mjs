import assert from "node:assert/strict";
import test from "node:test";
import {
  visibleHistoricalPurchaseAdjustmentSql,
  historicalPurchaseDaybookAmountSql,
  historicalOriginalPurchaseDaybookAmountSql,
} from "../server/services/intercompany/historicalPurchaseDaybook.ts";

test(
  "completed historical freight folds into original PO display on both companies; ledger is unchanged",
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
        destination_po_id int, source_company_id int, destination_company_id int, relationship_id int);
      CREATE TEMP TABLE intercompany_audit_events(source_reference text, source_company_id int, relationship_id int, event_key text, event_type text, payload jsonb);
      CREATE TEMP TABLE purchase_orders(id int, company_id int, container_id int, voucher_id int);
      CREATE TEMP TABLE intercompany_trade_revisions(id bigint, trade_id int, state text, kind text, evidence jsonb,
        posted_voucher_ids int[], amount_after numeric, revision_number int);
      INSERT INTO vouchers(id,company_id,voucher_type,currency,total_amount) VALUES
        (1,13,'Purchase','USD',40742.85),(2,1,'Purchase','USD',40742.85),
        (3,13,'Journal','USD',9029.89),(4,13,'Journal','USD',9029.89),
        (5,13,'Journal','USD',18059.78),(6,1,'Journal','USD',9029.89),
        (7,1,'Payment','USD',9029.89),(8,1,'Journal','USD',9029.89),
        (9,8,'Journal','USD',9029.89),(10,1,'Purchase','USD',500),
        (11,1,'Journal','USD',5),(12,1,'Journal','USD',77),(13,1,'Purchase','USD',40742.85);
      INSERT INTO purchase_orders VALUES (100,13,9,1),(101,1,9,2);
      INSERT INTO intercompany_trades VALUES (10,9,'active',100,101,13,1,22);
      INSERT INTO intercompany_audit_events VALUES ('10',13,22,'properties-historical-otw:v1:9','properties-historical-otw-converted',
        '{"manifest":{"version":"historical-po-source-manifest-v2","destinationPoId":101,"destinationPurchaseVoucherId":2,"originalPo":{"id":101,"voucherId":13}}}');
      INSERT INTO intercompany_trade_revisions VALUES
        (50,10,'completed','line_edit','{"historicalAdjustment":true,"costAdjustment":{"version":3}}',ARRAY[3,4,5,6,9,12],49772.74,2),
        (51,10,'posting','line_edit','{"historicalAdjustment":true,"costAdjustment":{"version":3}}',ARRAY[11],50000,3);
      INSERT INTO accounting_posting_requests VALUES
        (13,3,'50','ic-historical-cost-v3-freight-4778'),(13,4,'50','ic-historical-cost-v3-resale'),
        (13,5,'50','ic-historical-cost-v3-net-cost'),(1,6,'50','ic-historical-cost-v3-destination'),
        (1,7,'50','ic-historical-cost-v3-destination'),(1,8,'50','ic-historical-cost-v3-destination'),
        (8,9,'50','ic-historical-cost-v3-destination'),(1,11,'51','ic-historical-cost-v3-destination'),
        (1,12,'50','ic-historical-cost-v3-resale');
    `);
      const visible = async () =>
        (
          await db.query(`
      SELECT v.id, (${historicalPurchaseDaybookAmountSql})::text AS amount FROM vouchers v
      WHERE ${visibleHistoricalPurchaseAdjustmentSql} ORDER BY v.id
    `)
        ).rows;
      const ledger = () => db.query("SELECT * FROM vouchers ORDER BY id");
      const before = await ledger();
      assert.deepEqual(await visible(), [
        { id: 1, amount: "49772.74" },
        { id: 2, amount: "49772.74" },
        { id: 7, amount: "9029.89" },
        { id: 8, amount: "9029.89" },
        { id: 9, amount: "9029.89" },
        { id: 10, amount: "500" },
        { id: 11, amount: "5" },
        { id: 12, amount: "77" },
        { id: 13, amount: "40742.85" },
      ]);
      assert.equal(
        (
          await db.query(
            `SELECT (${historicalOriginalPurchaseDaybookAmountSql})::text AS amount FROM vouchers v WHERE id=13`
          )
        ).rows[0].amount,
        "49772.74"
      );
      assert.deepEqual((await ledger()).rows, before.rows, "display must not rewrite any voucher");
      await db.query("UPDATE vouchers SET optional = true WHERE id = 2");
      assert.ok(
        (await visible()).some((row) => row.id === 6),
        "keep adjustment visible if no active original purchase"
      );
      await db.query("UPDATE vouchers SET optional = false WHERE id = 2");
      await db.query("UPDATE intercompany_trade_revisions SET state = 'completed', amount_after = 49800 WHERE id = 51");
      assert.equal((await visible()).find((row) => row.id === 2).amount, "49800", "latest completed revision wins");
    } finally {
      await db.end();
    }
  }
);
