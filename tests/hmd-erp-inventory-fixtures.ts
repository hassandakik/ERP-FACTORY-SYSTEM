import type { PoolClient } from "pg";
import type { Json } from "hmd-system-connector/security";
import { expect } from "vitest";
export async function inventoryFixture(
  db: PoolClient,
  companyId: number,
  loaded: boolean
): Promise<Record<string, Json>> {
  const item = (
    await db.query("insert into stock_items(company_id,code,name,uom) values($1,'TEES','Shirts','Bale') returning id", [
      companyId,
    ])
  ).rows[0].id;
  if (loaded) {
    const supplier = await db.query(
      "insert into suppliers(company_id,code,legal_name,email) values($1,'LOAD','Fixture','fixture@example.invalid') returning id",
      [companyId]
    );
    const container = await db.query(
      "insert into containers(company_id,container_number,import_date,supplier_id) values($1,'LOAD01',current_date,$2) returning id",
      [companyId, supplier.rows[0].id]
    );
    return { containerId: container.rows[0].id, barcode: "TEES", qty: 2, weightPerBale: "45", pricePerBale: "20" };
  }
  const [src, dst] = (
    await db.query("insert into locations(company_id,code,name) values($1,'L1','From'),($1,'L2','To') returning id", [
      companyId,
    ])
  ).rows;
  await db.query(
    "insert into inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value) values($1,$2,$3,5,20,100)",
    [companyId, src.id, item]
  );
  const voucher = await db.query(
    "insert into vouchers(company_id,voucher_type,voucher_date,effective_date,voucher_number,total_amount,source_module,currency,optional) values($1,'Stock Transfer','2025-01-01','2025-01-01','TRANSFER01',40,'ERP','USD',true) returning id",
    [companyId]
  );
  const t = await db.query(
    "insert into stock_transfer_vouchers(voucher_id,source_location_id,destination_location_id) values($1,$2,$3) returning id",
    [voucher.rows[0].id, src.id, dst.id]
  );
  const transferId = t.rows[0].id;
  await db.query(
    "insert into stock_transfer_items(transfer_id,stock_item_id,source_location_id,quantity,rate,total_amount) values($1,$2,$3,2,20,40)",
    [transferId, item, src.id]
  );
  return { transferId };
}
export async function verifyInventory(db: PoolClient, companyId: number, request: Record<string, Json>) {
  if (request.containerId) {
    expect(
      (
        await db.query("select barcode,item_name,qty from supplier_container_loaded_items where container_id=$1", [
          request.containerId,
        ])
      ).rows
    ).toEqual([{ barcode: "TEES", item_name: "Shirts", qty: "2.000" }]);
    return;
  }
  expect(
    (
      await db.query(
        "select i.quantity from inventory i join stock_items s on s.id=i.stock_item_id where i.company_id=$1 and s.code='TEES' order by i.location_id",
        [companyId]
      )
    ).rows.map((r) => Number(r.quantity))
  ).toEqual([3, 2]);
}
export async function purchasingFixture(
  db: PoolClient,
  companyId: number,
  kind: string
): Promise<Record<string, Json>> {
  const supplierId = (
    await db.query(
      "insert into suppliers(company_id,code,legal_name,email) values($1,'SUP','Fixture','fixture@example.invalid') returning id",
      [companyId]
    )
  ).rows[0].id;
  if (kind === "create")
    return {
      containerNumber: "SHIP01",
      supplierId,
      importDate: "2025-01-01",
      itemName: "Shirts",
      ratePerKg: "0.35",
      totalKg: "1000.5",
    };
  const containerId = (
    await db.query(
      "insert into containers(company_id,container_number,import_date,supplier_id) values($1,'EMPTY01','2025-01-01',$2) returning id",
      [companyId, supplierId]
    )
  ).rows[0].id;
  if (kind === "po") {
    const po = await db.query(
      "insert into purchase_orders(company_id,po_number,container_id,supplier_id) values($1,'A',$2,$3),($1,'B',$2,$3) returning id",
      [companyId, containerId, supplierId]
    );
    return { purchaseOrderId: po.rows[0].id };
  }
  return { containerId };
}
export async function verifyPurchasing(db: PoolClient, companyId: number, kind: string) {
  const containers = await db.query("select id from containers where company_id=$1", [companyId]);
  expect(containers.rowCount).toBe(kind === "delete" ? 0 : 1);
  if (kind === "po")
    expect((await db.query("select po_number from purchase_orders where company_id=$1", [companyId])).rows).toEqual([
      { po_number: "B" },
    ]);
  if (kind === "create")
    expect(
      (
        await db.query("select total_amount from vouchers where company_id=$1 and voucher_type='Purchase'", [companyId])
      ).rows.map((r) => Number(r.total_amount))
    ).toEqual([350.18]);
}
