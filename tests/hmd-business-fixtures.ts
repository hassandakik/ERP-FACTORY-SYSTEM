import type { PoolClient } from "pg";
import type { Json } from "hmd-system-connector/security";
import { workerPlan } from "../server/services/hmdConnector/businessWorker";
export function businessFixtures(
  db: PoolClient,
  companyId: number,
  employeeId: string,
  accountId: number,
  resource: string,
  action: string,
  routeId: string,
  companyType: string,
  optional: boolean
) {
  async function journal(currency = "USD"): Promise<Record<string, Json>> {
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
          { accountId, side: "debit", amount: "10", narration: "Synthetic test" },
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
    if (currency !== "USD") {
      await db.query("update vouchers set currency=$2,exchange_rate=25 where id=$1", [voucherId, currency]);
      await db.query(
        "update voucher_entries set transaction_currency=$2,transaction_debit_amount=debit_amount*25,transaction_credit_amount=credit_amount*25,base_debit_amount=debit_amount,base_credit_amount=credit_amount,historical_exchange_rate=25,rate_convention='TRANSACTION_PER_BASE' where voucher_id=$1",
        [voucherId, currency]
      );
    }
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
        guaranteeAmount: "600",
        guaranteePeriod: "3 months",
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
      await db.query("insert into locations(company_id,code,name) values($1,'L','Store') returning id", [companyId])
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
  return {
    journal,
    rental,
    module,
    unit,
    party,
    pressing,
    remove,
    changeDate,
    proforma,
    supplier,
    contact,
    orderInput,
    worker,
    workerInput,
    scan,
    link,
    closing,
    relabel,
    physical,
    header,
    loading,
    loadingInput,
  };
}
