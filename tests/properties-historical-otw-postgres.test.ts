import { buildPhase2ParentReview, buildPhase2SupplierReview, buildPhase2CreditReview } from "../server/services/intercompany/phase2ReviewEvidence";
import { describe,expect,it } from "vitest";
import { and,eq,inArray } from "drizzle-orm";
import { companies,containers,intercompanyImportBatches,intercompanyImportBatchContainers,intercompanyPaymentAllocations,
  intercompanyTradeLineLinks,intercompanyAuditEvents,intercompanyDestinationReceipts,intercompanyDestinationReceiptItems,intercompanyTradeCancellations,inventory,poLineItems,purchaseOrders,vouchers } from "@shared/schema";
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
import { rehearseHistoricalLinkedReceiptTx } from "../server/services/intercompany/receipt";
import { rehearseHistoricalCancellationTx } from "../server/services/intercompany/cancel";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";

describe("Historical OTW conversion disposable database rehearsal",()=>{
  it.each([
    ["direct-git","receive"],["periodic-supplier","receive"],["periodic-freight","receive"],
    ["direct-git","cancel"],["periodic-supplier","cancel"],["periodic-freight","cancel"],
  ] as const)("preserves original canonical IDs, accounting basis and freight creditor (%s / %s)",async(mode,operation)=>{
    await withRolledBackPool(async client=>{
      const w=await createIntercompanyTradeWorld(client);
      const erp=w.destinationCompanyId,properties=w.sourceCompanyId,asOf="2026-06-02";
      const external=await w.supplier(erp,"OTW-EXT","Verified OTW creditor");
      const cash=await w.ledger(erp,"OTW-CASH","Cash");
      const locationId=await w.one("INSERT INTO locations(company_id,code,name) VALUES($1,$2,'Historic ERP receiving yard') RETURNING id",[erp,w.tag+"Y"]);
      const inventoryAccountId=await w.one("INSERT INTO ledger_accounts(company_id,code,name,account_type) VALUES($1,'INVENTORY','Inventory','Asset') RETURNING id",[erp]);
      const purchaseAccount=mode==="direct-git"?w.accounts.destinationGitAccountId:await w.one("INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id",[erp]);
      const freightAccount=mode==="periodic-freight"?await w.ledger(erp,"OTW-FREIGHT","Liability"):null;
      const goods=freightAccount===null?100:80;
      const freight=100-goods;
      const containerId=await w.one(
        "INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',$4,$5,100) RETURNING id",
        [erp,w.tag+"HIST",external,goods,freight]);
      const purchase=await w.one("INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Purchase','2026-06-01',100) RETURNING id",[erp,w.tag+"HISTPO"]);
      await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,100,0)",[purchase,purchaseAccount]);
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,0,$3)",[purchase,external,goods]);
      if(freightAccount!==null)await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,20)",[purchase,freightAccount]);
      const payment=await w.one("INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,'Payment','2026-06-01',70) RETURNING id",[erp,w.tag+"HISTPAY"]);
      await w.q("INSERT INTO voucher_entries(voucher_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,70,0)",[payment,external]);
      await w.q("INSERT INTO voucher_entries(voucher_id,ledger_account_id,debit_amount,credit_amount) VALUES($1,$2,0,70)",[payment,cash]);
      const poId=await w.one("INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status,freight,freight_paid_by,freight_parent_account_id) VALUES($1,$2,$3,$4,$5,$6,'Open',$7,$8,$9) RETURNING id",[erp,containerId,external,purchase,w.tag+"HPO",goods,freight,freightAccount===null?"supplier":"parent",freightAccount]);
      const lineId=await w.one("INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,'Bales',1,$3,$3) RETURNING id",[poId,w.stockItemId,goods]);
      if(freightAccount!==null)await w.q("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',20)",[containerId]);
      const ids=[erp,properties].sort((a,b)=>a-b);
      await db.transaction(async tx=>{
        const topology=await tx.select({id:companies.id,code:companies.code,name:companies.name,parentCompanyId:companies.parentCompanyId,companyType:companies.companyType,active:companies.active,baseCurrency:companies.baseCurrency}).from(companies).where(inArray(companies.id,ids)).orderBy(companies.id);
        const documents=await collectCutoverDocuments(tx,{erpCompanyId:erp,propertiesCompanyId:properties,allCompanyIds:ids,relatedCompanyIds:ids});
        const controls=[];
        for(const companyId of ids)controls.push(await collectCutoverCompanyControls(tx,companyId,asOf));
        const analysis=analyzeCutoverEvidence({documents,controls,propertiesCompanyId:properties,erpCompanyId:erp,asOf});
        const parentReview=buildPhase2ParentReview(documents,erp,asOf);
        const supplierReview=buildPhase2SupplierReview(documents,analysis.supplierRows,erp,properties,new Map(topology.map(c=>[c.id,c.companyType])),analysis.internalSupplierIds,new Map(topology.map(c=>[c.id,c.name])));
        const creditReview=buildPhase2CreditReview(documents,erp,topology.filter(c=>c.parentCompanyId===erp).map(c=>c.id),parentReview);
        const phase2Review={supplierReview,parentReview,creditReview,evidenceDigests:{supplierMasters:auditDigest(documents.supplierMasters),purchaseOrders:auditDigest(documents.pos),vouchers:auditDigest(documents.voucherRows),entries:auditDigest(documents.entries),companyControls:auditDigest(controls),stockMovements:auditDigest([])},postingAuthorized:false as const};
        const data:CutoverBaseline["data"]={schemaVersion:BASELINE_VERSION,propertiesCompanyId:properties,erpCompanyId:erp,asOf,topology,affectedCompanyIds:ids,
          inventoryBasis:"current-inventory-at-snapshot",ledgerBasis:"historical-usd-debit-positive",documents,controls,stockMovements:[],analysis,phase2Review,
          parentChangeProposal:{oldGlobalParentValue:documents.globalParentValue,newGlobalParentId:properties,propertiesCurrentParentId:null,erpCurrentParentId:null,formerChildren:[],manualApprovalRequired:true},postingAuthorized:false};
        const baseline:CutoverBaseline={digest:auditDigest(data),data};
        const request:HistoricalOtwRequest={baselineDigest:baseline.digest,postingDate:asOf,reason:"Verified historical OTW pilot rehearsal",
          mappings:[{sourceSupplierId:external,action:"create",targetSupplierId:null,evidence:"Verified supplier identity"}],
          containerIds:[containerId],confirmations:[{containerId,cost:"100.00",evidence:"Original invoice and freight confirmed"}]};
        const plan=prepareHistoricalOtwPlan(baseline,request);
        expect(plan.data.rows[0].heldReasons).toEqual([]);
        if(mode==="direct-git"){
          expect(plan.data.rows[0].capitalization?.mode).toBe("direct-git");
          expect(plan.data.rows[0].periodicEvidence).toBeNull();
        }else{
          expect(plan.data.rows[0].periodicEvidence).toMatchObject({purchaseAccountId:purchaseAccount,gross:"100.00",freightCredit:freight.toFixed(2)});
          expect(plan.data.rows[0].capitalization).toBeNull();
        }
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
        expect(result.supplierResults.signedTransferTotal).toBe(freightAccount===null?"-30.00":"-10.00");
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
        expect(get("ledger",purchaseAccount)).toBe("100.00");
        if(mode!=="direct-git")expect(get("ledger",w.accounts.destinationGitAccountId)??"0.00").toBe("0.00");
        if(freightAccount!==null){
          expect(get("ledger",freightAccount)).toBe("-20.00");
          expect(dest.freightParentAccountId).toBeNull();
          expect(dest.freightPaidBy).toBe("supplier");
        }
        expect(get("ledger",cash)).toBe("-70.00");
        expect(get("supplier",external)).toBe("0.00");
        expect(get("supplier",w.partnerSupplierId)).toBe("-100.00");
        await expect(applyHistoricalOtwRehearsalTx(tx,baseline,request,plan.digest,{userId:w.userId,username:"historical-otw-test",role:"Developer"})).rejects.toThrow();
        // Receipt is a separate lifecycle operation on the same canonical PO.
        // It must not recreate external liability or invent a periodic GIT journal.
        const verifiedTrade=(await loadTradeTx(tx,trade.tradeId,false)).trade;
        if(operation==="cancel"){
          const cancellationInput={tradeId:trade.tradeId,expectedVersion:verifiedTrade.version,requestKey:w.tag+"-cancel",
            postingDate:"2026-06-20",reason:"Cancel only the new internal resale",
            cancellationEvidence:"Verified goods not received; preserve historical supplier invoice and migration balances",
            sharedChargeDecision:"none" as const,confirmGoodsNotReceived:true,confirmNoRealCashReversal:true};
          const actor=w.identity(erp,"Developer");
          const canceled=await rehearseHistoricalCancellationTx(tx,cancellationInput,actor,verifiedTrade);
          expect(canceled).toMatchObject({tradeId:trade.tradeId,canceled:true,replayed:false,releasedCredit:"0.00"});
          await assertTransactionCompanyScope(tx,erp);
          const [record]=await tx.select().from(intercompanyTradeCancellations).where(eq(intercompanyTradeCancellations.tradeId,trade.tradeId));
          expect(record.landedCost).toBe("100.00");
          const final=await collectCutoverCompanyControls(tx,erp,"2026-06-20");
          const balance=(kind:string,id:number)=>final.ledger.find(l=>l.kind===kind&&l.id===id)?.historicalBaseClosing??"0.00";
          expect(balance("ledger",purchaseAccount)).toBe("0.00");
          expect(balance("supplier",w.partnerSupplierId)).toBe("0.00");
          expect(balance("ledger",cash)).toBe("-70.00");
          if(freightAccount!==null)expect(balance("ledger",freightAccount)).toBe("-20.00");
          const source=await collectCutoverCompanyControls(tx,properties,"2026-06-20");
          expect(source.ledger.find(l=>l.kind==="supplier"&&l.id===result.supplierResults.results[0].targetSupplierId)?.historicalBaseClosing).toBe(freightAccount===null?"-30.00":"-10.00");
          expect(source.ledger.find(l=>l.kind==="ledger"&&l.id===w.accounts.sourceReceivableAccountId)?.historicalBaseClosing??"0.00").toBe("0.00");
          expect(await rehearseHistoricalCancellationTx(tx,cancellationInput,actor,verifiedTrade)).toMatchObject({cancellationId:record.id,replayed:true});
          await expect(rehearseHistoricalCancellationTx(tx,{...cancellationInput,reason:"Changed cancel evidence"},actor,verifiedTrade)).rejects.toThrow();
          await assertOriginalVoucherEvidence(tx,baseline,ids);
          return;
        }
        const receiptInput={tradeId:trade.tradeId,expectedVersion:verifiedTrade.version,
          requestKey:w.tag+"-receipt",postingDate:"2026-06-20",locationId,inventoryAccountId,
          arrivalEvidence:"Verified physical arrival for historical receipt test",reason:"Verified stock receipt",
          confirmPhysicalArrival:true,confirmNoAdditionalUnpostedCharges:true};
        const receiver=w.identity(erp,"Developer");
        const posted=await rehearseHistoricalLinkedReceiptTx(tx,receiptInput,receiver,verifiedTrade);
        expect(posted).toMatchObject({tradeId:trade.tradeId,landedCost:"100.00",replayed:false});
        await assertTransactionCompanyScope(tx,erp);
        const [receipt]=await tx.select().from(intercompanyDestinationReceipts).where(eq(intercompanyDestinationReceipts.id,posted.receiptId));
        expect(receipt.accountingBasis).toBe(mode==="direct-git"?"git":"historical-periodic");
        if(mode==="direct-git")expect(receipt.receiptVoucherId).not.toBeNull();
        else expect(receipt.receiptVoucherId).toBeNull();
        const items=await tx.select().from(intercompanyDestinationReceiptItems).where(eq(intercompanyDestinationReceiptItems.receiptId,receipt.id));
        expect(items).toHaveLength(1);
        expect(items[0]).toMatchObject({stockItemId:w.stockItemId,quantity:"1.000",landedValue:"100.00",valueMoved:"100.00"});
        const [receivedStock]=await tx.select().from(inventory).where(and(eq(inventory.companyId,erp),eq(inventory.locationId,locationId),eq(inventory.stockItemId,w.stockItemId)));
        expect(Number(receivedStock.quantity)).toBe(1);
        expect(Number(receivedStock.totalValue)).toBe(100);
        await w.q("SET CONSTRAINTS ic_destination_receipt_sum, ic_destination_receipt_item_sum IMMEDIATE");
        const final=await collectCutoverCompanyControls(tx,erp,"2026-06-20");
        const finalBalance=(kind:string,id:number)=>final.ledger.find(l=>l.kind===kind&&l.id===id)?.historicalBaseClosing??"0.00";
        expect(finalBalance("ledger",purchaseAccount)).toBe(mode==="direct-git"?"0.00":"100.00");
        expect(finalBalance("ledger",inventoryAccountId)).toBe(mode==="direct-git"?"100.00":"0.00");
        expect(finalBalance("ledger",cash)).toBe("-70.00");
        expect(finalBalance("supplier",external)).toBe("0.00");
        expect(finalBalance("supplier",w.partnerSupplierId)).toBe("-100.00");
        if(freightAccount!==null)expect(finalBalance("ledger",freightAccount)).toBe("-20.00");
        expect(await rehearseHistoricalLinkedReceiptTx(tx,receiptInput,receiver,verifiedTrade)).toMatchObject({receiptId:posted.receiptId,replayed:true});
        await expect(rehearseHistoricalLinkedReceiptTx(tx,{...receiptInput,reason:"Changed receipt reason"},receiver,verifiedTrade)).rejects.toThrow();
        await assertOriginalVoucherEvidence(tx,baseline,ids);
      });
    });
  },120000);
});
