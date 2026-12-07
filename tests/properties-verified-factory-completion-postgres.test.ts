import { describe, expect, it } from "vitest";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import type { VerifiedFactoryImportManifest } from "../server/routes/import/verifiedFactoryImportManifest";

describe("verified Factory receipt completion reconciliation (PostgreSQL)", () => {
  it("accepts the exact local purchase and rejects partial or redirected evidence", async () => {
    await withRolledBackPool(async client => {
      const w = await createIntercompanyTradeWorld(client);
      const erp = w.destinationCompanyId;
      const supplier = await w.supplier(erp, "FACTORY", "Verified local Factory supplier");
      const [supplierRow] = await w.q<{code:string}>("SELECT code FROM suppliers WHERE id=$1", [supplier]);
      const stock2 = await w.one("INSERT INTO stock_items(company_id,code,name,uom) VALUES($1,$2,'Bales B','kg') RETURNING id", [erp, w.tag+"B"]);
      const purchases = await w.one("INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id", [erp]);
      const factory = await w.company("F", "factory");
      const containerNumber = "FD-"+factory+"-1-1", poNumber = "FDPO-"+factory+"-1-1";
      const container = await w.one("INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',15,3,18) RETURNING id", [erp,containerNumber,supplier]);
      const voucher = await w.one("INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Purchase','2026-06-01',18) RETURNING id", [erp,w.tag+"-FD-PV"]);
      await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,18,0)", [voucher,purchases]);
      const credit = await w.one("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,18) RETURNING id", [voucher,supplier]);
      const po = await w.one("INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,freight,discount,freight_paid_by,currency,status) VALUES($1,$2,$3,$4,$5,15,4,1,'supplier','USD','Open') RETURNING id", [erp,container,supplier,voucher,poNumber]);
      const line = await w.one("INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'A',2,3.50,7) RETURNING id", [po,w.stockItemId]);
      await w.q("INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'B',1,8,8)", [po,stock2]);
      const freight = await w.one("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',4) RETURNING id", [container]);
      await w.q("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Discount',-1)", [container]);
      const hash = "a".repeat(64);
      const log = await w.one("INSERT INTO import_logs(container_id,file_hash,file_name,row_count,status) VALUES($1,$2,'factory.xlsx',2,'Success') RETURNING id", [container,hash]);
      const manifest:VerifiedFactoryImportManifest = {
        version:1, lines:[
          {articleCode:"A",stockItemId:w.stockItemId,quantity:2,rate:"3.50",lineTotal:"7.00"},
          {articleCode:"B",stockItemId:stock2,quantity:1,rate:"8.00",lineTotal:"8.00"},
        ], goodsTotal:"15.00",chargesTotal:"3.00",invoiceTotal:"18.00",
        charges:{freight:"4.00",surcharge:"0.00",fumigation:"0.00",discount:"1.00",documentCharges:"0.00"},
      };
      // Exercise the exact function invoked by the receipt UPDATE trigger without
      // inventing a Factory financial export or claiming to test its source guard.
      const row = {erp_company_id:erp,container_number:containerNumber,po_number:poNumber,
        supplier_id:supplier,supplier_code:supplierRow.code,invoice_total:"18.00",
        file_hash:hash,file_name:"factory.xlsx",container_id:container,import_log_id:log,
        verified_import_manifest:manifest};
      const check = (changes:Record<string,unknown>={}) => w.q(
        "SELECT public.properties_assert_factory_receipt_completion(jsonb_populate_record(NULL::public.factory_dispatch_erp_po_receipts,$1::jsonb))",
        [JSON.stringify({...row,...changes})]
      );
      await expect(check()).resolves.toHaveLength(1);
      const held = async (change:()=>Promise<unknown>, assertion:()=>Promise<unknown>, pattern:RegExp) => {
        await client.query("SAVEPOINT receipt_regression");
        try {
          await change();
          await expect(assertion()).rejects.toThrow(pattern);
        } finally {
          await client.query("ROLLBACK TO SAVEPOINT receipt_regression");
          await client.query("RELEASE SAVEPOINT receipt_regression");
        }
      };
      await held(async()=>undefined,()=>check({import_log_id:0}),/exact local container, PO, purchase voucher and import log/);
      await held(async()=>undefined,()=>check({verified_import_manifest:null}),/immutable reconciliation manifest/);
      // The grand total still agrees: the altered quantity/rate must nevertheless fail.
      await held(()=>w.q("UPDATE po_line_items SET quantity=1,rate=7 WHERE id=$1",[line]),()=>check(),/pinned ERP stock lines/);
      await held(()=>w.q("DELETE FROM po_line_items WHERE id=$1",[line]),()=>check(),/pinned ERP stock lines/);
      await held(()=>w.q("UPDATE container_charges SET charge_type='Surcharge' WHERE id=$1",[freight]),()=>check(),/exact invoice charges/);
      await held(()=>w.q("UPDATE voucher_entries SET supplier_id=NULL,ledger_account_id=$1 WHERE id=$2",[w.accounts.destinationPayableAccountId,credit]),()=>check(),/exact local supplier payable/);
      await held(()=>w.q("UPDATE import_logs SET row_count=1 WHERE id=$1",[log]),()=>check(),/exact local container, PO, purchase voucher and import log/);
      // A verified receipt may not skip PENDING_REVIEW by supplying final IDs.
      await held(async()=>undefined,()=>w.q(
        `INSERT INTO factory_dispatch_erp_po_receipts(erp_company_id,factory_company_id,factory_order_id,factory_dispatch_id,po_number,container_number,
          supplier_id,supplier_code,file_hash,payload_fingerprint,invoice_total,file_name,status,container_id,import_log_id,created_by_user_id,imported_at,
          verified_export_id,verified_export_fingerprint,verified_source_fingerprint,verified_import_manifest)
        VALUES($1,$2,1,1,$3,$4,$5,$6,$7,repeat('b',64),18,'factory.xlsx','IMPORTED',$8,$9,$10,NOW(),1,repeat('c',64),repeat('d',64),$11::jsonb)`,
        [erp,factory,poNumber,containerNumber,supplier,supplierRow.code,hash,container,log,w.userId,JSON.stringify(manifest)]
      ),/must start as pending reconciliation/);
      await expect(check()).resolves.toHaveLength(1);
    });
  });
});
