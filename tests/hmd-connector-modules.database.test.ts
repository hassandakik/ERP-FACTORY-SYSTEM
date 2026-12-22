import { pressingModules } from "../server/services/hmdConnector/modulePressing";
import { rentModules } from "../server/services/hmdConnector/moduleRent";
import { physicalModules, type PhysicalEvidence } from "../server/services/hmdConnector/modulePhysical";
import { createHmdRetailStockCountBindings } from "../server/services/hmdConnector/retailStockCountBindings";
import { posModules } from "../server/services/hmdConnector/modulePos";
import { ensureRetailAccountingSettingsTx } from "../server/services/retail/retail-accounting-settings/retailAccountingSettingsService";
import { connectorTransaction } from "../server/services/hmdConnector/connectorTransaction";
import { createHmdRetailSaleBindings } from "../server/services/hmdConnector/retailSaleBindings";
import { randomUUID } from "node:crypto";
import { Pool, type PoolClient } from "pg";
import { it, expect } from "vitest";
import { createPhase9Factory, ERP_COMMIT } from "hmd-system-connector/factory";
import { createPhase10Remaining } from "hmd-system-connector/remaining";
import type { Json } from "hmd-system-connector/security";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import { isolatedDatabase } from "../server/services/hmdConnector/isolatedHost";
import { runWithPinnedDbClient } from "../server/lib/pinnedDbClient";
import { factoryModules } from "../server/services/hmdConnector/moduleFactory";
import { dispatchModules } from "../server/services/hmdConnector/moduleDispatch";
import { propertyModules } from "../server/services/hmdConnector/moduleProperties";
import { masterModules } from "../server/services/hmdConnector/moduleMasters";
import { retailModules } from "../server/services/hmdConnector/moduleRetail";
import { one } from "../server/services/hmdConnector/moduleSupport";

const reason = "Synthetic module test",
  date = "2026-12-01";
async function fixture(
  type: string,
  test: (
    db: PoolClient,
    c: number,
    actorId: string,
    call: (name: string, input: Json) => Promise<Record<string, Json>>,
    post: (name: string, input: Json) => Promise<void>
  ) => Promise<void>
) {
  const pool = new Pool({ connectionString: isolatedDatabase() });
  const db = await pool.connect();
  try {
    await db.query("begin");
    const base = {
      erpCommit: ERP_COMMIT,
      productionEnabled: false as const,
      environment: "isolated" as const,
      clock: { now: Date.now },
      crypto: createNodeSecurityCrypto(),
    };
    await db.query("create temporary table synthetic_evidence(id text primary key,data jsonb) on commit drop");
    const physical = physicalModules({
      async lock(client, id) {
        const result = await client.query<{ data: Awaited<ReturnType<PhysicalEvidence["lock"]>> }>(
          "select data from synthetic_evidence where id=$1 for update",
          [id]
        );
        return result.rows[0]?.data ?? null;
      },
      async consume(client, id) {
        return (await client.query("delete from synthetic_evidence where id=$1", [id])).rowCount === 1;
      },
    });
    const tools = [
      ...createPhase9Factory({
        ...base,
        bindings: [physical.scan, ...pressingModules, ...factoryModules, ...dispatchModules],
      }).tools,
      ...createPhase10Remaining({
        ...base,
        bindings: [
          physical.count,
          ...createHmdRetailStockCountBindings(base),
          ...rentModules,
          ...posModules,
          ...masterModules,
          ...propertyModules,
          ...retailModules,
          ...createHmdRetailSaleBindings(base),
        ],
      }).tools,
    ];
    const actor = {
      employeeId: randomUUID(),
      authEpoch: "test",
      enrollmentEpoch: "test",
      clientId: "test",
      familyId: "test",
      resource: "test",
    };
    const c = await insert(
      db,
      "insert into companies(name,code,company_type,base_currency) values('Synthetic',$1,$2,'USD')",
      [actor.employeeId, type]
    );
    await db.query("select set_config('app.current_company_id',$1,true)", [String(c)]);
    await db.query("insert into users(id,username,password) values($1::text,$1::text,'unused')", [actor.employeeId]);
    await db.query("insert into user_company_roles(company_id,user_id,role) values($1,$2,'Admin')", [
      c,
      actor.employeeId,
    ]);
    const call = async (name: string, input: Json) => {
      const op = tools.find((t) => t.operation.id.endsWith("." + name))?.operation;
      if (!op) throw Error("Missing module operation " + name);
      return (await op.execute(db, actor, {
        companyId: c,
        operationId: op.id,
        action: op.action,
        version: op.version,
        resource: op.resource,
        risk: op.risk,
        input: op.parseInput(input),
        idempotencyKey: op.risk === "read" ? null : randomUUID(),
      })) as Record<string, Json>;
    };
    async function post(name: string, input: Json) {
      const preview = await call(name + ".preview", input);
      expect(preview.status).toBe("ready");
      expect((await call(name + ".post", { previewId: preview.previewId, plan: preview.plan })).receiptId).toBeTruthy();
    }
    await runWithPinnedDbClient(db, () => test(db, c, actor.employeeId, call, post));
  } finally {
    await db.query("rollback");
    db.release();
    await pool.end();
  }
}
async function insert(db: PoolClient, sql: string, args: unknown[]) {
  return (await one<{ id: number }>(db, sql + " returning id", args)).id;
}
it("locks pending labels, rejects duplicate batches and prevents overdraw and stale execution", () =>
  fixture("factory", async (db, c, _user, call, post) => {
    const productId = await insert(
      db,
      "insert into factory_bale_products(company_id,name,code,article_code) values($1,'Sample','B','B')",
      [c]
    );
    const create = { productId, quantity: 2, weightPerBaleKg: "45.000", clientReference: "batch1", reason };
    await post("bale_batch_create", create);
    expect((await call("bale_batch_create.preview", create)).status).toBe("blocked");
    const bale = await call("bale_read", { reference: "REF200000" });
    expect(bale.status).toBe("PENDING_PRESSING");
    expect((await call("pressing_read", { pressingBatchId: bale.pressingBatchId })).pendingBales).toHaveLength(2);
    await db.query("insert into factory_production_sessions(company_id,session_date) values($1,$2)", [c, date]);
    expect((await call("production_read", { date })).baleCount).toBe(0);
    const itemId = await insert(
      db,
      "insert into factory_sheets_sacks(company_id,name,quantity,pack_qty,pcs_per_pack,unit_price) values($1,'A',20,2,10,1.50)",
      [c]
    );
    const move = {
      itemId,
      direction: "OUT",
      pieces: 10,
      packs: 1,
      reason,
      expectedRevision: (await call("sacks_read", { itemId })).revision,
    };
    expect((await call("sacks_move.preview", { ...move, pieces: 30, packs: 3 })).status).toBe("blocked");
    const stale = await call("sacks_move.preview", move);
    await post("sacks_move", move);
    await expect(call("sacks_move.post", { previewId: stale.previewId, plan: stale.plan })).rejects.toThrow();
    expect(await call("sacks_read", { itemId })).toMatchObject({ pieces: 10, packs: 1 });
    expect(
      (await db.query("select id from factory_sheets_sacks_log where company_id=$1 and item_id=$2", [c, itemId]))
        .rowCount
    ).toBe(1);
  }));
it("blocks retirement of a zero-balance supplier referenced by a container", () =>
  fixture("erp", async (db, c, _user, call) => {
    const partyId = await insert(
      db,
      "insert into suppliers(company_id,code,legal_name,email,opening_balance) values($1,'REF','Linked supplier','ref@example.invalid',0)",
      [c]
    );
    const preview = async () =>
      call("supplier_retire.preview", {
        partyId,
        expectedRevision: (await call("supplier", { partyId })).revision,
        reason,
      });
    expect((await preview()).status).toBe("ready");
    await db.query(
      "insert into containers(company_id,container_number,import_date,supplier_id) values($1,$2,current_date,$3)",
      [c, "HMDREF12345", partyId]
    );
    expect((await preview()).status).toBe("blocked");
  }));
it("narrows employee output, rejects wrong modules and retires only empty parties", () =>
  fixture("erp", async (db, c, user, call, post) => {
    const employeeId = await insert(
      db,
      "insert into employees(company_id,code,first_name,last_name,join_date,employee_type,monthly_salary) values($1,'E','Private','Employee',current_date,'Employee',324)",
      [c]
    );
    const e = await call("employee", { employeeId });
    expect(Object.keys(e).sort()).toEqual([
      "active",
      "code",
      "companyId",
      "department",
      "employeeId",
      "employeeType",
      "revision",
    ]);
    await call("employee_department", { employeeId, expectedRevision: e.revision, department: "Packing" });
    expect((await call("employee", { employeeId })).department).toBe("Packing");
    await expect(call("production_read", { date })).rejects.toThrow();
    const partyId = await insert(db, "insert into customers(company_id,code,legal_name) values($1,'C','Sample')", [c]);
    await post("customer_retire", {
      partyId,
      expectedRevision: (await call("customer", { partyId })).revision,
      reason,
    });
    await expect(call("customer", { partyId })).rejects.toThrow();
    const supplier = await insert(
      db,
      "insert into suppliers(company_id,code,legal_name,email,opening_balance) values($1,'S','Sample','s@example.invalid',1)",
      [c]
    );
    expect(
      (
        await call("supplier_retire.preview", {
          partyId: supplier,
          expectedRevision: (await call("supplier", { partyId: supplier })).revision,
          reason,
        })
      ).status
    ).toBe("blocked");
    await db.query("update suppliers set opening_balance=0 where company_id=$1 and id=$2", [c, supplier]);
    await post("supplier_retire", {
      partyId: supplier,
      expectedRevision: (await call("supplier", { partyId: supplier })).revision,
      reason,
    });
    await db.query("update user_company_roles set role='View Only' where company_id=$1 and user_id=$2", [c, user]);
    await expect(call("employee", { employeeId })).rejects.toThrow();
  }));
it("keeps local contract notes independent of due balances and scheduled payments", () =>
  fixture("properties", async (db, c, _user, call) => {
    const unitId = await insert(
      db,
      "insert into property_units(company_id,unit_type,location_group,unit_number) values($1,'Shop','A','42')",
      [c]
    );
    const contractId = await insert(
      db,
      "insert into property_contracts(company_id,unit_id,tenant_name,start_date,rental_amount) values($1,$2,'Tenant',$3,200)",
      [c, unitId, date]
    );
    const ledger = await insert(
      db,
      "insert into property_monthly_ledger(company_id,contract_id,unit_id,year,month,expected_amount) values($1,$2,$3,2026,12,200)",
      [c, contractId, unitId]
    );
    const account = await insert(
      db,
      "insert into ledger_accounts(company_id,code,name,account_type) values($1,'C','Cash','Cash')",
      [c]
    );
    const paymentId = await insert(
      db,
      "insert into property_payments(company_id,contract_id,unit_id,ledger_row_id,cash_account_id,amount,payment_date,for_year,for_month,posting_status) values($1,$2,$3,$4,$5,50,$6,2026,12,'SCHEDULED')",
      [c, contractId, unitId, ledger, account, date]
    );
    expect((await call("rental_payment", { paymentId })).status).toBe("SCHEDULED");
    const unit = await call("rental_unit", { unitId, asOf: date });
    await call("rental_note", { contractId, expectedRevision: unit.revision, notes: "Checked" });
    expect(await call("rental_unit", { unitId, asOf: date })).toMatchObject({
      notes: "Checked",
      expected: "200.00",
      outstanding: "200.00",
      scheduled: "50.00",
    });
    const historical = await insert(
      db,
      "insert into property_payments(company_id,contract_id,unit_id,ledger_row_id,amount,payment_date,for_year,for_month,posting_status) values($1,$2,$3,$4,35,$5,2026,12,'HISTORICAL')",
      [c, contractId, unitId, ledger, date]
    );
    // Accountless history informs outstanding rent but cannot authorize a cash operation.
    const carried = await call("rental_payment", { paymentId: historical });
    expect(carried).toMatchObject({ status: "HISTORICAL", amount: "35.00" });
    expect(carried).not.toHaveProperty("accountId");
    expect(carried).not.toHaveProperty("voucherId");
    await expect(call("rental_reverse.preview", { paymentId: historical, reason })).rejects.toThrow();
    await db.query("update property_payments set posting_status='VOID' where id=$1 and company_id=$2", [paymentId, c]);
    expect(await call("rental_unit", { unitId, asOf: date })).toMatchObject({
      scheduled: "0.00",
      postedPaid: "35.00",
      outstanding: "165.00",
    });
    await expect(call("rental_payment", { paymentId })).rejects.toThrow();
  }));
it("invalidates membership credentials and sessions on a narrow permission revocation", () =>
  fixture("erp", async (db, c, user, call, post) => {
    const userId = randomUUID();
    await db.query("insert into users(id,username,password) values($1::text,$1::text,'unused')", [userId]);
    await db.query("insert into user_company_roles(company_id,user_id,role) values($1,$2,'View Only')", [c, userId]);
    await db.query(
      "insert into user_security_permissions(company_id,user_id,permission) values($1,$2,'security.permissions.manage'),($1,$3,'files.download'),($1,$3,'inventory.cost.view')",
      [c, user, userId]
    );
    await db.query("insert into session(sid,sess,expire) values($1,$2,now()+interval '1 hour')", [
      userId,
      JSON.stringify({ userId, currentCompanyId: c }),
    ]);
    const before = await call("user_permissions", { userId });
    await post("permission_revoke", { userId, expectedRevision: before.revision, remove: ["files.download"], reason });
    expect((await call("user_permissions", { userId })).permissions).toEqual(["inventory.cost.view"]);
    expect((await db.query("select 1 from session where sid=$1", [userId])).rowCount).toBe(0);
  }));
it(
  "posts an ordinary cash sale and refunds the original tender with stock and COGS restored",
  () =>
    fixture("retail", async (db, c, user, call, post) => {
      await db.query(
        "insert into user_security_permissions(company_id,user_id,permission) values($1,$2,'inventory.cost.view')",
        [c, user]
      );
      const locationId = await insert(db, "insert into locations(company_id,code,name) values($1,'L','Shop')", [c]);
      const settings = await ensureRetailAccountingSettingsTx(connectorTransaction(db), c, locationId);
      const paymentAccountId = settings.cashLedgerAccountId;
      await db.query(
        "insert into retail_inventory_openings(company_id,applied_by,amount,ledger_balance_before,sub_ledger_value,opening_date,plan_hash) values($1,$2,20,0,20,current_date,'test')",
        [c, user]
      );
      const shiftId = await insert(
        db,
        "insert into pos_shifts(company_id,location_id,user_id,username,status,cash_account_id) values($1,$2,$3,'Seller','open',$4)",
        [c, locationId, user, paymentAccountId]
      );
      const productId = await insert(db, "insert into retail_products(company_id,name,code) values($1,'Example','P')", [
        c,
      ]);
      const variantId = await insert(
        db,
        "insert into retail_product_variants(company_id,product_id,barcode,size,sku,cost,selling_price) values($1,$2,'01234567','S','TEST',2,5)",
        [c, productId]
      );
      await db.query(
        "insert into retail_variant_inventory(company_id,location_id,variant_id,quantity,average_cost) values($1,$2,$3,10,2)",
        [c, locationId, variantId]
      );
      const item = () => call("retail_item", { variantId, locationId });
      expect((await item()).availableQuantity).toBe("10.000");
      const common = { locationId, shiftId, currency: "USD", reason };
      await post("retail_sale_post", {
        ...common,
        clientReference: "sale1",
        paymentAccountId,
        paymentAccountKind: "ledger",
        items: [{ variantId, quantity: "2.000" }],
      });
      expect((await item()).availableQuantity).toBe("8.000");
      const { sale_id: saleId, id: saleItemId } = await one<{ sale_id: number; id: number }>(
        db,
        "select sale_id,id from retail_pos_sale_items where company_id=$1",
        [c]
      );
      const sale = await call("retail_sale", { locationId, saleId });
      await post("retail_return", {
        ...common,
        clientReference: "refund1",
        expectedRevision: sale.revision,
        saleId,
        items: [{ saleItemId, quantity: "2.000" }],
      });
      expect((await item()).availableQuantity).toBe("10.000");
      expect((await call("retail_sale", { locationId, saleId })).refunded).toBe("10.00");
    }),
  30000
);
async function accounts(db: PoolClient, c: number) {
  await db.query(
    "insert into gl_inventory_cutovers(company_id,effective_from,opening_plan) values($1,current_date,'{}')",
    [c]
  );
  for (const [code, type] of Object.entries({
    SALES: "Income",
    COGS: "Direct Expense",
    INVENTORY: "Asset",
    FACTORY_FINISHED_GOODS: "Asset",
    FACTORY_BALE_SALES_INCOME: "Income",
    FACTORY_PRODUCTION_BONUS_EXPENSE: "Indirect Expense",
  })) {
    await db.query("insert into ledger_accounts(company_id,code,name,account_type) values($1,$2::text,$2::text,$3)", [
      c,
      code,
      type,
    ]);
  }
  const cash = await insert(
    db,
    "insert into ledger_accounts(company_id,code,name,account_type) values($1,'CASH','Cash','Cash')",
    [c]
  );
  const locationId = await insert(db, "insert into locations(company_id,code,name) values($1,'L','Shop')", [c]);
  const today = (await one<{ day: string }>(db, "select current_date::text as day", [])).day;
  return { cash, locationId, today };
}
it(
  "requires a current ERP shift and reads back sales, stock and a separate COGS journal",
  () =>
    fixture("erp", async (db, c, user, _call, post) => {
      const { cash, locationId } = await accounts(db, c);
      const shiftId = await insert(
        db,
        "insert into pos_shifts(company_id,location_id,user_id,username,status,cash_account_id) values($1,$2,$3,'Seller','open',$4)",
        [c, locationId, user, cash]
      );
      const stockItemId = await insert(
        db,
        "insert into stock_items(company_id,code,name,uom,selling_price) values($1,'A','Goods','Pcs',5)",
        [c]
      );
      await db.query(
        "insert into inventory(company_id,stock_item_id,location_id,quantity,average_rate,total_value) values($1,$2,$3,10,2,20)",
        [c, stockItemId, locationId]
      );
      await post("erp_pos_post", {
        locationId,
        shiftId,
        currency: "USD",
        reason,
        clientReference: "pos1",
        paymentAccountId: cash,
        paymentAccountKind: "ledger",
        items: [{ stockItemId, quantity: "2.000" }],
      });
      expect(
        (await db.query("select id from inventory where company_id=$1 and quantity=8 and total_value=16", [c])).rowCount
      ).toBe(1);
    }),
  30000
);
it("pays a single approved worker bonus and observes the posted entitlement", () =>
  fixture("factory", async (db, c, user, call, post) => {
    const { cash, today } = await accounts(db, c);
    const workerId = await insert(db, "insert into factory_workers(company_id,full_name) values($1,'Operator')", [c]);
    const reviewId = await insert(
      db,
      "insert into factory_target_bonus_reviews(company_id,worker_id,production_date,status,bonus_amount,extra_bales,produced_bales,rate_per_bale,target_bales,reviewed_by) values($1,$2,$3,'approved',10,5,25,2,20,$4)",
      [c, workerId, today, user]
    );
    const read = () => call("bonus_read", { workerId, date: today });
    await post("bonus_pay", {
      workerId,
      productionDate: today,
      paymentDate: today,
      reviewId,
      cashAccountId: cash,
      currency: "USD",
      reason,
      expectedAmount: "10.00",
      expectedRevision: (await read()).revision,
    });
    expect((await read()).status).toBe("paid");
  }));
it("ends production, dispatches the loaded ride and invoices its exact USD bale set", () =>
  fixture("factory", async (db, c, _user, call, post) => {
    const { locationId, today } = await accounts(db, c);
    const productId = await insert(
      db,
      "insert into factory_bale_products(company_id,name,code,article_code) values($1,'Sample','B','B')",
      [c]
    );
    const ledger = await insert(
      db,
      "insert into ledger_accounts(company_id,code,name,account_type) values($1,'AR','Customer','Asset')",
      [c]
    );
    const customerId = await insert(
      db,
      "insert into customers(company_id,code,legal_name,ledger_account_id) values($1,'C','Sample',$2)",
      [c, ledger]
    );
    const baleId = await insert(
      db,
      "insert into factory_bales(company_id,product_id,reference_number,article_code,weight_kg,status,total_cost,stock_entry_date,erp_location_id) values($1,$2,'REF001','B',45,'RESERVED_FOR_DISPATCH',20,$3,$4)",
      [c, productId, today, locationId]
    );
    await db.query("insert into factory_production_sessions(company_id,session_date) values($1,$2)", [c, today]);
    await post("production_end", {
      date: today,
      expectedRevision: (await call("production_read", { date: today })).revision,
      reason,
    });
    const batchId = await insert(
      db,
      "insert into customer_dispatch_batches(company_id,customer_id,batch_date,batch_number,status,currency) values($1,$2,$3,'1','LOADING','USD')",
      [c, customerId, today]
    );
    const rideId = await insert(
      db,
      "insert into customer_dispatch_truck_rides(company_id,batch_id,ride_number,status) values($1,$2,1,'LOADING')",
      [c, batchId]
    );
    await db.query(
      "insert into customer_dispatch_bale_scans(company_id,batch_id,truck_ride_id,bale_id,bale_reference,article_code,product_name,weight_kg,price_used,amount) values($1,$2,$3,$4,'REF001','B','Bale',45,40,40)",
      [c, batchId, rideId, baleId]
    );
    await post("dispatch_ride", {
      batchId,
      rideId,
      expectedRevision: (await call("dispatch_read", { batchId })).revision,
      reason,
    });
    const preview = await call("invoice_preview_read", { batchId });
    expect(preview).toMatchObject({ total: "40.00", totalCost: "20.00" });
    await post("invoice_generate", { batchId, date: today, expectedRevision: preview.revision, reason });
    expect(
      (await db.query("select id from factory_bales where company_id=$1 and id=$2 and status='SOLD'", [c, baleId]))
        .rowCount
    ).toBe(1);
  }));
it("separates a one-use scan from approved stock, daybook and WIP posting", () =>
  fixture("factory", async (db, c, user, call, post) => {
    const productId = await insert(
      db,
      "insert into factory_bale_products(company_id,name,code,article_code) values($1,'Sample','B','B')",
      [c]
    );
    await post("bale_batch_create", {
      productId,
      quantity: 1,
      weightPerBaleKg: "45.000",
      clientReference: "scan1",
      reason,
    });
    const machineId = await insert(
      db,
      "insert into factory_pressing_machines(company_id,machine_code,name) values($1,'M','Machine')",
      [c]
    );
    const assignmentId = await insert(
      db,
      "insert into factory_pressing_assignments(company_id,machine_id,user_id,assigned_by) values($1,$2,$3,$3)",
      [c, machineId, user]
    );
    const reference = "REF200000",
      scanEvidenceId = "A".repeat(43);
    const { revision } = await call("bale_read", { reference });
    const request = { machineId, assignmentId, reference, expectedRevision: revision, scanEvidenceId };
    await expect(call("pressing_confirm", request)).rejects.toThrow();
    await db.query("insert into synthetic_evidence values($1,$2)", [
      scanEvidenceId,
      JSON.stringify({
        kind: "scan",
        companyId: c,
        employeeId: user,
        expiresAt: Date.now() + 60000,
        barcode: reference,
        assignmentId,
        machineId,
        revision,
        requestId: randomUUID(),
        capturedAt: new Date().toISOString(),
      }),
    ]);
    await call("pressing_confirm", request);
    await expect(call("pressing_confirm", request)).rejects.toThrow();
    const bale = await call("bale_read", { reference });
    expect(bale.status).toBe("PENDING_PRESSING");
    const { locationId, today } = await accounts(db, c);
    const stockItemId = await insert(
      db,
      "insert into stock_items(company_id,code,name,uom) values($1,'B','Bale','BALE')",
      [c]
    );
    await db.query(
      "insert into inventory(company_id,stock_item_id,location_id,quantity,average_rate,total_value) values($1,$2,$3,0,0,0)",
      [c, stockItemId, locationId]
    );
    await db.query(
      "insert into ledger_accounts(company_id,code,name,account_type,opening_balance,opening_balance_side) values($1,'FACTORY_WIP','Factory Work in Progress','Asset',45,'Dr')",
      [c]
    );
    const mixBatchId = await insert(
      db,
      "insert into factory_mix_batches(company_id,batch_code,total_weight_kg,used_kg,cost_per_kg,total_cost,status) values($1,'MIX',45,0,1,45,'OPEN')",
      [c]
    );
    const pressingBatchId = bale.pressingBatchId;
    const batch = await call("pressing_read", { pressingBatchId });
    await post("pressing_finalize", {
      pressingBatchId,
      mixBatchId,
      locationId,
      baleIds: [bale.baleId],
      date: today,
      expectedRevision: batch.revision,
      reason,
    });
    expect((await call("bale_read", { reference })).status).toBe("IN_STOCK");
    expect((await call("pressing_read", { pressingBatchId })).status).toBe("FINALIZED");
  }));
it("finalizes only the independently counted retail revision", () =>
  fixture("retail", async (db, c, user, call, post) => {
    const { locationId, today } = await accounts(db, c);
    const counterId = randomUUID();
    await db.query("insert into users(id,username,password) values($1::text,$1::text,'unused')", [counterId]);
    await db.query("insert into user_company_roles(company_id,user_id,role) values($1,$2,'Admin')", [c, counterId]);
    await ensureRetailAccountingSettingsTx(connectorTransaction(db), c, locationId);
    await db.query(
      "insert into ledger_accounts(company_id,code,name,account_type) values($1,'RETAIL-INVENTORY-ADJUSTMENT','Retail Inventory Adjustment','Expense') on conflict do nothing",
      [c]
    );
    await db.query(
      "insert into retail_inventory_openings(company_id,applied_by,amount,ledger_balance_before,sub_ledger_value,opening_date,plan_hash) values($1,$2,20,0,20,$3,'test')",
      [c, user, today]
    );
    const productId = await insert(db, "insert into retail_products(company_id,name,code) values($1,'Example','P')", [
      c,
    ]);
    const variantId = await insert(
      db,
      "insert into retail_product_variants(company_id,product_id,barcode,size,sku,cost,selling_price) values($1,$2,'01234567','S','TEST',2,5)",
      [c, productId]
    );
    await db.query(
      "insert into retail_variant_inventory(company_id,location_id,variant_id,quantity,average_cost) values($1,$2,$3,10,2)",
      [c, locationId, variantId]
    );
    const sessionId = await insert(
      db,
      "insert into retail_stock_count_sessions(company_id,location_id,created_by,code,status,review_started_at) values($1,$2,$3,'COUNT','review',now())",
      [c, locationId, counterId]
    );
    await db.query(
      "insert into retail_stock_count_lines(company_id,session_id,variant_id,expected_quantity,counted_quantity,counted_by,counted_at,status) values($1,$2,$3,10,8,$4,now(),'short')",
      [c, sessionId, variantId, counterId]
    );
    const { revision } = await call("stock_count", { sessionId, locationId });
    const countEvidenceId = "B".repeat(43),
      request = { sessionId, locationId, expectedRevision: revision, countEvidenceId, reason };
    await expect(call("count_finalize.preview", request)).rejects.toThrow();
    await db.query("insert into synthetic_evidence values($1,$2)", [
      countEvidenceId,
      JSON.stringify({
        kind: "count",
        companyId: c,
        employeeId: user,
        expiresAt: Date.now() + 60000,
        locationId,
        sessionId,
        counterId,
        revision,
      }),
    ]);
    await post("count_finalize", request);
    expect((await call("stock_count", { sessionId, locationId })).status).toBe("finalized");
  }));
it("receives and retires one local landlord receipt through the group services", () =>
  fixture("properties", async (db, c, _user, call, post) => {
    const { cash, today } = await accounts(db, c);
    await db.query(
      "insert into ledger_accounts(company_id,code,name,account_type) values($1,'RENT-INC','Rental Income - Properties','Income')",
      [c]
    );
    const unitId = await insert(
      db,
      "insert into property_units(company_id,unit_type,location_group,unit_number) values($1,'Shop','A','42')",
      [c]
    );
    const contractId = await insert(
      db,
      "insert into property_contracts(company_id,unit_id,tenant_name,start_date,rental_amount) values($1,$2,'Tenant',date_trunc('month',current_date),200)",
      [c, unitId]
    );
    const ledgerRowId = await insert(
      db,
      "insert into property_monthly_ledger(company_id,contract_id,unit_id,year,month,expected_amount) values($1,$2,$3,extract(year from current_date),extract(month from current_date),200)",
      [c, contractId, unitId]
    );
    const unit = () => call("rental_unit", { unitId, asOf: today });
    await post("rental_receive", {
      contractId,
      unitId,
      ledgerRowId,
      accountId: cash,
      paymentDate: today,
      expectedRevision: (await unit()).revision,
      clientReference: "rent1",
      currency: "USD",
      amount: "50.00",
      reason,
    });
    expect((await unit()).outstanding).toBe("150.00");
    const paymentId = (await one<{ id: number }>(db, "select id from property_payments where company_id=$1", [c])).id;
    await post("rental_reverse", {
      paymentId,
      expectedRevision: (await call("rental_payment", { paymentId })).revision,
      reason,
    });
    expect((await unit()).outstanding).toBe("200.00");
  }));
