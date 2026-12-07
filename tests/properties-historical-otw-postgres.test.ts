import { describe,expect,it } from "vitest";
import { and,eq,inArray } from "drizzle-orm";
import { companies,containers,intercompanyImportBatches,intercompanyImportBatchContainers,intercompanyPaymentAllocations,
  intercompanyTradeLineLinks,intercompanyAuditEvents,poLineItems,purchaseOrders,vouchers } from "@shared/schema";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { collectCutoverDocuments } from "../server/services/intercompany/collectCutoverDocuments";
import { collectCutoverCompanyControls } from "../server/services/intercompany/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "../server/services/intercompany/analyzeCutoverEvidence";
import { auditDigest,BASELINE_VERSION } from "../server/services/intercompany/cutoverAuditCore";
import type { CutoverBaseline } from "../server/services/intercompany/supplierTransferPlan";
import { prepareHistoricalOtwPlan,type HistoricalOtwRequest } from "../server/services/intercompany/prepareHistoricalOtwPlan";
import { applyHistoricalOtwRehearsalTx } from "../server/services/intercompany/applyHistoricalOtwRehearsalTx";
import { loadTradeTx } from "../server/services/intercompany/tradeSyncLoadTradeTx";
import { historicalOtwKey } from "../server/services/intercompany/historicalOtwProvenance";

describe("Historical OTW conversion disposable database rehearsal",()=>{
  it("preserves the original canonical container, ERP PO and line; resells at cost without new external debt or stock receipt",async()=>{
    await withRolledBackPool(async client=>{
      const w=await createIntercompanyTradeWorld(client);
      const erp=w.destinationCompanyId,properties=w.sourceCompanyId,asOf="2026-06-02";
      const external=await w.supplier(erp,"OTW-EXT","Verified OTW creditor");
      const cash=await w.ledger(erp,"OTW-CASH","Cash");
      const containerId=await w.one(
        "INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',100,0,100) RETURNING id",
        [erp,w.tag+"HIST",external]);
      const purchase=await w.one("INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Purchase','2026-06-01',100) RETURNING id",[erp,w.tag+"HISTPO"]);
      await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,100,0)",[purchase,w.accounts.destinationGitAccountId]);
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,100)",[purchase,external]);
      const payment=await w.one("INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Payment','2026-06-01',70) RETURNING id",[erp,w.tag+"HISTPAY"]);
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,70,0)",[payment,external]);
      await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,70)",[payment,cash]);
      const poId=await w.one("INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status) VALUES($1,$2,$3,$4,$5,100,'Open') RETURNING id",[erp,containerId,external,purchase,w.tag+"HPO"]);
      const lineId=await w.one("INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Bales',1,100,100) RETURNING id",[poId,w.stockItemId]);
      const ids=[erp,properties].sort((a,b)=>a-b);
      await db.transaction(async tx=>{
        const topology=await tx.select({id:companies.id,code:companies.code,name:companies.name,parentCompanyId:companies.parentCompanyId,companyType:companies.companyType,active:companies.active,baseCurrency:companies.baseCurrency}).from(companies).where(inArray(companies.id,ids)).orderBy(companies.id);
        const documents=await collectCutoverDocuments(tx,{erpCompanyId:erp,propertiesCompanyId:properties,allCompanyIds:ids,relatedCompanyIds:ids});
        const controls=[];
        for(const companyId of ids)controls.push(await collectCutoverCompanyControls(tx,companyId,asOf));
        const analysis=analyzeCutoverEvidence({documents,controls,propertiesCompanyId:properties,erpCompanyId:erp,asOf});
        const data:CutoverBaseline["data"]={schemaVersion:BASELINE_VERSION,propertiesCompanyId:properties,erpCompanyId:erp,asOf,topology,affectedCompanyIds:ids,
          inventoryBasis:"current-inventory-at-snapshot",ledgerBasis:"historical-usd-debit-positive",documents,controls,stockMovements:[],analysis,
          parentChangeProposal:{oldGlobalParentValue:documents.globalParentValue,newGlobalParentId:properties,propertiesCurrentParentId:null,erpCurrentParentId:null,formerChildren:[],manualApprovalRequired:true},postingAuthorized:false};
        const baseline:CutoverBaseline={digest:auditDigest(data),data};
        const request:HistoricalOtwRequest={baselineDigest:baseline.digest,postingDate:asOf,reason:"Verified historical OTW pilot rehearsal",
          mappings:[{sourceSupplierId:external,action:"create",targetSupplierId:null,evidence:"Verified supplier identity"}],
          containerIds:[containerId],confirmations:[{containerId,cost:"100.00",evidence:"Original invoice and freight confirmed"}]};
        const plan=prepareHistoricalOtwPlan(baseline,request);
        expect(plan.data.rows[0].heldReasons).toEqual([]);
        expect(plan.data.readyContainerIds).toEqual([containerId]);
        expect(plan.data.landedTotal).toBe("100.00");
        const wrongCost=prepareHistoricalOtwPlan(baseline,{...request,confirmations:[{containerId,cost:"100.01",evidence:"Original invoice and freight confirmed"}]});
        expect(wrongCost.data.readyContainerIds).toEqual([]);
        const offloadedData={...data,documents:{...documents,physical:documents.physical.map(c=>c.id===containerId?{...c,status:"OFFLOADED"}:c)}};
        const offloaded={data:offloadedData,digest:auditDigest(offloadedData)};
        expect(prepareHistoricalOtwPlan(offloaded,{...request,baselineDigest:offloaded.digest}).data.readyContainerIds).toEqual([]);
        const result=await applyHistoricalOtwRehearsalTx(tx,baseline,request,plan.digest,{userId:w.userId,username:"historical-otw-test",role:"Developer"});
        const trade=result.results[0];
        expect(trade).toMatchObject({containerId,destinationPoId:poId,cost:"100.00",originalPurchaseVoucherId:purchase});
        expect(result.supplierResults.signedTransferTotal).toBe("-30.00");
        const [physical]=await tx.select().from(containers).where(eq(containers.id,containerId));
        expect(physical.companyId).toBe(properties);
        expect(physical.status).toBe("OTW");
        const [dest]=await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id,poId));
        expect(dest.supplierId).toBe(w.partnerSupplierId);
        const [line]=await tx.select().from(poLineItems).where(eq(poLineItems.id,lineId));
        expect(line.poId).toBe(poId);
        const [link]=await tx.select().from(intercompanyTradeLineLinks).where(eq(intercompanyTradeLineLinks.tradeId,trade.tradeId));
        expect(link.originalExcelRow).toBeNull();
        expect(link.originalPoLineId).toBe(lineId);
        const [imported]=await tx.select().from(intercompanyImportBatchContainers).where(eq(intercompanyImportBatchContainers.tradeId,trade.tradeId));
        const [batch]=await tx.select().from(intercompanyImportBatches).where(eq(intercompanyImportBatches.id,imported.batchId));
        expect(batch.originKind).toBe("historical-po");
        expect(batch.fileSha256).toBe(trade.manifestDigest);
        const [audit]=await tx.select().from(intercompanyAuditEvents).where(eq(intercompanyAuditEvents.eventKey,historicalOtwKey(containerId)));
        expect((audit.payload as {noNewExternalLiability:boolean}).noNewExternalLiability).toBe(true);
        expect(await tx.select().from(intercompanyPaymentAllocations).where(eq(intercompanyPaymentAllocations.tradeId,trade.tradeId))).toHaveLength(0);
        const original=await tx.select().from(vouchers).where(and(inArray(vouchers.id,[purchase,payment]),eq(vouchers.companyId,erp)));
        expect(original).toHaveLength(2);
        expect(original.every(v=>!v.deletedAt)).toBe(true);
        expect((await loadTradeTx(tx,trade.tradeId,false)).originKind).toBe("historical-po");
        await expect(loadTradeTx(tx,trade.tradeId)).rejects.toThrow("dedicated lifecycle");
        const after=await collectCutoverCompanyControls(tx,erp,asOf);
        const get=(kind:string,id:number)=>after.ledger.find(l=>l.kind===kind&&l.id===id)?.historicalBaseClosing;
        expect(get("ledger",w.accounts.destinationGitAccountId)).toBe("100.00");
        expect(get("ledger",cash)).toBe("-70.00");
        expect(get("supplier",external)).toBe("0.00");
        expect(get("supplier",w.partnerSupplierId)).toBe("-100.00");
        await expect(applyHistoricalOtwRehearsalTx(tx,baseline,request,plan.digest,{userId:w.userId,username:"historical-otw-test",role:"Developer"})).rejects.toThrow();
      });
    });
  },120000);
});
