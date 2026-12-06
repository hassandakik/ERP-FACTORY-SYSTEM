import { Client } from "pg";
import { expect, it, vi } from "vitest";
import { PARENT_IMPORT_DESTINATION_SQL } from "../server/services/intercompany/parentImportDestinationRead";

vi.mock("../server/db", () => ({ pool: {} }));

it.skipIf(!process.env.DATABASE_URL)("attributes only the verified, in-scope parent import journal", async () => {
  const db = new Client({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false },
  });
  await db.connect();
  try {
    const fixture = `WITH companies(id,parent_company_id,name) AS (
 VALUES (1,NULL::int,'Parent'),(8,1,'KINSHASA'),(9,1,'Restricted')
), accounting_posting_requests(voucher_id,company_id,source_type,source_id,idempotency_key) AS (
 SELECT id,1,typ,src, 'infra:po-import:' || src FROM (VALUES
 (100,'po-import','8:valid:parent-intercompany'),
 (101,'adjustment','8:valid:parent-intercompany'),
 (102,'po-import','9:restricted:parent-intercompany'),
 (103,'po-import','8:wrong-supplier:parent-intercompany'),
 (104,'po-import','8:deleted-container:parent-intercompany'),
 (105,'po-import','8:dup:parent-intercompany'),
 (106,'po-import','8:deleted-purchase:parent-intercompany'),
 (107,'po-import','8:valid:other-phase')) AS m(id,typ,src)
), vouchers(id,company_id,voucher_type,optional,deleted_at) AS (
 SELECT n,1,'Journal',false,NULL::timestamp FROM generate_series(100,107) n
 UNION ALL
 SELECT n,CASE WHEN n=201 THEN 9 ELSE 8 END,'Purchase',false,CASE WHEN n=206 THEN current_timestamp ELSE NULL END
 FROM generate_series(200,206) n
), purchase_orders(company_id,po_number,supplier_id,container_id,voucher_id) AS (
 VALUES (8,'valid',5,300,200),(9,'restricted',5,301,201),(8,'wrong-supplier',6,302,202),
 (8,'deleted-container',5,303,203),(8,'dup',5,304,204),(8,'dup',5,305,205),(8,'deleted-purchase',5,306,206)
), containers(id,company_id,deleted_at) AS (
 SELECT n,CASE WHEN n=301 THEN 9 ELSE 8 END,CASE WHEN n=303 THEN current_timestamp ELSE NULL END
 FROM generate_series(300,306) n
)`;
    const expected = { voucherId: 100, destinationCompanyId: 8, destinationCompanyName: "KINSHASA" };
    const ids = [100, 101, 102, 103, 104, 105, 106, 107];
    const result = await db.query(fixture + PARENT_IMPORT_DESTINATION_SQL, [ids, [1, 8], 5]);
    expect(result.rows).toEqual([expected]);
    expect((await db.query(fixture + PARENT_IMPORT_DESTINATION_SQL, [ids, [1], 5])).rows).toEqual([]);
    expect((await db.query(fixture + PARENT_IMPORT_DESTINATION_SQL, [ids, [8], 5])).rows).toEqual([]);
    expect((await db.query(fixture + PARENT_IMPORT_DESTINATION_SQL, [[100], [1, 8], 6])).rows).toEqual([]);
  } finally {
    await db.end();
  }
});
