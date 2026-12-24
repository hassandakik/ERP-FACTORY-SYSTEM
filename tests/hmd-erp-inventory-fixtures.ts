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
export async function saleFixture(
  db: PoolClient,
  c: number,
  cash: number,
  resource: string,
  fx = "USD"
): Promise<Record<string, Json>> {
  await inventoryFixture(db, c, false);
  const { location_id: locationId, stock_item_id: item } = (
    await db.query("select location_id,stock_item_id from inventory where company_id=$1", [c])
  ).rows[0];
  const rev = (
    await db.query(
      "insert into ledger_accounts(company_id,code,name,account_type) values($1,'SALES_REV','Sales Revenue','Income') returning id",
      [c]
    )
  ).rows[0].id;
  if (fx !== "USD" && resource === "erp.sales.pos-import") {
    await db.query("update companies set display_currency=$2,base_currency='USD' where id=$1", [c, fx]);
    await db.query(
      "insert into exchange_rates(company_id,from_currency,to_currency,rate,effective_date) values($1,'USD',$2,25,'2025-01-01')",
      [c, fx]
    );
    return {
      saleDate: "2025-01-01",
      locationId,
      cashAccountId: cash,
      reference: "TEST",
      currency: fx,
      exchangeRate: "25",
      items: [{ quantity: 1, barcode: "TEES", rate: "30", originalCurrencyRate: "750" }],
    };
  }
  if (resource === "erp.sales.pos-import")
    await db.query("insert into stock_item_code_aliases(company_id,stock_item_id,alias_code) values($1,$2,'ALT')", [
      c,
      item,
    ]);
  if (resource === "erp.sales.pos-import")
    return {
      saleDate: "2025-01-01",
      locationId,
      cashAccountId: cash,
      reference: "TEST",
      items: [{ quantity: 1, barcode: "ALT", rate: "30" }],
    };
  const voucherId = (
    await db.query(
      "insert into vouchers(company_id,voucher_number,voucher_type,voucher_date,effective_date,total_amount,currency,location_id,description,is_credit_sale,source_module) values($1,'TESTSALE','Sales','2025-01-01','2025-01-01',60,'USD',$2,'Test',false,'ERP') returning id",
      [c, locationId]
    )
  ).rows[0].id;
  await db.query(
    "insert into voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) values ($1,$2,$3,60,0),($1,$2,$4,0,60)",
    [c, voucherId, cash, rev]
  );
  if (fx === "BANK") {
    const bank = (
      await db.query(
        "insert into bank_accounts(company_id,code,name,bank_name,account_number) values($1,'TSTBANK','Fixture','Demo','000') returning id",
        [c]
      )
    ).rows[0].id;
    await db.query(
      "update voucher_entries set bank_account_id=$2,ledger_account_id=null where voucher_id=$1 and debit_amount>0",
      [voucherId, bank]
    );
  } else if (fx === "CREDIT") {
    await db.query("update vouchers set is_credit_sale=true where id=$1", [voucherId]);
  } else if (fx !== "USD") {
    await db.query("update vouchers set currency=$2,exchange_rate=25 where id=$1", [voucherId, fx]);
  }
  const saleItemId = (
    await db.query(
      "insert into sales_items(voucher_id,stock_item_id,quantity,selling_price,cost_price,total_sales,total_cost,profit) values($1,$2,1,30,20,30,20,10),($1,$2,1,30,20,30,20,10) returning id",
      [voucherId, item]
    )
  ).rows[0].id;
  if (resource !== "erp.sales.item-replacement") return { voucherId, saleItemId, price: "32" };
  const replacementStockItemId = (
    await db.query("insert into stock_items(company_id,code,name,uom) values($1,'NEW','New','Bale') returning id", [c])
  ).rows[0].id;
  await db.query(
    "insert into inventory(company_id,location_id,stock_item_id,quantity,average_rate,total_value) values($1,$2,$3,5,20,100)",
    [c, locationId, replacementStockItemId]
  );
  return { voucherId, saleItemId, replacementStockItemId };
}

export async function destinationFixture(db: PoolClient, c: number, u: string): Promise<Record<string, Json>> {
  const { transferId } = await inventoryFixture(db, c, false);
  const { destination_location_id: locationId, source_location_id: source } = (
    await db.query("select * from stock_transfer_vouchers where id=$1", [transferId])
  ).rows[0];
  await db.query(
    "update user_company_roles set role='POS',assigned_location_id=$3 where company_id=$1 and user_id=$2",
    [c, u, locationId]
  );
  await db.query("insert into user_locations(company_id,user_id,location_id) values($1,$2,$3)", [c, u, locationId]);
  const g = (
    await db.query(
      "insert into stock_transfer_export_wa_groups(company_id,name,chat_id) values($1,'Test','invalid-test') returning id",
      [c]
    )
  ).rows[0].id;
  await db.query("insert into pos_transfer_approval_settings(company_id,user_id,group_id) values($1,$2,$3)", [c, u, g]);
  const revisionId = (
    await db.query(
      "insert into stock_transfer_revisions(transfer_id,revision_number,created_by,optional) values($1,1,'other',true) returning id",
      [transferId]
    )
  ).rows[0].id;
  await db.query(
    "insert into stock_transfer_revision_items(revision_id,stock_item_id,stock_item_name,source_location_id,original_quantity,new_quantity,delta) select $1,stock_item_id,'Shirts',$2,2,3,1 from stock_transfer_items where transfer_id=$3",
    [revisionId, source, transferId]
  );
  return { transferId, locationId, revisionId };
}

export async function transitFixture(
  db: PoolClient,
  companyId: number,
  tracking: boolean,
  posted = false,
  offloaded = false,
  editLines = false
): Promise<Record<string, Json>> {
  const supplier = (
    await db.query(
      "insert into suppliers(company_id,code,legal_name,email) values($1,'SHIP','Test','ship@example.invalid') returning id",
      [companyId]
    )
  ).rows[0].id;
  const containerId = (
    await db.query(
      "insert into containers(company_id,container_number,import_date,supplier_id) values($1,'TR01',current_date,$2) returning id",
      [companyId, supplier]
    )
  ).rows[0].id;
  if (tracking) {
    return {
      rows: [
        {
          containerId,
          containerNumber: "TR01",
          trackingLocation: "Port",
          transporter: "Carrier",
          docReceived: true,
          dutyFee: "80.25",
          transportFee: "0",
          eta: "2026-08-10",
        },
      ],
    };
  }
  const purchaseOrderId = (
    await db.query(
      "insert into purchase_orders(company_id,container_id,po_number,supplier_id,items_total,currency) values($1,$2,'PO1',$3,150,'USD') returning id",
      [companyId, containerId, supplier]
    )
  ).rows[0].id;
  if (posted) {
    const voucher = (
      await db.query(
        "insert into vouchers(company_id,voucher_type,voucher_number,voucher_date,total_amount,currency) values($1,'Purchase','P-OLD',current_date,150,'USD') returning id",
        [companyId]
      )
    ).rows[0].id;
    const account = (
      await db.query(
        "insert into ledger_accounts(company_id,code,name,account_type) values($1,'PURCHASES','Purchases','Expense') returning id",
        [companyId]
      )
    ).rows[0].id;
    await db.query(
      "insert into voucher_entries(voucher_id,ledger_account_id,supplier_id,debit_amount,credit_amount) values($1,$2,null,150,0),($1,null,$3,0,150)",
      [voucher, account, supplier]
    );
    await db.query("update purchase_orders set voucher_id=$2 where id=$1", [purchaseOrderId, voucher]);
  }
  if (editLines) {
    const stock = await db.query(
      "insert into stock_items(company_id,code,name,uom) values($1,'POTEST','Test','Bale') returning id",
      [companyId]
    );
    const item = await db.query(
      "insert into po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) values($1,$2,'Test',15,10,150) returning id",
      [purchaseOrderId, stock.rows[0].id]
    );
    return { purchaseOrderId, items: [{ lineId: item.rows[0].id, quantity: "12.500", rate: "14.50" }], freight: "10" };
  }
  if (offloaded) {
    await db.query("update containers set status='OFFLOADED',offload_date=current_date where id=$1", [containerId]);
    await db.query(
      "update vouchers set description='Purchase Order PO1 - Container TR01 (Offloaded)' where company_id=$1 and voucher_number='P-OLD'",
      [companyId]
    );
    const location = await db.query(
      "insert into locations(company_id,code,name) values($1,'RECEIPT','Receipt') returning id",
      [companyId]
    );
    await db.query(
      "insert into container_offloads(container_id,location_id,total_bales,additional_cost_per_bale,total_charges) values($1,$2,10,1,10)",
      [containerId, location.rows[0].id]
    );
    return { purchaseOrderId, poNumber: "PO2" };
  }
  return { purchaseOrderId, poNumber: "PO2", freight: "50.25", discount: "5" };
}

export async function stockInput(db: PoolClient, companyId: number, action: string): Promise<Record<string, Json>> {
  const stockGroupId = (
    await db.query("insert into stock_groups(company_id,code,name) values($1,'G','Group') returning id", [companyId])
  ).rows[0].id;
  const item = { stockGroupId, name: "Jacket", code: "J1", uom: "Bale" };
  if (action === "import")
    return {
      items: Array.from({ length: 155 }, (_, index) => ({
        ...item,
        code: "J" + index,
        name: "Jacket " + index,
      })),
    };
  if (action === "create") return item;
  const row = await db.query(
    "insert into stock_items(company_id,code,name,stock_group_id,uom) values($1,'J1','Jacket',$2,'Bale') returning id",
    [companyId, stockGroupId]
  );
  return { stockItemId: row.rows[0].id };
}
export async function verifyTransit(db: PoolClient, companyId: number, tracking: boolean, fx: string) {
  if (fx === "LINES") {
    expect(
      (
        await db.query(
          "select p.id from purchase_orders p join po_line_items l on p.id=l.po_id join vouchers v on v.id=p.voucher_id join containers c on c.id=p.container_id where p.company_id=$1 and p.items_total=181.25 and l.quantity=12.5 and l.rate=14.5 and l.line_total=181.25 and c.grand_total=191.25 and v.total_amount=191.25",
          [companyId]
        )
      ).rowCount
    ).toBe(1);
    return;
  }
  if (fx === "OFFLOADED") {
    expect(
      (
        await db.query(
          "select p.id from purchase_orders p join vouchers v on p.voucher_id=v.id join container_offloads o on o.container_id=p.container_id where p.company_id=$1 and p.po_number='PO2' and p.items_total=150 and v.total_amount=150 and v.description='Purchase Order PO2 - Container TR01 (Offloaded)' and o.total_bales=10 and o.total_charges=10",
          [companyId]
        )
      ).rowCount
    ).toBe(1);
    return;
  }
  expect(
    (
      await db.query(
        tracking
          ? "select id from containers where company_id=$1 and tracking_location='Port' and doc_received and duty_fee=80.25 and transport_fee=0 and eta='2026-08-10'"
          : "select id from purchase_orders where company_id=$1 and po_number='PO2' and freight=50.25 and discount=5",
        [companyId]
      )
    ).rowCount
  ).toBe(1);
}
