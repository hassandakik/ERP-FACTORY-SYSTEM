/** Database-backed regression; the company and all accounting writes roll back. */
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db, type DbTransaction } from "../server/db";
import { resultRows } from "../server/lib/queryResult";
import { MoneyDecimal } from "../server/lib/money";
import { loadRefSacStockRows } from "../server/services/factory/refSacStockReport";
import { loadRefSacSales } from "../server/services/factory/ref-sac-report/refSacSalesReport";
import { postFactoryPosReceiptTx } from "../server/services/accounting/factoryPosReceipt";
import { reverseFactoryPosSaleFinancialsTx } from "../server/services/factory/factoryPosSale/factoryPosSaleFinancials";

class RollbackFixture extends Error {}
const one = async (tx: DbTransaction, query: ReturnType<typeof sql>) => resultRows(await tx.execute(query))[0];
const id = async (tx: DbTransaction, query: ReturnType<typeof sql>) => Number((await one(tx,query)).id);

describe("REF SAC report SQL and accounting integration", () => {
  it("conserves physical stock and reconciles cash, credit and reversed POS receipts", async () => {
    let completed = false;
    try {
      await db.transaction(async tx => {
        const suffix = randomUUID().slice(0,12);
        const companyId = await id(tx,sql`INSERT INTO companies(code,name,company_type)
          VALUES (${"RS6"+suffix},'REF SAC test','factory') RETURNING id`);
        const locationId = await id(tx,sql`INSERT INTO locations(company_id,code,name)
          VALUES (${companyId},'A','Yard A') RETURNING id`);
        const otherLocation = await id(tx,sql`INSERT INTO locations(company_id,code,name)
          VALUES (${companyId},'B','Yard B') RETURNING id`);
        const productId = await id(tx,sql`INSERT INTO factory_bale_products(company_id,code,name)
          VALUES (${companyId},'CRM','Cream') RETURNING id`);
        const customerId = await id(tx,sql`INSERT INTO customers(company_id,code,legal_name)
          VALUES (${companyId},'C','Customer') RETURNING id`);
        const cashAccountId = await id(tx,sql`INSERT INTO ledger_accounts(company_id,code,name,account_type)
          VALUES (${companyId},'CASH-RS6','Cash','Cash') RETURNING id`);
        const master = await id(tx,sql`INSERT INTO factory_master_bales
          (company_id,product_id,location_id,original_weight_kg,business_date,created_by)
          VALUES (${companyId},${productId},${locationId},100,'2026-11-28','test') RETURNING id`);
        const sack = async (kg:string,price:string) => one(tx,sql`INSERT INTO factory_ref_sacs
          (company_id,master_bale_id,weight_kg,selling_price,created_by)
          VALUES (${companyId},${master},${kg}::numeric,${price}::numeric,'test') RETURNING id,reference_number`);
        const a = await sack("20.125","80");
        const b = await sack("30.000","110");
        const c = await sack("40.000","150");
        await tx.execute(sql`UPDATE factory_ref_sacs SET voided_at=clock_timestamp(),voided_by='test' WHERE id=${Number(c.id)}`);
        const filters = {expectedCompanyId:companyId,locationId};
        const inventory = () => loadRefSacStockRows(tx,companyId,filters,true);
        expect((await inventory()).totals).toMatchObject({
          originalKg:"100.000",remainingKg:"49.875",availableKg:"50.125",
          physicalKg:"100.000",availableCount:2,availableSellingUsd:"190.00",voidedCount:1,
        });
        expect((await loadRefSacStockRows(tx,companyId,{locationId:otherLocation},true)).stock).toEqual([]);
        expect((await loadRefSacStockRows(tx,companyId,filters,false)).totals.availableSellingUsd).toBeNull();

        async function sell(s:Record<string,unknown>,kg:string,price:number,credit:boolean,mixed:number) {
          const total=price+mixed;
          const deposit=credit?25:0;
          const number="FPOS-RS-"+suffix+(credit?"-CREDIT":"-CASH");
          const saleId=await id(tx,sql`INSERT INTO factory_pos_sales
            (company_id,sale_number,tx_date,location_id,customer_id,customer_name,cash_account_id,
             payment_type,deposit_amount,total_amount,currency_code,has_ref_sacs,status)
            VALUES (${companyId},${number},'2026-11-28',${locationId},${credit?customerId:null},'Test customer',
              ${cashAccountId},${credit?"CREDIT":"CASH"},${deposit},${total},'USD',true,'COMPLETED') RETURNING id`);
          await tx.execute(sql`INSERT INTO factory_pos_sale_items
            (company_id,sale_id,product_id,product_name,quantity,unit_price,total_amount,currency_code,ref_sac_reference,ref_sac_weight_kg)
            VALUES (${companyId},${saleId},${productId},'Cream',1,${price},${price},'USD',${String(s.reference_number)},${kg}::numeric)`);
          if(mixed) await tx.execute(sql`INSERT INTO factory_pos_sale_items
            (company_id,sale_id,product_name,quantity,unit_price,total_amount,currency_code)
            VALUES (${companyId},${saleId},'Ordinary POS item',1,${mixed},${mixed},'USD')`);
          await tx.execute(sql`UPDATE factory_ref_sacs SET sold_sale_id=${saleId} WHERE id=${Number(s.id)}`);
          await tx.execute(sql`INSERT INTO factory_daybook_entries
            (company_id,tx_date,tx_type,reference_id,reference_table,description,currency_code,amount_currency,amount_usd)
            VALUES (${companyId},'2026-11-28','BALE_SALE',${saleId},'factory_pos_sales','Test sale','USD',${total},${total})`);
          if(credit) await tx.execute(sql`INSERT INTO customer_balances
            (company_id,customer_id,transaction_date,transaction_type,reference_id,reference_type,debit_amount,credit_amount,balance,currency,description)
            VALUES (${companyId},${customerId},'2026-11-28','SALE',${saleId},'FACTORY_POS_SALE',${total},0,${total},'USD','Test sale'),
              (${companyId},${customerId},'2026-11-28','PAYMENT',${saleId},'FACTORY_POS_DEPOSIT',0,${deposit},${total-deposit},'USD','Deposit')`);
          await postFactoryPosReceiptTx(tx,{
            companyId,saleId,saleNumber:number,voucherDate:"2026-11-28",currency:"USD",rate:"1",
            customerId:credit?customerId:null,cashAccountId,isCredit:credit,total:new MoneyDecimal(total),
            deposit:new MoneyDecimal(deposit),deductions:[],
          });
          return saleId;
        }

        const cashSale=await sell(a,"20.125",80,false,40);
        const creditSale=await sell(b,"30.000",110,true,0);
        expect((await inventory()).totals).toMatchObject({
          remainingKg:"49.875",availableKg:"0.000",soldKg:"50.125",physicalKg:"49.875",availableSellingUsd:"0.00",
        });
        const report=await loadRefSacSales(tx,companyId,filters,true);
        expect(report.salesSummary).toMatchObject({completedCount:2,completedKg:"50.125",completedRevenueUsd:"190.00",reviewSaleCount:0});
        expect(report.sales.find(row=>row.saleId===cashSale)).toMatchObject({
          refSacRevenueUsd:"80.00",wholeSaleUsd:"120.00",voucherRevenueUsd:"120.00",reconciliation:"matched",
        });
        expect(report.sales.find(row=>row.saleId===creditSale)?.reconciliation).toBe("matched");
        expect((await loadRefSacSales(tx,companyId,{...filters,customerId},true)).salesSummary.completedRevenueUsd).toBe("110.00");
        expect((await loadRefSacSales(tx,companyId,{...filters,from:"2026-11-29"},true)).sales).toEqual([]);
        expect((await loadRefSacSales(tx,companyId,{...filters,container:"TEST"},true)).salesExcludedByContainer).toBe(true);
        const hidden=await loadRefSacSales(tx,companyId,filters,false);
        expect(hidden.salesSummary.completedRevenueUsd).toBeNull();
        expect(hidden.sales.every(row=>row.refSacRevenueUsd===null&&row.voucherRevenueUsd===null&&row.reconciliation==="hidden")).toBe(true);

        await tx.execute(sql`UPDATE factory_daybook_entries SET amount_usd=109 WHERE company_id=${companyId}
          AND reference_table='factory_pos_sales' AND reference_id=${creditSale}`);
        expect((await loadRefSacSales(tx,companyId,filters,true)).salesSummary.reviewSaleCount).toBe(1);
        await tx.execute(sql`UPDATE factory_daybook_entries SET amount_usd=110 WHERE company_id=${companyId}
          AND reference_table='factory_pos_sales' AND reference_id=${creditSale}`);

        await reverseFactoryPosSaleFinancialsTx(tx,companyId,creditSale);
        await tx.execute(sql`UPDATE factory_pos_sales SET status='VOIDED' WHERE company_id=${companyId} AND id=${creditSale}`);
        await tx.execute(sql`UPDATE factory_ref_sacs SET sold_sale_id=NULL WHERE company_id=${companyId} AND sold_sale_id=${creditSale}`);
        const reversed=await loadRefSacSales(tx,companyId,filters,true);
        expect(reversed.salesSummary).toMatchObject({completedCount:1,completedRevenueUsd:"80.00",reversedCount:1,reversedRevenueUsd:"110.00",reviewSaleCount:0});
        expect(reversed.sales.find(row=>row.saleId===creditSale)?.reconciliation).toBe("reversed");
        expect((await inventory()).totals).toMatchObject({
          remainingKg:"49.875",availableKg:"30.000",soldKg:"20.125",physicalKg:"79.875",availableSellingUsd:"110.00",
        });
        completed=true;
        throw new RollbackFixture();
      });
    } catch(error) {
      if(!(error instanceof RollbackFixture)) throw error;
    }
    expect(completed).toBe(true);
  },60000);
});
