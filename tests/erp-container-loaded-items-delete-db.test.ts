import type { PoolClient } from "pg";
import { describe, expect, it } from "vitest";
import { deleteContainer } from "../server/storage/containers-store/container-delete";
import { withRolledBackPool } from "./helpers/routedPoolClient";

let seq = 0;

async function fixture(client: PoolClient, loadedRows: number) {
  const tag = `CD${process.pid}${Date.now().toString(36)}${++seq}`;
  const companyId = Number(
    (await client.query("INSERT INTO companies(code,name) VALUES($1,$2) RETURNING id", [tag, tag])).rows[0].id
  );
  // The routed pool bypasses the normal request connection scope.
  await client.query("SELECT set_config('app.current_company_id',$1,true)", [String(companyId)]);
  const supplierId = Number(
    (
      await client.query(
        "INSERT INTO suppliers(company_id,code,legal_name,email) VALUES($1,$2,'Mill','mill@x.test') RETURNING id",
        [companyId, tag]
      )
    ).rows[0].id
  );
  const id = Number(
    (
      await client.query(
        "INSERT INTO containers(company_id,container_number,supplier_id,import_date) VALUES($1,$2,$3,'2026-10-07') RETURNING id",
        [companyId, tag, supplierId]
      )
    ).rows[0].id
  );
  await client.query("INSERT INTO purchase_orders(company_id,po_number,container_id,supplier_id) VALUES($1,$2,$3,$4)", [
    companyId,
    tag,
    id,
    supplierId,
  ]);
  await client.query("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',100)", [id]);
  await client.query(
    "INSERT INTO import_logs(file_name,file_hash,row_count,container_id,status) VALUES($1,$1,$2,$3,'Success')",
    [tag, loadedRows, id]
  );
  await client.query(
    `INSERT INTO supplier_container_loaded_items(container_id,barcode,qty)
     SELECT $1,'TEST-' || n,1 FROM generate_series(1,$2::int) n`,
    [id, loadedRows]
  );
  return { id, tag, companyId, supplierId };
}

async function counts(client: PoolClient, id: number) {
  return (
    await client.query(
      `SELECT
         (SELECT count(*)::int FROM containers WHERE id=$1) AS containers,
         (SELECT count(*)::int FROM supplier_container_loaded_items WHERE container_id=$1) AS loaded,
         (SELECT count(*)::int FROM purchase_orders WHERE container_id=$1) AS pos,
         (SELECT count(*)::int FROM container_charges WHERE container_id=$1) AS charges,
         (SELECT count(*)::int FROM import_logs WHERE container_id=$1) AS imports`,
      [id]
    )
  ).rows[0];
}

describe("ERP container deletion with imported supplier loading rows", () => {
  it("cleans up 107 loaded rows and frees the number and import hash for another company", async () => {
    await withRolledBackPool(async (client) => {
      const target = await fixture(client, 107);
      const other = await fixture(client, 2);
      expect(await counts(client, target.id)).toEqual({ containers: 1, loaded: 107, pos: 1, charges: 1, imports: 1 });

      await client.query("SELECT set_config('app.current_company_id',$1,true)", [String(target.companyId)]);
      await deleteContainer(target.id);
      expect(await counts(client, target.id)).toEqual({ containers: 0, loaded: 0, pos: 0, charges: 0, imports: 0 });
      expect(await counts(client, other.id)).toEqual({ containers: 1, loaded: 2, pos: 1, charges: 1, imports: 1 });

      await client.query("SELECT set_config('app.current_company_id',$1,true)", [String(other.companyId)]);
      const replacement = await client.query(
        "INSERT INTO containers(company_id,container_number,supplier_id,import_date) VALUES($1,$2,$3,'2026-10-07') RETURNING id",
        [other.companyId, target.tag, other.supplierId]
      );
      await client.query(
        "INSERT INTO import_logs(file_name,file_hash,row_count,container_id,status) VALUES($1,$1,107,$2,'Success')",
        [target.tag, replacement.rows[0].id]
      );
      expect(replacement.rows[0].id).not.toBe(target.id);
    });
  });

  it("rolls back the loaded rows and parent if the transactional audit fails", async () => {
    await withRolledBackPool(async (client) => {
      const target = await fixture(client, 107);
      const before = await counts(client, target.id);

      await expect(
        deleteContainer(target.id, null, async () => {
          throw new Error("test audit failure");
        })
      ).rejects.toThrow("test audit failure");
      expect(await counts(client, target.id)).toEqual(before);
    });
  });
});
