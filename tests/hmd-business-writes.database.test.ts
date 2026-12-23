import { isolatedIdentity } from "../server/services/hmdConnector/isolatedIdentity";
import { saleFixture, destinationFixture } from "./hmd-erp-inventory-fixtures";
import { inventoryFixture, verifyInventory, purchasingFixture, verifyPurchasing } from "./hmd-erp-inventory-fixtures";
import { workerPlan } from "../server/services/hmdConnector/businessWorker";
import { describe, it, expect, afterAll } from "vitest";
import { Pool } from "pg";
import { createNodeSecurityCrypto } from "hmd-system-connector/security/node-crypto";
import type { Intent, Json } from "hmd-system-connector/security";
import { businessWrites } from "../server/services/hmdConnector/businessWrites";
import { selectedRules } from "../server/services/hmdConnector/isolatedRegistry";
import { permits } from "../server/services/hmdConnector/isolatedPolicy";
import entries from "../server/services/hmdConnector/business-writes.json";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
afterAll(async () => {
  await pool.end();
});
describe("ledger actions", () => {
  it.each(entries)(
    "scopes $resource $action, rejects altered and stale plans and rolls back",
    async ({ resource, action, permission, routeId }) => {
      const sale = resource.startsWith("erp.sales.") && ["edit", "import"].includes(action);
      const optional = !sale && routeId.includes("/api/vouchers/") && action !== "reverse";
      const url = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
      if (process.env.NODE_ENV !== "test" || !["127.0.0.1", "localhost"].includes(url.hostname))
        throw Error("Local test only");
      const db = await pool.connect();
      try {
        await db.query("begin");
        const destination = resource === "pos.role-workspace";
        const companyType = destination ? "erp" : resource.split(".")[0];
        const companyId = Number(
          (
            await db.query(
              "insert into companies(code,name,company_type) values('HMDLT','Ledger test',$1) returning id",
              [companyType]
            )
          ).rows[0].id
        );
        const employeeId = String(
          (await db.query("insert into users(username,password,active) values('hmdlt','fixture',true) returning id"))
            .rows[0].id
        );
        await db.query("insert into user_company_roles(user_id,company_id,role) values($1,$2,'Admin')", [
          employeeId,
          companyId,
        ]);
        const accountId = Number(
          (
            await db.query(
              "insert into ledger_accounts(company_id,code,name,account_type) values($1,'TEMP','Original','Asset') returning id",
              [companyId]
            )
          ).rows[0].id
        );
        const layer = businessWrites(createNodeSecurityCrypto());
        const base = "business." + resource + "." + action;
        const grant = { companyId, employeeId, operations: [base + ".preview", base + ".post"] };
        const rules = selectedRules([grant]);
        const rule = rules.get(base + ".post");
        if (!rule) throw Error(base);
        const access = {
          companyId,
          employeeId,
          companyType,
          grant,
          locationId: null,
          hidden: [],
          role: "Admin",
          viewOnly: false,
          can: () => true,
        };
        expect(rule.permission).toBe(permission);
        expect(permits({ ...access, grant: { ...grant, approve: true } }, rule, true)).toBe(true);
        expect(permits(access, rule, false)).toBe(!destination);
        if (destination) {
          const terminal = { ...access, role: "POS", locationId: 1 };
          expect(permits(terminal, rule, false)).toBe(true);
          expect(permits({ ...terminal, viewOnly: true }, rule, false)).toBe(false);
          expect(permits({ ...terminal, locationId: null }, rule, false)).toBe(false);
        }
        const ownerRemoval = resource === "factory.bales" && action === "delete";
        const owner = { ...access, role: "Owner" };
        expect(permits(owner, rule, false)).toBe(ownerRemoval);
        expect(permits({ ...owner, grant: { ...grant, approve: true } }, rule, true)).toBe(false);
        expect(permits({ ...owner, can: (_key, verb) => verb !== "delete" }, rule, false)).toBe(false);
        expect(permits({ ...owner, viewOnly: true }, rule, false)).toBe(false);
        if (ownerRemoval)
          await db.query("update user_company_roles set role='Owner' where user_id=$1 and company_id=$2", [
            employeeId,
            companyId,
          ]);
        expect(permits(access, rule, true)).toBe(false);
        expect(permits({ ...access, companyType: "wrong" }, rule, false)).toBe(false);
        expect(permits({ ...access, can: (_, verb) => verb !== action }, rule, false)).toBe(false);
        const actor = { employeeId, authEpoch: "a", enrollmentEpoch: "e", familyId: "f", clientId: "c", resource: "r" };
        async function journal(): Promise<Record<string, Json>> {
          const other = (
            await db.query(
              "insert into ledger_accounts(company_id,code,name,account_type) values($1,'TEMP2','Expense','Expense') returning id",
              [companyId]
            )
          ).rows[0].id;
          if (action === "create")
            return {
              date: "2025-01-01",
              reference: "test",
              description: "Synthetic",
              lines: [
                { accountId, side: "debit", amount: "10" },
                { accountId: Number(other), side: "credit", amount: "10" },
              ],
            };
          const voucherId = Number(
            (
              await db.query(
                "insert into vouchers(company_id,voucher_type,voucher_date,effective_date,voucher_number,total_amount,source_module,currency,optional) values($1,'Journal','2025-01-01','2025-01-01','HMDTEST',10,$2,'USD',$3) returning id",
                [companyId, companyType === "factory" ? "FACTORY" : "ERP", optional]
              )
            ).rows[0].id
          );
          await db.query(
            "insert into voucher_entries(company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) values ($1,$2,$3,10,0),($1,$2,$4,0,10)",
            [companyId, voucherId, accountId, other]
          );
          return optional && action === "edit"
            ? { voucherId, description: "Approved note" }
            : optional
              ? { voucherId }
              : { voucherId, reason: "Synthetic correction", reversalDate: "2025-01-02" };
        }
        const rental = resource.endsWith(".rentals");
        const module = companyType.toUpperCase();
        async function unit(): Promise<Record<string, Json>> {
          if (action === "create" && companyType !== "properties")
            return { unitType: "SHOP", unitNumber: "U1", locationGroup: "A" };
          const unitId = Number(
            (
              await db.query(
                "insert into property_units(company_id,module,unit_type,unit_number,location_group) values($1,$2,'SHOP','U1','A') returning id",
                [companyId, module]
              )
            ).rows[0].id
          );
          if (companyType === "properties")
            return {
              unitId,
              tenantName: "Test Tenant",
              startDate: new Date().toISOString().slice(0, 10),
              rentalAmount: "200",
            };
          return action === "edit" ? { unitId, notes: "New notes" } : { unitId };
        }
        const party = resource === "erp.parties" || resource === "erp.suppliers.edit";
        const pressing = resource === "factory.production.pressing";
        const remove = routeId === "DELETE /api/factory/customer-orders/:id#1";
        const changeDate = resource === "factory.invoicing" && action === "edit";
        const proforma = resource === "erp.suppliers.proformas";
        const supplier = resource === "erp.suppliers.edit" || proforma;
        async function contact(): Promise<Record<string, Json>> {
          const phone = "+123456789";
          if (action === "create" && party) return { legalName: "Fixture", phone };
          const inserted = await db.query(
            supplier
              ? "insert into suppliers(company_id,code,legal_name,email) values($1,'TEMP','Fixture','test@example.invalid') returning id"
              : "insert into customers(company_id,code,legal_name) values($1,'TEMP','Fixture') returning id",
            [companyId]
          );
          return { partyId: Number(inserted.rows[0].id), phone };
        }
        async function orderInput(): Promise<Record<string, Json>> {
          const { partyId } = await contact();
          if (proforma) {
            if (action === "create") return { supplierId: partyId, reference: "PF1", notes: "Order" };
            const saved = await db.query(
              "insert into supplier_proformas(company_id,supplier_id,destination_company_id,reference) values($1,$2,$1,'PF1') returning id",
              [companyId, partyId]
            );
            return { supplierId: partyId, proformaId: saved.rows[0].id, notes: "Order" };
          }
          const result = await db.query(
            "insert into customer_orders(company_id,customer_id,invoice_number,order_date,status,grand_total) values($1,$2,'INV1','2025-01-01',$3,$4) returning id",
            [companyId, partyId, changeDate || remove ? "DRAFT" : "PENDING_VERIFICATION", remove ? 0 : 25]
          );
          if (changeDate) return { orderId: result.rows[0].id, date: "2025-01-02" };
          return { orderId: result.rows[0].id };
        }
        const worker = resource === "factory.workers";
        async function workerInput(): Promise<Record<string, Json>> {
          const data = { employeeCode: "HMD1", fullName: "Synthetic Worker" };
          if (action === "create") return data;
          await (await workerPlan(db, employeeId, companyId, "create", data)).apply();
          return {
            workerId: (await db.query("select id from factory_workers where company_id=$1", [companyId])).rows[0].id,
          };
        }
        const scan = resource === "factory.loading.scan";
        const link = resource === "factory.stock-allocation" && action === "edit";
        const closing = resource === "factory.loading" && action === "finalize";
        const relabel = resource === "factory.bales.relabel";
        const physical = relabel || resource === "factory.bales";
        const header = resource === "factory.stock-allocation.proforma-edit";
        const loading = header || physical || link || scan || resource === "factory.loading";
        async function loadingInput(): Promise<Record<string, Json>> {
          const { orderId } = await orderInput();
          if (link || header) {
            const customer = (
              await db.query("update customer_orders set status='LOADING' where id=$1 returning customer_id", [orderId])
            ).rows[0].customer_id;
            const target = (
              await db.query(
                "insert into customer_proformas(company_id,customer_id,name,is_active) values($1,$2,'New plan',true) returning id",
                [companyId, customer]
              )
            ).rows[0].id;
            if (header) return { proformaId: target, name: "Updated", isActive: false, destination: "JNAH" };
            return { orderId, proformaId: target };
          }
          if (!scan && action === "create") return { orderId, tripNumber: 1, notes: "Fixture" };
          const location = (
            await db.query("insert into locations(company_id,code,name) values($1,'L','Store') returning id", [
              companyId,
            ])
          ).rows[0].id;
          const product = (
            await db.query(
              "insert into factory_bale_products(company_id,name,code,article_code) values($1,'Sample','B','B') returning id",
              [companyId]
            )
          ).rows[0].id;
          const bale = (
            await db.query(
              "insert into factory_bales(company_id,product_id,reference_number,article_code,weight_kg,status,total_cost,stock_entry_date,erp_location_id) values($1,$2,'REF001','B',45,'RESERVED_FOR_DISPATCH',20,'2025-01-01',$3) returning id",
              [companyId, product, location]
            )
          ).rows[0].id;
          if (physical) {
            await db.query(
              "update factory_bales set status='LABEL_PRINTED',cost_per_kg=1.115,stock_entry_date=null where id=$1",
              [bale]
            );
            if (relabel) return { references: ["REF001"] };
            return action === "edit" ? { baleId: bale, weightKg: 3 } : { baleId: bale, reason: "Duplicate label" };
          }
          await db.query(
            "insert into customer_order_bales(order_id,bale_id,bale_reference,location_id,weight,article_code,bale_name,price_used) values($1,$2,'REF001',$3,45,'B','Sample',10)",
            [orderId, bale, location]
          );
          const dispatchId = (
            await db.query(
              "insert into factory_loading_dispatches(company_id,order_id,dispatch_number,status,created_by_user_id,created_by_username) values($1,$2,1,'OPEN',$3,'Fixture') returning id",
              [companyId, orderId, employeeId]
            )
          ).rows[0].id;
          if (scan || closing) {
            const trip = { orderId, dispatchId: Number(dispatchId) };
            if (action === "create") return { ...trip, scanCode: "REF001" };
            const saved = await db.query(
              "insert into factory_loading_dispatch_scans(company_id,order_id,dispatch_id,bale_id,bale_reference,article_code,product_name,weight_kg,scanned_by_user_id,scanned_by_username) values($1,$2,$3,$4,'REF001','B','Sample',45,$5,'Fixture') returning id",
              [companyId, orderId, dispatchId, bale, employeeId]
            );
            if (closing) return { ...trip, discrepancyReason: "Reviewed physical manifest" };
            return { ...trip, scanId: Number(saved.rows[0].id), reason: "Wrong trip" };
          }
          return { orderId, dispatchId: Number(dispatchId), lines: [{ articleCode: "B", expectedQty: 1 }] };
        }
        const stock = resource === "erp.stock" || resource === "erp.stock.import";
        async function stockInput(): Promise<Record<string, Json>> {
          const stockGroupId = (
            await db.query("insert into stock_groups(company_id,code,name) values($1,'G','Group') returning id", [
              companyId,
            ])
          ).rows[0].id;
          const item = { stockGroupId, name: "Jacket", code: "J1", uom: "Bale" };
          if (action === "import") return { items: [item, { ...item, name: "Jeans", code: "J2" }] };
          if (action === "create") return item;
          const row = await db.query(
            "insert into stock_items(company_id,code,name,stock_group_id,uom) values($1,'J1','Jacket',$2,'Bale') returning id",
            [companyId, stockGroupId]
          );
          return { stockItemId: row.rows[0].id };
        }
        const documentEntry = resource === "factory.daybook" && (action === "edit" || action === "delete");
        async function daybookInput(): Promise<Record<string, Json>> {
          const supplier = await db.query(
            "insert into suppliers(company_id,code,legal_name,email) values($1,'DOC','Doc fixture','doc@example.invalid') returning id",
            [companyId]
          );
          const container = await db.query(
            "insert into containers(company_id,container_number,import_date,supplier_id) values($1,'HMD-DOC',current_date,$2) returning id",
            [companyId, supplier.rows[0].id]
          );
          const result = await db.query(
            "insert into factory_daybook_entries(company_id,tx_date,tx_type,reference_table,reference_id,description) values($1,current_date,'DOC_UPLOAD','containers',$2,'Original') returning id",
            [companyId, container.rows[0].id]
          );
          return {
            entryId: result.rows[0].id,
            reason: "Correction",
            ...(action === "edit" ? { description: "Corrected" } : {}),
          };
        }
        const factoryContainer = resource === "factory.containers" || resource === "factory.containers.new";
        async function factoryContainerInput(): Promise<Record<string, Json>> {
          if (action === "reverse") {
            const saved = await db.query(
              "insert into factory_containers(company_id,container_number,status,total_kg,actual_received_kg,rate_per_kg,fx_rate_confirmed) values($1,'REV01','OFFLOADED',100,100,2,true) returning id",
              [companyId]
            );
            const containerId = saved.rows[0].id;
            await db.query(
              "insert into factory_raw_stock(company_id,container_id,received_kg,cost_per_kg,cost_per_kg_usd) values($1,$2,100,2,2)",
              [companyId, containerId]
            );
            return { containerId };
          }
          if (action === "edit") {
            const saved = await db.query(
              "insert into factory_containers(company_id,container_number) values($1,'DETAIL') returning id",
              [companyId]
            );
            return { containerId: saved.rows[0].id, origin: "Dubai", destination: "Jnah", notes: "Fixture" };
          }
          if (action === "approve") {
            const saved = await db.query(
              "insert into factory_containers(company_id,container_number,status,duty_status,total_kg,actual_received_kg,rate_per_kg,fx_rate_confirmed) values($1,'DUTY','OFFLOADED','PENDING',100,100,2,true) returning id",
              [companyId]
            );
            return { containerId: saved.rows[0].id, dutyAmount: "20", txDate: "2025-01-01", dutyNotes: "Duty receipt" };
          }
          if (action === "delete") {
            const saved = await db.query(
              "insert into factory_containers(company_id,container_number) values($1,'EMPTY') returning id",
              [companyId]
            );
            return { containerId: saved.rows[0].id };
          }
          await db.query(
            "insert into ledger_accounts(company_id,code,name,account_type) values($1,'FACTORY_IMPORT_COST','Factory Import Cost','Direct Expense')",
            [companyId]
          );
          const supplier = await db.query(
            "insert into factory_suppliers(company_id,name) values($1,'Textiles') returning id",
            [companyId]
          );
          return {
            containerNumber: "SAMPLE01",
            supplierId: supplier.rows[0].id,
            totalKg: "1000.5",
            ratePerKg: "0.35",
            currencyCode: "USD",
            arrivalDate: "2025-01-01",
          };
        }
        const loaded = resource === "erp.containers.detail" && action === "create";
        const inventory = loaded || routeId === "POST /api/stock-transfers/:id/approve#1";
        if (resource === "erp.sales.tools" && action === "approve")
          expect(permits({ ...access, can: (key) => key !== "erp.stock_transfers" }, rule, false)).toBe(false);
        const purchasing =
          resource === "erp.containers" ||
          (resource === "erp.containers.detail" && action === "delete") ||
          (resource === "erp.purchase-orders.edit" && action === "delete");
        const kind = resource === "erp.purchase-orders.edit" ? "po" : action;
        const raw = resource === "factory.inventory" || resource === "factory.import";
        async function rawFixture(): Promise<Record<string, Json>> {
          const supplierId = (
            await db.query("insert into factory_suppliers(company_id,name) values($1,'Cotton') returning id", [
              companyId,
            ])
          ).rows[0].id;
          const item = { receivedKg: "100", costPerKg: "2", arrivalDate: "2025-01-01" };
          if (action === "create") return { ...item, supplierId, reference: "Start" };
          if (action === "import")
            return { items: [{ ...item, containerNumber: "RAW1", supplierName: "Cotton", usedKg: "2" }] };
          const container = (
            await db.query(
              "insert into factory_containers(company_id,container_number,supplier_id,status) values($1,'OB-1',$2,'OPENING_BALANCE') returning id",
              [companyId, supplierId]
            )
          ).rows[0].id;
          const saved = await db.query(
            "insert into factory_raw_stock(company_id,container_id,received_kg,cost_per_kg) values($1,$2,100,2) returning id",
            [companyId, container]
          );
          return { rawStockId: saved.rows[0].id };
        }
        const mix = resource === "factory.mixing";
        async function mixFixture(): Promise<Record<string, Json>> {
          const common = { name: "Blue", notes: "Mix fixture" };
          if (action === "edit") {
            const batch = await db.query(
              "insert into factory_mix_batches(company_id,batch_code,name) values($1,'FMB-1','Old') returning id",
              [companyId]
            );
            return { ...common, batchId: batch.rows[0].id };
          }
          const supplierId = (
            await db.query(
              "insert into factory_suppliers(company_id,name,current_raw_material_cost_per_kg_usd) values($1,'Cotton',2) returning id",
              [companyId]
            )
          ).rows[0].id;
          const container = (
            await db.query(
              "insert into factory_containers(company_id,container_number,supplier_id,status) values($1,'OB-1',$2,'OPENING_BALANCE') returning id",
              [companyId, supplierId]
            )
          ).rows[0].id;
          await db.query(
            "insert into factory_raw_stock(company_id,container_id,received_kg,cost_per_kg,cost_per_kg_usd) values($1,$2,100,2,2)",
            [companyId, container]
          );
          return { ...common, batchDate: "2025-01-01", supplierSources: [{ supplierId, weightKg: "10" }] };
        }
        const invoice = resource === "factory.invoicing" && (action === "reverse" || action === "void");
        async function invoiceFixture() {
          const { orderId } = await orderInput();
          await db.query("update customer_orders set status=$1,previous_status='DRAFT' where id=$2", [
            action === "reverse" ? "FINALIZED" : "DRAFT",
            orderId,
          ]);
          return { orderId, txDate: "2025-01-01" };
        }
        const payroll = resource === "factory.payroll";
        async function payrollFixture(): Promise<Record<string, Json>> {
          const workerId = (
            await db.query(
              "insert into factory_workers(company_id,full_name,salary_type,base_salary) values($1,'Test worker','Monthly',310) returning id",
              [companyId]
            )
          ).rows[0].id;
          const txDate = "2025-01-31";
          if (action === "create")
            return {
              startDate: "2025-01-01",
              endDate: txDate,
              txDate,
              expected: [{ workerId, netSalary: "310", advances: "0", bonuses: "0" }],
            };
          const payrollId = (
            await db.query(
              "insert into factory_payrolls(company_id,worker_id,period_start,period_end,base_salary,net_salary,status) values($1,$2,'2025-01-01','2025-01-31',310,310,'DRAFT') returning id",
              [companyId, workerId]
            )
          ).rows[0].id;
          return { payrollId, txDate, deductions: "20", overtimePay: "10", expectedNet: "300" };
        }
        const voidJournal = resource === "factory.daybook" && action === "void";
        if (resource === "erp.containers.git")
          expect(permits({ ...access, can: (_k, v) => v !== "edit" }, rule, false)).toBe(false);
        const tracking = resource === "erp.containers.git",
          renumber = resource === "erp.purchase-orders.edit" && action === "edit";
        async function transitFixture(): Promise<Record<string, Json>> {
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
            return { containerId, containerNumber: "TR01", trackingLocation: "Port", transporter: "Carrier" };
          }
          const purchaseOrderId = (
            await db.query(
              "insert into purchase_orders(company_id,container_id,po_number,supplier_id) values($1,$2,'PO1',$3) returning id",
              [companyId, containerId, supplier]
            )
          ).rows[0].id;
          return { purchaseOrderId, poNumber: "PO2" };
        }
        const request: Record<string, Json> = destination
          ? await destinationFixture(db, companyId, employeeId)
          : sale
            ? await saleFixture(db, companyId, accountId, resource)
            : resource === "erp.stock.closing-summary"
              ? await (async () => {
                  await inventoryFixture(db, companyId, false);
                  return { asOfDate: "2025-01-31", expectedItems: 1 };
                })()
              : tracking || renumber
                ? await transitFixture()
                : voidJournal
                  ? { voucherId: (await journal()).voucherId }
                  : resource === "retail.products"
                    ? {
                        name: "Coat",
                        brandName: "Winter",
                        code: "WT",
                        variants: [{ size: "M", color: "blue", cost: "10", sellingPrice: "18" }],
                      }
                    : payroll
                      ? await payrollFixture()
                      : invoice
                        ? await invoiceFixture()
                        : mix
                          ? await mixFixture()
                          : raw
                            ? await rawFixture()
                            : purchasing
                              ? await purchasingFixture(db, companyId, kind)
                              : inventory
                                ? await inventoryFixture(db, companyId, loaded)
                                : factoryContainer
                                  ? await factoryContainerInput()
                                  : documentEntry
                                    ? await daybookInput()
                                    : stock
                                      ? await stockInput()
                                      : loading
                                        ? await loadingInput()
                                        : worker
                                          ? await workerInput()
                                          : pressing
                                            ? { day: "2025-01-02", hour: 10, targetKgPerHour: 850 }
                                            : remove || changeDate || proforma || action === "approve"
                                              ? await orderInput()
                                              : party
                                                ? await contact()
                                                : rental
                                                  ? await unit()
                                                  : action === "reverse" || optional
                                                    ? await journal()
                                                    : action === "create"
                                                      ? { name: "Created", code: "NEWLED", accountType: "Asset" }
                                                      : action === "edit"
                                                        ? { name: "Renamed", accountId }
                                                        : { accountId };
        const identity = isolatedIdentity([grant], () => true);
        const live = await identity.resolve(db, employeeId, companyId);
        if (!live) throw Error(base);
        expect(permits(live, rule, false), base + " live membership").toBe(true);
        expect(permits({ ...live, grant: { ...grant, operations: [] } }, rule, false)).toBe(false);
        expect(permits({ ...live, viewOnly: true }, rule, false)).toBe(false);
        function invocation(suffix: string, input: Json) {
          const op = layer.tools.find((t) => t.operation.id === base + suffix)?.operation;
          if (!op) throw Error(base);
          const intent: Intent = {
            operationId: op.id,
            action: op.action,
            version: op.version,
            risk: op.risk,
            companyId,
            resource,
            input: op.parseInput(input),
            idempotencyKey: suffix === ".post" ? "test-key" : null,
          };
          return { intent, run: async () => op.execute(db, actor, intent) };
        }
        expect(() => invocation(".preview", { ...request, companyId })).toThrow();
        const { previewId, summary } = (await invocation(".preview", request).run()) as {
          previewId: string;
          summary: string;
        };
        const post = invocation(".post", { previewId, request, summary });
        expect(layer.checkApprovalIntent({ ...actor, employeeId: "foreign" }, post.intent)).toBe(false);
        await expect(invocation(".post", { previewId, request, summary: "altered" }).run()).rejects.toThrow();
        await db.query("savepoint before_write");
        if (optional && action !== "create") {
          await db.query(
            "insert into intercompany_payment_requests(link_id,from_company_id,from_voucher_id,from_voucher_number,from_voucher_date,amount) values(1,$1,$2,'HMDTEST','2025-01-01',10)",
            [companyId, request.voucherId]
          );
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
        }
        if (rental && action === "delete") {
          await db.query(
            "insert into property_contracts(company_id,module,unit_id,tenant_name,start_date) values($1,$2,$3,'Synthetic','2025-01-01')",
            [companyId, module, request.unitId]
          );
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
        }
        await expect(post.run()).resolves.toHaveProperty("receiptId");
        if (documentEntry) {
          const rows = await db.query("select description from factory_daybook_entries where id=$1", [request.entryId]);
          expect(rows.rows).toEqual(action === "edit" ? [{ description: "Corrected" }] : []);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          await db.query("update factory_daybook_entries set amount_usd=1 where id=$1", [request.entryId]);
          await expect(invocation(".preview", request).run()).rejects.toThrow();
          return;
        }
        if (stock) {
          const count = async () =>
            (await db.query("select id from stock_items where company_id=$1 and deleted_at is null", [companyId]))
              .rowCount;
          expect(await count()).toBe(action === "delete" ? 0 : action === "import" ? 2 : 1);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect(await count()).toBe(action === "delete" ? 1 : 0);
          return;
        }
        if (resource === "retail.products") {
          expect(
            (await db.query("select barcode from retail_product_variants where company_id=$1", [companyId])).rows[0]
              .barcode
          ).toBeTruthy();
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (destination) {
          expect(
            (await db.query("select status from stock_transfer_revisions where id=$1", [request.revisionId])).rows[0]
              .status
          ).toBe("approved");
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (sale) {
          const rows = (
            await db.query(
              "select s.*,i.quantity as remaining from sales_items s join vouchers v on v.id=s.voucher_id join inventory i on i.location_id=v.location_id and i.stock_item_id=s.stock_item_id where v.company_id=$1",
              [companyId]
            )
          ).rows;
          expect(rows.length).toBe(1);
          expect(Number(rows[0].total_sales)).toBe(request.price ? 32 : 30);
          expect(Number(rows[0].remaining)).toBe(request.price ? 5 : 4);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (resource === "erp.stock.closing-summary") {
          expect(
            (
              await db.query(
                "select id from stock_items where company_id=$1 and opening_qty=5 and opening_value=100 and opening_rate=20",
                [companyId]
              )
            ).rowCount
          ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (tracking || renumber) {
          expect(
            (
              await db.query(
                tracking
                  ? "select id from containers where company_id=$1 and tracking_location='Port'"
                  : "select id from purchase_orders where company_id=$1 and po_number='PO2'",
                [companyId]
              )
            ).rowCount
          ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (voidJournal) {
          expect(
            (
              await db.query(
                "select id from factory_daybook_entries where company_id=$1 and tx_type='JOURNAL_VOIDED'",
                [companyId]
              )
            ).rowCount
          ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (payroll) {
          expect(
            (await db.query("select net_salary from factory_payrolls where company_id=$1", [companyId])).rows.map((r) =>
              Number(r.net_salary)
            )
          ).toEqual([action === "create" ? 310 : 300]);
          expect(
            (
              await db.query("select id from vouchers where company_id=$1 and voucher_number like 'PAYROLL-GEN-%'", [
                companyId,
              ])
            ).rowCount
          ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (invoice) {
          expect(
            (await db.query("select status from customer_orders where id=$1", [request.orderId])).rows[0].status
          ).toBe(action === "reverse" ? "DRAFT" : "CANCELLED");
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (mix) {
          const batch = await db.query("select name,total_cost from factory_mix_batches where company_id=$1", [
            companyId,
          ]);
          expect(batch.rows[0].name).toBe("Blue");
          if (action === "create") {
            expect(Number(batch.rows[0].total_cost)).toBe(20);
            expect(
              Number(
                (await db.query("select used_kg from factory_raw_stock where company_id=$1", [companyId])).rows[0]
                  .used_kg
              )
            ).toBe(10);
          }
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (raw) {
          const stock = await db.query(
            "select received_kg,used_kg,cost_per_kg_usd from factory_raw_stock where company_id=$1",
            [companyId]
          );
          expect(stock.rowCount).toBe(action === "delete" ? 0 : 1);
          if (action !== "delete") {
            expect(Number(stock.rows[0].cost_per_kg_usd)).toBe(2);
            expect(Number(stock.rows[0].used_kg)).toBe(action === "import" ? 2 : 0);
          }
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (purchasing) {
          await verifyPurchasing(db, companyId, kind);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (inventory) {
          await verifyInventory(db, companyId, request);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (factoryContainer && action === "reverse") {
          expect(
            (await db.query("select status from factory_containers where id=$1", [request.containerId])).rows[0].status
          ).toBe("ARRIVED");
          expect(
            (
              await db.query("select id from factory_raw_stock where container_id=$1 and deleted_at is null", [
                request.containerId,
              ])
            ).rowCount
          ).toBe(0);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (relabel) {
          expect(
            (await db.query("select reference_number from factory_bales where company_id=$1", [companyId])).rows[0]
              .reference_number
          ).toBe("REF300000");
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (factoryContainer) {
          if (action === "edit") {
            expect(
              (
                await db.query("select origin,destination,notes from factory_containers where id=$1", [
                  request.containerId,
                ])
              ).rows
            ).toEqual([{ origin: "Dubai", destination: "Jnah", notes: "Fixture" }]);
            await expect(post.run()).rejects.toThrow();
            return;
          }
          if (action === "approve") {
            const saved = await db.query(
              "select duty_amount,duty_status,final_payable_amount from factory_containers where id=$1",
              [request.containerId]
            );
            expect(saved.rows[0].duty_status).toBe("CONFIRMED");
            expect(Number(saved.rows[0].final_payable_amount)).toBe(220);
            await expect(post.run()).rejects.toThrow();
            return;
          }
          const rows = await db.query("select id from factory_containers where company_id=$1 and deleted_at is null", [
            companyId,
          ]);
          expect(rows.rowCount).toBe(action === "create" ? 1 : 0);
          if (action === "create") {
            const voucher = await db.query(
              "select id from vouchers where company_id=$1 and voucher_number like 'FACTORY-IMPORT-%'",
              [companyId]
            );
            expect(voucher.rowCount).toBe(1);
          }
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (physical) {
          const row = (
            await db.query("select deleted_at,total_cost,weight_kg from factory_bales where id=$1", [request.baleId])
          ).rows[0];
          if (action === "edit") {
            expect(Number(row.total_cost)).toBe(3.35);
            expect(Number(row.weight_kg)).toBe(3);
          } else expect(row.deleted_at).toBeTruthy();
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (header) {
          expect(
            (await db.query("select name,is_active from customer_proformas where id=$1", [request.proformaId])).rows
          ).toEqual([{ name: "Updated", is_active: false }]);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (link) {
          expect(
            (await db.query("select proforma_id_used from customer_orders where id=$1", [request.orderId])).rows[0]
              .proforma_id_used
          ).toBe(request.proformaId);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (closing) {
          expect(
            (await db.query("select status from factory_loading_dispatches where id=$1", [request.dispatchId])).rows[0]
              .status
          ).toBe("CLOSED");
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (loading) {
          const events = await db.query(
            "select event_type from factory_loading_dispatch_events where company_id=$1 and order_id=$2",
            [companyId, request.orderId]
          );
          expect(events.rows).toEqual([
            {
              event_type: scan
                ? action === "create"
                  ? "BALE_SCANNED"
                  : "BALE_SCAN_REMOVED"
                : action === "create"
                  ? "CREATED"
                  : "TRIP_ALLOCATION_UPDATED",
            },
          ]);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (worker) {
          const count = async () =>
            (await db.query("select id from factory_workers where company_id=$1", [companyId])).rowCount;
          expect(await count()).toBe(action === "create" ? 1 : 0);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect(await count()).toBe(action === "create" ? 0 : 1);
          return;
        }
        if (pressing || remove) {
          const saved = await db.query(
            pressing
              ? "select extra_settings from factory_settings where company_id=$1"
              : "select deleted_at from customer_orders where company_id=$1",
            [companyId]
          );
          if (pressing)
            expect(saved.rows[0].extra_settings.pressingHourlyTargetsByDateKg["2025-01-02"]["10"]).toBe(850);
          else expect(saved.rows[0].deleted_at).toBeTruthy();
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (changeDate) {
          expect(
            (await db.query("select order_date::text from customer_orders where company_id=$1", [companyId])).rows[0]
              .order_date
          ).toBe("2025-01-02");
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (changeDate || proforma || action === "approve") {
          const result = await db.query(
            proforma
              ? "select notes from supplier_proformas where company_id=$1"
              : "select status from customer_orders where company_id=$1",
            [companyId]
          );
          expect(result.rows).toEqual([proforma ? { notes: "Order" } : { status: "VERIFIED" }]);
          if (!proforma)
            expect(
              (
                await db.query("select id from factory_daybook_entries where company_id=$1 and reference_id=$2", [
                  companyId,
                  request.orderId,
                ])
              ).rowCount
            ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          return;
        }
        if (party) {
          const saved = await db.query(
            supplier
              ? "select phone from suppliers where company_id=$1"
              : "select phone from customers where company_id=$1",
            [companyId]
          );
          expect(saved.rows).toEqual([{ phone: request.phone }]);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect((await db.query("select id from ledger_accounts where company_id=$1", [companyId])).rowCount).toBe(1);
          return;
        }
        if (resource === "properties.rentals") {
          expect(
            (
              await db.query("select id from property_monthly_ledger where company_id=$1 and expected_amount=200", [
                companyId,
              ])
            ).rowCount
          ).toBe(1);
          await expect(post.run()).rejects.toThrow();
          return;
        }
        if (rental) {
          const units = async () =>
            (
              await db.query("select unit_number,notes,active from property_units where company_id=$1 and module=$2", [
                companyId,
                module,
              ])
            ).rows;
          expect(await units()).toEqual([
            { unit_number: "U1", notes: action === "edit" ? "New notes" : null, active: action !== "delete" },
          ]);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect((await units()).length).toBe(action === "create" ? 0 : 1);
          return;
        }
        if (optional && action === "create") {
          expect((await db.query("select total_amount from vouchers where company_id=$1", [companyId])).rows).toEqual([
            { total_amount: "10.00" },
          ]);
          await db.query("rollback to before_write");
          return;
        }
        if (optional && action !== "finalize") {
          const status = async () =>
            (await db.query("select deleted_at,description from vouchers where company_id=$1", [companyId])).rows[0];
          if (action === "delete") expect((await status()).deleted_at).toBeTruthy();
          else expect((await status()).description).toBe("Approved note");
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect(await status()).toEqual({ deleted_at: null, description: null });
          return;
        }
        if (action === "finalize") {
          const status = async () =>
            (await db.query("select optional from vouchers where company_id=$1", [companyId])).rows[0].optional;
          expect(await status()).toBe(false);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
          expect(await status()).toBe(true);
          return;
        }
        if (action === "reverse") {
          const count = async () =>
            (await db.query("select id from vouchers where company_id=$1", [companyId])).rowCount;
          expect(await count()).toBe(2);
          await db.query("rollback to before_write");
          expect(await count()).toBe(1);
          return;
        }
        const audits = async () =>
          (
            await db.query(
              "select action from audit_log where company_id=$1 and user_id=$2 and table_name='ledger_accounts'",
              [companyId, employeeId]
            )
          ).rows;
        expect(await audits()).toHaveLength(1);
        const saved = await db.query("select name,deleted_at from ledger_accounts where company_id=$1 and code=$2", [
          companyId,
          action === "create" ? "NEWLED" : "TEMP",
        ]);
        expect(saved.rows[0].name).toBe(action === "edit" ? "Renamed" : action === "create" ? "Created" : "Original");
        expect(!!saved.rows[0].deleted_at).toBe(action === "delete");
        await expect(post.run()).rejects.toThrow();
        await db.query("rollback to before_write");
        expect(await audits()).toHaveLength(0);
        if (action !== "create") {
          await db.query("update ledger_accounts set name='Changed' where id=$1", [accountId]);
          await expect(post.run()).rejects.toThrow();
          await db.query("rollback to before_write");
        }
        expect(
          (await db.query("select name from ledger_accounts where company_id=$1 and deleted_at is null", [companyId]))
            .rows
        ).toEqual([{ name: "Original" }]);
      } finally {
        await db.query("rollback");
        db.release();
      }
    }
  );
});
