/**
 * Phase 1 integration: real posted dispatch, reciprocal source reservation,
 * both-company membership and rollback-only accounting neutrality.
 */
import { describe, expect, it } from "vitest";
import { db, type DbTransaction } from "../server/db";
import { loadingWithBales, postedTrip, dispatchBase, closedTrip, addCharge, ledger, financialPreview, finalizeTrip } from "./helpers/dispatchFlowFixture";
import { withFactoryWorld, type FactoryWorld } from "./helpers/rolledBackFactoryApp";
import { createTenantDatabaseScope, runWithDatabaseScopeRuntimeContext } from "../server/services/security/databaseScopeRuntimeContext";
import { runWithCompanyRequestRuntimeContext } from "../server/services/security/companyRequestRuntimeContext";
import { registerFactoryRetailSackPairTx } from "../server/services/retail/factoryRetailSackPair";
import { reserveFactorySackSourceTx } from "../server/services/retail/reserveFactorySackSourceTx";
import { hasRetailSackClaimTx } from "../server/services/factory/hasRetailSackClaimTx";
import { assertSackReferenceUnclaimedTx, lockSackReceiptNamespaceTx } from "../server/services/retail/retailSackReceiptReferenceGuard";
import { beginRetailSupplierPurchaseOperation } from "../server/services/retail/beginRetailSupplierPurchaseOperation";
import { parseRetailSupplierPurchase } from "../server/services/retail/parseRetailSupplierPurchase";
import { saveSackIntakeDraft } from "../server/services/retail/retailSackIntakeDraft";
import { confirmSackIntake } from "../server/services/retail/confirmSackIntake";
import {readFactorySackTripReconciliation} from "../server/services/retail/readFactorySackTripReconciliation";

async function inPair<T>(w: FactoryWorld, retailCompanyId: number, work: (tx: DbTransaction) => Promise<T>, authorized = true) {
  const secondary = authorized ? [retailCompanyId] : [];
  return runWithCompanyRequestRuntimeContext({
    userId: w.userId, companyId: w.companyId, authorizedCompanyIds: secondary,
    role: "Admin", method: "POST", path: "/test/retail-sack-source", developerBypass: false,
  }, () => runWithDatabaseScopeRuntimeContext(
    createTenantDatabaseScope(w.companyId, secondary, "authorized-companies"),
    () => db.transaction(work)
  ));
}

describe("Factory to Retail sack source persistence", () => {
  it.each([false,true])("binds physical bale once and confirms exact payable (charges: %s)", (charged) =>
    withFactoryWorld(async w => {
      const { customerId, orderId, bales } = await loadingWithBales(w, ["200.00"]);
      const createPosted=async()=>{
        if(!charged)return postedTrip(w,orderId,[bales[0].reference]);
        const dispatchId=await closedTrip(w,orderId,[bales[0].reference]);
        const chargeAccount=await ledger(w,"CH","Income");
        const discountAccount=await ledger(w,"DISC","Expense");
        const expenseAccount=await ledger(w,"EXP","Expense");
        const offsetAccount=await ledger(w,"PAY","Liability");
        for(const charge of [
          {kind:"BILLABLE",name:"Freight",amount:"30.01",ledgerAccountId:chargeAccount,erpChargeType:"freight"},
          {kind:"DISCOUNT",name:"Discount",amount:"10.01",ledgerAccountId:discountAccount},
          {kind:"INTERNAL",name:"Internal handling",amount:"99.00",ledgerAccountId:expenseAccount,offsetLedgerAccountId:offsetAccount},
        ])expect((await addCharge(w,orderId,dispatchId,charge)).status).toBe(201);
        const preview=await financialPreview(w,orderId,dispatchId);
        const res=await finalizeTrip(w,orderId,dispatchId,{confirm:true,sourceFingerprint:preview.source!.sourceFingerprint,chargeFingerprint:preview.chargeFingerprint});
        expect(res.status).toBe(200);
        return {dispatchId,posting:res.body,preview};
      };
      const { dispatchId, posting, preview }=await createPosted();
      const payableCost=charged?"220.00":"200.00";
      const retailCompanyId = await w.one(
        "INSERT INTO companies (code,name,company_type,base_currency) VALUES ($1::varchar,$1::text,'retail','USD') RETURNING id",
        [w.tag + "RT"]
      );
      const supplierId = await w.one(
        "INSERT INTO suppliers (company_id,code,legal_name,email) VALUES ($1,$2,'Factory supplier','') RETURNING id",
        [retailCompanyId, w.tag + "SUP"]
      );
      const receivingLocationId = await w.one(
        "INSERT INTO locations (company_id,code,name) VALUES ($1,$2,'Retail receiving') RETURNING id",
        [retailCompanyId, w.tag + "REC"]
      );
      await w.q("INSERT INTO user_company_roles (user_id,company_id,role) VALUES ($1,$2,'Admin')",
        [w.userId, retailCompanyId]);
      const pair = { factoryCompanyId: w.companyId, retailCompanyId, customerId, supplierId };
      const input = { ...pair, receivingLocationId, orderId, dispatchId, baleId: bales[0].baleId,
        expectedRevision: Number(posting.revision), expectedSourceFingerprint: preview.source!.sourceFingerprint,expectedPayableCost:payableCost };

      await expect(inPair(w, retailCompanyId, tx => registerFactoryRetailSackPairTx(tx, pair), false))
        .rejects.toThrow(/independently authorized/);
      await expect(inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, input)))
        .rejects.toThrow(/No approved/);
      await w.q("UPDATE user_company_roles SET role='View Only' WHERE user_id=$1 AND company_id=$2", [w.userId, retailCompanyId]);
      await expect(inPair(w, retailCompanyId, tx => registerFactoryRetailSackPairTx(tx, pair)))
        .rejects.toThrow(/Administrative membership/);
      await w.q("UPDATE user_company_roles SET role='Admin' WHERE user_id=$1 AND company_id=$2", [w.userId, retailCompanyId]);
      const mapping = await inPair(w, retailCompanyId, tx => registerFactoryRetailSackPairTx(tx, pair));
      await expect(inPair(w, retailCompanyId, tx => registerFactoryRetailSackPairTx(tx, pair)))
        .resolves.toMatchObject({ mappingId: mapping.mappingId });
      await expect(inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, {
        ...input, expectedSourceFingerprint: "0".repeat(64),
      }))).rejects.toThrow(/source changed/);
      if(charged){
        await expect(inPair(w,retailCompanyId,tx=>reserveFactorySackSourceTx(tx,{...input,expectedPayableCost:undefined}))).rejects.toThrow(/Review the allocated/);
        await expect(inPair(w,retailCompanyId,tx=>reserveFactorySackSourceTx(tx,{...input,expectedPayableCost:"200.00"}))).rejects.toThrow(/payable changed/);
      }
      // An already received external sack cannot also become a source claim.
      const priorReceipt = await w.one(
        "INSERT INTO retail_stock_operations (company_id,operation_type,idempotency_key,created_by,metadata) VALUES ($1,'supplier_purchase',$2,$3,$4::jsonb) RETURNING id",
        [retailCompanyId, w.tag + "-legacy", w.userId, JSON.stringify({ sackReference: bales[0].reference.toLowerCase() })]
      );
      await expect(inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, input)))
        .rejects.toThrow(/already received through ordinary supplier import/);
      await w.q("DELETE FROM retail_stock_operations WHERE id=$1", [priorReceipt]);
      const first = await inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, input));
      expect(first).toMatchObject({ mappingId: mapping.mappingId, goodsCost: "200.00",payableCost,
        baleReference: bales[0].reference, replayed: false });
      const reconcile=()=>inPair(w,retailCompanyId,()=>readFactorySackTripReconciliation({...pair,orderId,dispatchId}));
      await expect(reconcile()).resolves.toMatchObject({expectedFactoryReceivable:payableCost,
        confirmedRetailPayables:"0.00",unreceivedValue:payableCost,reservedCount:1,confirmedCount:0,
        allReceiptsReconciled:false,settlementReconciled:false});
      const replay = await inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, input));
      expect(replay).toMatchObject({ sourceClaimId: first.sourceClaimId,
        destinationReservationId: first.destinationReservationId, replayed: true });
      const otherLocationId = await w.one(
        "INSERT INTO locations (company_id,code,name) VALUES ($1,$2,'Other receiving') RETURNING id",
        [retailCompanyId, w.tag + "ALT"]
      );
      await expect(inPair(w, retailCompanyId, tx => reserveFactorySackSourceTx(tx, {
        ...input, receivingLocationId: otherLocationId,
      }))).rejects.toThrow(/different receipt evidence/);
      const parsed = parseRetailSupplierPurchase({
        idempotencyKey: w.tag + "-ordinary-receipt", supplierId, locationId: receivingLocationId,
        invoiceReference: w.tag + "-invoice", sackReference: bales[0].reference.toLowerCase(),
        invoiceDate: "2026-06-01", lines: [{rowNumber:2,name:"Example",category:"Clothing",quantity:1,costPrice:200,sellingPrice:250}],
      });
      await expect(inPair(w, retailCompanyId, tx => beginRetailSupplierPurchaseOperation(parsed, tx, retailCompanyId, {userId:w.userId})))
        .rejects.toThrow(/already reserved/);
      await expect(inPair(w, retailCompanyId, async tx => {
        await lockSackReceiptNamespaceTx(tx, retailCompanyId);
        await assertSackReferenceUnclaimedTx(tx, retailCompanyId, "Unrelated reference", "ordinary-receipt");
      })).resolves.toBeUndefined();
      const rows = await w.q<{id:number;company_id:number;operation_type:string;metadata:Record<string,unknown>}>(
        "SELECT id,company_id,operation_type,metadata FROM retail_stock_operations WHERE id IN ($1,$2)",
        [first.sourceClaimId, first.destinationReservationId]
      );
      expect(rows).toHaveLength(2);
      expect(rows.find(row => row.id === first.sourceClaimId)?.metadata.destinationReservationId)
        .toBe(first.destinationReservationId);
      expect(rows.find(row => row.id === first.destinationReservationId)?.metadata.sourceClaimId)
        .toBe(first.sourceClaimId);
      expect(await inPair(w, retailCompanyId, tx => hasRetailSackClaimTx(tx, w.companyId, first.financialId))).toBe(true);
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1", [retailCompanyId]))[0].n).toBe(0);
      expect((await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1", [retailCompanyId]))[0].n).toBe(0);
      const intake=await saveSackIntakeDraft(retailCompanyId,w.userId,{
        sourceType:"factory",idempotencyKey:w.tag+"-factory-confirm",reservationId:first.destinationReservationId,
      });
      expect(intake).toMatchObject({totalCost:payableCost});
      // An opening balance can already include this physical bale, even when
      // the supplier has no current vouchers. Never create a second payable.
      const attempt=()=>inPair(w,retailCompanyId,async()=>confirmSackIntake(
        retailCompanyId,intake.operationId,{userId:w.userId},{expectedVersion:0,confirmNewPayable:true}
      ));
      await w.q("UPDATE suppliers SET opening_balance=200 WHERE company_id=$1 AND id=$2",[retailCompanyId,supplierId]);
      await expect(attempt()).rejects.toThrow(/opening balance requires source reconciliation/);
      await w.q("UPDATE suppliers SET opening_balance=0 WHERE company_id=$1 AND id=$2",[retailCompanyId,supplierId]);
      await w.q("UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{currency}',to_jsonb('EUR'::text)) WHERE company_id=$1 AND id=$2",[retailCompanyId,intake.operationId]);
      await expect(attempt()).rejects.toThrow(/currency and rate/);
      await w.q("UPDATE retail_stock_operations SET metadata=jsonb_set(metadata,'{currency}',to_jsonb('USD'::text)) WHERE company_id=$1 AND id=$2",[retailCompanyId,intake.operationId]);
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1",[retailCompanyId]))[0].n).toBe(0);
      expect((await w.q("SELECT metadata->>'status' AS status FROM retail_stock_operations WHERE company_id=$1 AND id=$2",[retailCompanyId,intake.operationId]))[0].status).toBe("draft");
      const confirmed=await inPair(w,retailCompanyId,async tx=>{
        // The public service owns a nested transaction on the rollback fixture.
        // The authorized company context is inherited.
        void tx;
        return confirmSackIntake(retailCompanyId,intake.operationId,{userId:w.userId},{expectedVersion:0,confirmNewPayable:true});
      });
      expect(confirmed).toMatchObject({status:"pending",receiptKind:"factory",baseTotal:payableCost+"0000"});
      const [actual]=await w.q("SELECT SUM(ve.credit_amount-ve.debit_amount)::text AS balance FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id AND ve.company_id=v.company_id WHERE v.company_id=$1 AND ve.supplier_id=$2 AND v.deleted_at IS NULL AND NOT COALESCE(v.optional,FALSE)",[retailCompanyId,supplierId]);
      expect(Number(actual.balance)).toBe(Number(payableCost));
      await expect(reconcile()).resolves.toMatchObject({expectedFactoryReceivable:payableCost,
        confirmedRetailPayables:payableCost,unreceivedValue:"0.00",reservedCount:1,confirmedCount:1,
        allReceiptsReconciled:true,settlementReconciled:false,
        lines:[{baleId:bales[0].baleId,status:"confirmed",receiptId:intake.operationId,voucherId:confirmed.voucherId}]});
      expect((await w.q("SELECT COUNT(*)::int AS n FROM vouchers WHERE company_id=$1 AND voucher_number=$2",[retailCompanyId,`RETAIL-SACK-${intake.operationId}`]))[0].n).toBe(1);
      expect((await w.q("SELECT COUNT(*)::int AS n FROM retail_variant_inventory WHERE company_id=$1",[retailCompanyId]))[0].n).toBe(0);
      const reversed = await w.agent.post(`${dispatchBase(orderId)}/${dispatchId}/financial-reverse`)
        .send({ confirm:true, reason:"Reverse after Retail reservation" });
      expect([reversed.status,reversed.body.code]).toEqual([409,"TRIP_RETAIL_SACK_CLAIMED"]);
    }));
});
