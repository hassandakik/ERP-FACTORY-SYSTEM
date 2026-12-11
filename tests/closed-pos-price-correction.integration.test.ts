/**
 * Real database transaction test, using only the rolled-back test fixture.
 * No production connection or real fiscal close is involved.
 */
import { describe, expect, it } from "vitest";
import { db } from "../server/db";
import { postClosedPosPriceCorrectionTx } from "../server/services/pos/edit/postClosedPosPriceCorrection";
import { assertVoucherEditableTx } from "../server/services/accounting/voucherCorrection";
import { closeBooks, ledger } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld } from "./helpers/rolledBackFactoryApp";

describe("closed ERP POS price correction", () => {
  it("keeps closed stock, sale and entries unchanged; records only current-period deltas", async () => {
    await withFactoryWorld(async (w) => {
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1", [w.companyId]);
      const cash = await ledger(w, "CASH", "Cash");
      const revenue = await ledger(w, "SALES", "Income");
      const item = await w.one("INSERT INTO stock_items (company_id,code,name,uom) VALUES ($1,$2,'Correction SKU','PCS') RETURNING id", [w.companyId,w.tag+"SKU"]);
      const voucherId = await w.one("INSERT INTO vouchers (company_id,voucher_number,voucher_type,voucher_date,total_amount,location_id,currency,optional) VALUES ($1,$2,'Sales','2026-01-15',1000,$3,'USD',false) RETURNING id",[w.companyId,w.tag+"SALE",w.locationId]);
      await w.q("INSERT INTO voucher_entries (company_id,voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES ($1,$2,$3,1000,0),($1,$2,$4,0,1000)",[w.companyId,voucherId,cash,revenue]);
      const line = await w.one("INSERT INTO sales_items (voucher_id,stock_item_id,quantity,selling_price,cost_price,total_sales,total_cost,profit,value_moved) VALUES ($1,$2,10,100,70,1000,700,300,700) RETURNING id",[voucherId,item]);
      await w.q("INSERT INTO inventory (company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES ($1,$2,$3,20,70,1400)",[w.companyId,w.locationId,item]);
      await closeBooks(w,"2026-01-31");
      const original = async () => ({
        voucher: await w.q("SELECT * FROM vouchers WHERE id=$1",[voucherId]),
        entries: await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id",[voucherId]),
        items: await w.q("SELECT * FROM sales_items WHERE voucher_id=$1 ORDER BY id",[voucherId]),
        stock: await w.q("SELECT * FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3",[w.companyId,w.locationId,item]),
      });
      const before = await original();
      const apply = (price:string, revision:number, quantity="10") => db.transaction(tx=>postClosedPosPriceCorrectionTx(tx,{
        voucherId,currentCompanyId:w.companyId,userId:w.userId,username:w.username,userRole:"Admin",canSellNegativeStock:false,
        body:{closedPeriodCorrectionRevision:revision,description:"",items:[{id:line,stockItemId:item,quantity,sellingPrice:price}],paymentAccountType:"cash",paymentAccountId:cash,isCreditSale:false,voucherDate:"2026-01-15",locationId:w.locationId},
      }));
      const first = await apply("115",0);
      expect(first.body.correctionAmount).toBe("150.00");
      const correctionId = first.body.voucher!.id;
      expect(first.body.correctionDate).not.toBe("2026-01-15");
      expect(await original()).toEqual(before);
      expect((await apply("115",0)).body.correctionAmount).toBe("0.00");
      await expect(apply("120",0)).rejects.toMatchObject({code:"STALE_DOCUMENT"});
      const second = await apply("110",correctionId);
      expect(second.body.correctionAmount).toBe("-50.00");
      const deltas = await w.q(`SELECT count(*)::int AS count, sum(s.total_sales)::numeric AS revenue,
        sum(s.quantity)::numeric AS qty,sum(s.total_cost)::numeric AS cost
        FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id
        WHERE v.company_id=$1 AND v.source_module='ERP_POS_CORRECTION'`,[w.companyId]);
      expect(deltas[0].count).toBe(2);
      expect(Number(deltas[0].revenue)).toBe(100);
      expect(Number(deltas[0].qty)).toBe(0);
      expect(Number(deltas[0].cost)).toBe(0);
      expect(await original()).toEqual(before);
      await expect(db.transaction(tx=>assertVoucherEditableTx(tx,correctionId,{companyId:w.companyId}))).rejects.toMatchObject({code:"CLOSED_POS_CORRECTION_IMMUTABLE"});
      const increased = await apply("110",second.body.voucher!.id,"12");
      expect(increased.body.correctionAmount).toBe("220.00");
      expect(increased.body.costProfitDelta).toBe("80.00");
      const afterIncrease = await original();
      expect(afterIncrease.items).toEqual(before.items);
      expect(afterIncrease.entries).toEqual(before.entries);
      expect(Number(afterIncrease.stock[0].quantity)).toBe(18);
      expect(Number(afterIncrease.stock[0].total_value)).toBe(1260);
      const decreased = await apply("110",increased.body.voucher!.id,"9");
      expect(decreased.body.correctionAmount).toBe("-330.00");
      expect(decreased.body.costProfitDelta).toBe("-120.00");
      expect(Number((await original()).stock[0].quantity)).toBe(21);
      const alternate = await w.one("INSERT INTO stock_items (company_id,code,name,uom) VALUES ($1,$2,'Replacement SKU','PCS') RETURNING id",[w.companyId,w.tag+"ALT"]);
      await w.q("INSERT INTO inventory (company_id,location_id,stock_item_id,quantity,average_rate,total_value) VALUES ($1,$2,$3,20,50,1000)",[w.companyId,w.locationId,alternate]);
      const cash2 = await ledger(w,"CASH2","Cash");
      const replacement = await db.transaction(tx=>postClosedPosPriceCorrectionTx(tx,{
        voucherId,currentCompanyId:w.companyId,userId:w.userId,username:w.username,userRole:"Admin",canSellNegativeStock:false,
        body:{closedPeriodCorrectionRevision:decreased.body.voucher!.id,description:"",items:[{stockItemId:alternate,quantity:"9",sellingPrice:"110"}],paymentAccountType:"cash",paymentAccountId:cash2,isCreditSale:false,voucherDate:"2026-01-15",locationId:w.locationId},
      }));
      expect(replacement.body.correctionAmount).toBe("0.00");
      expect(replacement.body.costProfitDelta).toBe("180.00");
      expect(Number((await original()).stock[0].quantity)).toBe(30);
      expect(Number((await w.q("SELECT quantity FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3",[w.companyId,w.locationId,alternate]))[0].quantity)).toBe(11);
      const cancel=()=>db.transaction(tx=>postClosedPosPriceCorrectionTx(tx,{voucherId,currentCompanyId:w.companyId,userId:w.userId,username:w.username,userRole:"Admin",canSellNegativeStock:false,body:{description:"",items:[],paymentAccountType:undefined,paymentAccountId:undefined,isCreditSale:undefined,voucherDate:undefined,locationId:undefined}},{cancel:true}));
      expect((await cancel()).body.correctionAmount).toBe("-990.00");
      expect((await cancel()).body.correctionAmount).toBe("0.00");
      expect(Number((await w.q("SELECT quantity FROM inventory WHERE company_id=$1 AND location_id=$2 AND stock_item_id=$3",[w.companyId,w.locationId,alternate]))[0].quantity)).toBe(20);
      expect((await original()).items).toEqual(before.items);
      expect((await original()).entries).toEqual(before.entries);
      const net=await w.q("SELECT sum(s.total_sales) AS revenue,sum(s.total_cost) AS cost,sum(s.quantity) AS quantity FROM sales_items s JOIN vouchers v ON v.id=s.voucher_id WHERE v.company_id=$1 AND (v.id=$2 OR v.source_module='ERP_POS_CORRECTION')",[w.companyId,voucherId]);
      expect(Number(net[0].revenue)).toBe(0);
      expect(Number(net[0].cost)).toBe(0);
      expect(Number(net[0].quantity)).toBe(0);
    });
  },60000);
});

import { changeManagementPeriod } from "../server/services/accounting/managementPeriodLock";
import { readCanonicalErpNetPosition,readCanonicalErpPositionPeriod } from "../server/helpers/readCanonicalErpNetPosition";
import { computeNetPositionFigures } from "../server/routes/stats/computeNetPositionFigures";
import { postErpVoucherTx } from "../server/services/accounting/erp-voucher-posting/erpVoucherPosting";
import { correctClosedManagementLedgerTx } from "../server/services/accounting/closedManagementLedgerCorrection";
import { readVoucherEditVersion } from "../server/services/accounting/voucher/voucherEditVersion";
import { sql } from "drizzle-orm";
import type { Request, Response } from "express";
describe("ERP management period (no fiscal closing journal)",()=>{
  it("freezes a dated snapshot, protects history and shares the same baseline with Excel",async()=>{
    await withFactoryWorld(async w=>{
      await w.q("UPDATE companies SET company_type='erp' WHERE id=$1",[w.companyId]);
      const cash=await ledger(w,"MGCASH","Cash");
      const exp=await ledger(w,"MGEXP","Expense");
      const posted=await db.transaction(tx=>postErpVoucherTx(tx,{companyId:w.companyId,voucherType:"Journal",voucherDate:"2026-01-15",currency:"USD",description:"Original expense",lines:[{ledgerAccountId:exp,debit:"100"},{ledgerAccountId:cash,credit:"100"}],source:{type:"manual-journal",id:"mg-"+w.tag},actor:{userId:w.userId,username:w.username}}));
      const actor={userId:w.userId,username:w.username,role:"Admin"};
      const preview=await changeManagementPeriod(w.companyId,actor,{action:"preview",date:"2026-01-31"});
      if(!("snapshotHash" in preview)) throw new Error("Missing management preview");
      const count=()=>w.q("SELECT count(*)::int AS n FROM vouchers WHERE company_id=$1",[w.companyId]);
      const before=await count();
      await changeManagementPeriod(w.companyId,actor,{action:"lock",date:"2026-01-31",expectedRevision:0,expectedSnapshotHash:preview.snapshotHash,reason:"Test approved opening"});
      expect(await count()).toEqual(before);
      expect(await w.q("SELECT count(*)::int AS n FROM fiscal_period_closures WHERE company_id=$1",[w.companyId])).toEqual([{n:0}]);
      await expect(db.transaction(tx=>tx.execute(sql`UPDATE vouchers SET total_amount=50 WHERE id=${posted.voucher.id}`))).rejects.toThrow();
      const version=await readVoucherEditVersion(db,posted.voucher.id,w.companyId);
      const original=await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id",[posted.voucher.id]);
      const correction=()=>db.transaction(tx=>correctClosedManagementLedgerTx(tx,{companyId:w.companyId,voucherId:posted.voucher.id,role:"Admin",actor,versionCheck:{expectedVersion:version??undefined,route:"test"},proposed:{voucher:{companyId:w.companyId,voucherType:"Journal",voucherDate:"2026-01-15",currency:"USD",totalAmount:"125",description:"Corrected expense"},entries:[{ledgerAccountId:exp,debitAmount:"125",creditAmount:"0"},{ledgerAccountId:cash,debitAmount:"0",creditAmount:"125"}]}}));
      const corrected=await correction();
      expect(corrected?.closedPeriodCorrection).toBe(true);
      expect(await w.q("SELECT * FROM voucher_entries WHERE voucher_id=$1 ORDER BY id",[posted.voucher.id])).toEqual(original);
      expect(await count()).toEqual([{n:before[0].n+2}]);
      await expect(correction()).rejects.toThrow();
      expect(await count()).toEqual([{n:before[0].n+2}]);
      const opening=await readCanonicalErpNetPosition(w.companyId,"2026-01-31",false,true);
      expect(opening.netPosition).toBe(preview.snapshot.netPosition);
      const end=corrected!.correctionDate;
      const period=await readCanonicalErpPositionPeriod(w.companyId,"2026-02-01",end);
      const actual=await readCanonicalErpNetPosition(w.companyId,end);
      expect(period.netPosition).toBeCloseTo(actual.netPosition-opening.netPosition,2);
      const figures=await computeNetPositionFigures({session:{currentCompanyId:w.companyId},query:{fromDate:"2026-02-01",toDate:end}} as unknown as Request,{} as Response);
      expect(figures.done).toBe(false);
      if(!figures.done) expect(figures.forUsTotal-figures.onUsTotal).toBeCloseTo(period.netPosition,2);
      await changeManagementPeriod(w.companyId,actor,{action:"reopen",expectedRevision:1,reason:"Authorized test reopen"});
      expect(await count()).toEqual([{n:before[0].n+2}]);
    });
  },60000);
});
