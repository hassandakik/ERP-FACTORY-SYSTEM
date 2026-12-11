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
      await expect(apply("115",correctionId,"11")).rejects.toThrow();
      expect((await apply("110",correctionId)).body.correctionAmount).toBe("-50.00");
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
    });
  },60000);
});
