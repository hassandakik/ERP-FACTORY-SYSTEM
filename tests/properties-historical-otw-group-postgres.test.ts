import { buildPhase2ParentReview, buildPhase2SupplierReview, buildPhase2CreditReview } from "../server/services/intercompany/phase2ReviewEvidence";
import { describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { companies, poLineItems, purchaseOrders } from "@shared/schema";
import { db } from "../server/db";
import { withRolledBackPool } from "./helpers/routedPoolClient";
import { createIntercompanyTradeWorld } from "./helpers/intercompanyTradeFixture";
import { collectCutoverDocuments } from "../server/services/intercompany/collectCutoverDocuments";
import { collectCutoverCompanyControls } from "../server/services/intercompany/collectCutoverCompanyControls";
import { analyzeCutoverEvidence } from "../server/services/intercompany/analyzeCutoverEvidence";
import { auditDigest, BASELINE_VERSION } from "../server/services/intercompany/cutoverAuditCore";
import type { CutoverBaseline } from "../server/services/intercompany/supplierTransferPlan";
import { prepareHistoricalOtwPlan, type HistoricalOtwRequest } from "../server/services/intercompany/prepareHistoricalOtwPlan";
import { applyHistoricalOtwRehearsalTx } from "../server/services/intercompany/applyHistoricalOtwRehearsalTx";
import { assertOriginalVoucherEvidence } from "../server/services/intercompany/assertOriginalVoucherEvidence";
import { assertTransactionCompanyScope } from "../server/services/security/transactionCompanyScope";

describe("Historical group OTW rollback-only rehearsal", () => {
  it("centralizes one creditor once, preserves both old books and reuses an exact group article", async () => {
    await withRolledBackPool(async client => {
      const w = await createIntercompanyTradeWorld(client);
      const properties=w.sourceCompanyId, erp=w.destinationCompanyId, asOf="2026-06-02";
      const child=await w.company("C","erp");
      await w.q("UPDATE companies SET parent_company_id=$1 WHERE id=$2",[erp,child]);
      await w.q("INSERT INTO user_company_roles(user_id,company_id,role) VALUES($1,$2,'Owner')",[w.userId,child]);
      const creditor=await w.supplier(erp,"HIST-EXT","Historical group creditor");
      const childPartner=await w.supplier(child,"PARTNER",w.sourceName);
      const cash=await w.ledger(erp,"HIST-CASH","Cash");
      const rootReceivable=await w.ledger(erp,"HIST-CHILD","Asset");
      const childCredit=await w.ledger(child,"HIST-PARENT","Liability");
      const freight=await w.ledger(erp,"HIST-FREIGHT","Liability");
      const purchases=(companyId:number)=>w.one("INSERT INTO ledger_accounts(company_id,code,name,account_type,opening_balance,active) VALUES($1,'PURCHASES','Purchases','Expense',0,true) RETURNING id",[companyId]);
      const rootPurchases=await purchases(erp),childPurchases=await purchases(child);
      await w.q("UPDATE company_settings SET parent_credit_account_id=$2 WHERE company_id=$1",[child,childCredit]);
      await w.q("INSERT INTO company_settings(company_id,parent_credit_account_id) SELECT $1,$2 WHERE NOT EXISTS(SELECT 1 FROM company_settings WHERE company_id=$1)",[child,childCredit]);
      await w.q("INSERT INTO intercompany_account_links(source_company_id,source_ledger_account_id,dest_company_id,dest_ledger_account_id,label,active) VALUES($1,$2,$3,$4,'Original verified parent and child credit',true)",[erp,rootReceivable,child,childCredit]);
      const childGit=await w.ledger(child,"GIT","Asset");
      const childPayable=await w.ledger(child,"AP","Liability");
      const propertiesChildReceivable=await w.ledger(properties,"CHILD-AR","Asset");
      await w.q(`INSERT INTO intercompany_relationship_policies(source_company_id,destination_company_id,relationship_type,trade_enabled,base_currency,destination_supplier_id,source_receivable_account_id,destination_payable_account_id,source_sales_account_id,source_purchase_account_id,source_cost_account_id,source_charge_accrual_account_id,destination_git_account_id)
        VALUES($1,$2,'container_trade',true,'USD',$3,$4,$5,$6,$7,$8,$9,$10)`,
      [properties,child,childPartner,propertiesChildReceivable,childPayable,w.accounts.sourceSalesAccountId,w.accounts.sourcePurchaseAccountId,w.accounts.sourceCostAccountId,w.accounts.sourceChargeAccrualAccountId,childGit]);
      const childStock=await w.one("INSERT INTO stock_items(company_id,code,name,uom) SELECT $1,code,name,uom FROM stock_items WHERE id=$2 RETURNING id",[child,w.stockItemId]);
      const voucher=(companyId:number,number:string,type:string,total:number)=>w.one(
        "INSERT INTO vouchers(company_id,voucher_number,voucher_type,voucher_date,total_amount) VALUES($1,$2,$3,'2026-06-01',$4) RETURNING id",[companyId,number,type,total]);
      const leg=(v:number,account:number|null,supplier:number|null,dr:number,cr:number)=>w.q(
        "INSERT INTO voucher_entries(voucher_id,ledger_account_id,supplier_id,debit_amount,credit_amount) VALUES($1,$2,$3,$4,$5)",[v,account,supplier,dr,cr]);
      const makePo=async(companyId:number,suffix:string,stockId:number,goods:number,charge:number,account:number,creditLedger:number|null)=>{
        const gross=goods+charge,number=w.tag+suffix;
        const containerId=await w.one("INSERT INTO containers(company_id,container_number,supplier_id,import_date,status,items_total,charges_total,grand_total) VALUES($1,$2,$3,'2026-06-01','OTW',$4,$5,$6) RETURNING id",[companyId,number,creditor,goods,charge,gross]);
        const local=await voucher(companyId,number+"-PV","Purchase",gross);
        await leg(local,account,null,gross,0);
        await leg(local,creditLedger,creditLedger===null?creditor:null,0,gross);
        const poId=await w.one("INSERT INTO purchase_orders(company_id,container_id,supplier_id,voucher_id,po_number,items_total,status,freight,freight_paid_by,freight_parent_account_id) VALUES($1,$2,$3,$4,$5,$6,'Open',$7,$8,$9) RETURNING id",
          [companyId,containerId,creditor,local,number,goods,charge,charge?"parent":"supplier",charge?freight:null]);
        const lineId=await w.one("INSERT INTO po_line_items(po_id,stock_item_id,item_name,quantity,rate,line_total) VALUES($1,$2,$3,1,$4,$4) RETURNING id",[poId,stockId,"Original "+suffix+" description",goods]);
        if(charge)await w.q("INSERT INTO container_charges(container_id,charge_type,amount) VALUES($1,'Freight',$2)",[containerId,charge]);
        return {containerId,poId,lineId,number,local};
      };
      const rootPo=await makePo(erp,"ROOT",w.stockItemId,100,0,rootPurchases,null);
      const childPo=await makePo(child,"CHILD",childStock,130,20,childPurchases,childCredit);
      const parentJournal=await voucher(erp,"IC-"+child+"-"+childPo.number+"-123","Journal",150);
      await leg(parentJournal,rootReceivable,null,150,0);
      await leg(parentJournal,null,creditor,0,130);
      await leg(parentJournal,freight,null,0,20);
      const payment=await voucher(erp,w.tag+"PAY","Payment",70);
      await leg(payment,null,creditor,70,0);
      await leg(payment,cash,null,0,70);
      const ids=[properties,erp,child].sort((a,b)=>a-b);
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
          parentChangeProposal:{oldGlobalParentValue:documents.globalParentValue,newGlobalParentId:properties,propertiesCurrentParentId:null,erpCurrentParentId:null,formerChildren:[{id:child,type:"erp",active:true}],manualApprovalRequired:true},postingAuthorized:false};
        const baseline:CutoverBaseline={digest:auditDigest(data),data};
        const request:HistoricalOtwRequest={baselineDigest:baseline.digest,postingDate:asOf,reason:"Verified historical group rehearsal",
          mappings:[{sourceSupplierId:creditor,action:"create",targetSupplierId:null,evidence:"Verified original group creditor"}],
          containerIds:[rootPo.containerId,childPo.containerId],confirmations:[
            {containerId:rootPo.containerId,cost:"100.00",evidence:"Original invoice confirmed"},
            {containerId:childPo.containerId,cost:"150.00",evidence:"Original invoice and freight confirmed",
             parentProof:{voucherId:parentJournal,receivableAccountId:rootReceivable,evidence:"Reviewed original parent journal and matching credit ledger"}}]};
        const unapproved=prepareHistoricalOtwPlan(baseline,{...request,confirmations:request.confirmations.map(({parentProof:_proof,...c})=>c)});
        expect(unapproved.data.rows.find(r=>r.containerId===childPo.containerId)?.heldReasons).toContain("original-parent-journal-and-account-confirmation-required");
        const plan=prepareHistoricalOtwPlan(baseline,request);
        expect(plan.data.rows.map(r=>r.heldReasons)).toEqual([[],[]]);
        expect(plan.data.landedTotal).toBe("250.00");
        const result=await applyHistoricalOtwRehearsalTx(tx,baseline,request,plan.digest,{userId:w.userId,username:"group-rehearsal",role:"Developer"});
        expect(result.results.map(r=>r.destinationPoId)).toEqual([rootPo.poId,childPo.poId]);
        expect(result.supplierResults.results).toHaveLength(1);
        expect(result.supplierResults.signedTransferTotal).toBe("-160.00");
        await assertOriginalVoucherEvidence(tx,baseline,ids);
        const after=[];
        for(const companyId of ids)after.push(await collectCutoverCompanyControls(tx,companyId,asOf));
        const get=(companyId:number,kind:string,id:number)=>after.find(c=>c.companyId===companyId)?.ledger.find(r=>r.kind===kind&&r.id===id)?.historicalBaseClosing;
        expect(get(erp,"supplier",creditor)).toBe("0.00");
        expect(get(properties,"supplier",result.supplierResults.results[0].targetSupplierId)).toBe("-160.00");
        expect(get(erp,"ledger",cash)).toBe("-70.00");
        expect(get(erp,"ledger",rootReceivable)).toBe("150.00");
        expect(get(child,"ledger",childCredit)).toBe("-150.00");
        expect(get(erp,"ledger",freight)).toBe("-20.00");
        expect(get(erp,"ledger",rootPurchases)).toBe("100.00");
        expect(get(child,"ledger",childPurchases)).toBe("150.00");
        expect(get(child,"ledger",childGit)??"0.00").toBe("0.00");
        expect(get(child,"supplier",childPartner)).toBe("-150.00");
        await assertTransactionCompanyScope(tx,properties);
        const linkedLines=await tx.select().from(poLineItems).where(inArray(poLineItems.poId,result.results.map(r=>r.sourcePoId))).orderBy(poLineItems.id);
        expect(linkedLines).toHaveLength(2);
        expect(new Set(linkedLines.map(l=>l.stockItemId)).size).toBe(1);
        expect(linkedLines.map(l=>l.itemName)).toEqual(["Original ROOT description","Original CHILD description"]);
        for(const [companyId,po] of [[erp,rootPo],[child,childPo]] as const){
          await assertTransactionCompanyScope(tx,companyId);
          const [dest]=await tx.select().from(purchaseOrders).where(eq(purchaseOrders.id,po.poId));
          const [line]=await tx.select().from(poLineItems).where(eq(poLineItems.id,po.lineId));
          expect(dest.id).toBe(po.poId);
          expect(line.poId).toBe(po.poId);
        }
      });
    });
  },120000);
});
