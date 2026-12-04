/**
 * Cancel an external supplier sack using immutable reversals. Submitted
 * sacks may be cancelled only before any offload or sale, with explicit
 * stock-removal confirmation. Factory-linked or settled receipts are refused.
 * Callers must enforce company/location authorization and reversal rights.
 */
import { and, eq, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations, voucherEntries } from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { lockSackReceiptNamespaceTx } from "./retailSackReceiptReferenceGuard";
import { assertSackPendingAssetTx } from "./assertSackPendingAssetTx";
import { assertSubmittedSackAssetTx } from "./assertSubmittedSackAssetTx";
import { assertPriorSackOffloadsTx } from "./assertPriorSackOffloadsTx";
import { readOffloadSource } from "./offloadSubmittedSack";
import { exactSackRangeValue } from "./retailSackBatchModel";
import { projectSackOffload, reconcileSackOffload } from "./retailSackOffloadProjection.mjs";
import { addMovement, lockInventoryRowExact, setSackInventoryQuantity } from "./retailStockLedger";
import { createDatabasePostingDependencies } from "../accounting/databasePostingDependencies";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { buildExactVoucherReversal } from "../accounting/voucherReversal";
import { ledgerExactMirrorLine } from "../accounting/voucherCorrectionLedgerMirror";
import { companyClosedThroughTx, liveReversalOfTx, lockVoucherTx } from "../accounting/voucherCorrectionHelpers";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { pendingSackStoredMetadata } from "./retailPendingSackService";
import type { RetailJournalActor } from "./retailLedgerPosting";

const deps = createDatabasePostingDependencies();
export const reversePendingSackSchema = z.strictObject({
  expectedVersion: z.number().int().nonnegative(),
  reason: z.string().trim().min(10).max(1000),
  confirmSupplierCredit: z.literal(true),
  confirmStockRemoval: z.literal(true).optional(),
});

export const sackReversalEnabled=()=>process.env.RETAIL_SACK_REVERSAL_ENABLED==="true";

/** Remove only untouched, receiving ranges at the original exact allocated
 * value. No other receipt's pieces or catalog records are removed. */
async function removeUnoffloadedSubmissionTx(
 tx:DbTransaction,companyId:number,sackId:number,raw:unknown,today:string,actor:RetailJournalActor,reason:string
){
 const sack=readOffloadSource(sackId,raw);
 if(sack.offloadState||sack.batches.some(r=>r.status!=="receiving"||r.locationId!==sack.locationId))
   throw Error("Offloaded or consumed sack requires coordinated stock reversal");
 await assertPriorSackOffloadsTx(tx,companyId,sackId,sack);
 await assertSubmittedSackAssetTx(tx,companyId,sackId,raw,sack.receivingAccountId);
 if(today<sack.submittedDate)throw Error("Reversal cannot precede original submission");
 const totals=new Map<number,{quantity:number;value:InstanceType<typeof MoneyDecimal>}>();
 for(const r of sack.batches){
   const existing=totals.get(r.variantId)??{quantity:0,value:new MoneyDecimal(0)};
   totals.set(r.variantId,{quantity:existing.quantity+r.quantity,value:existing.value.plus(exactSackRangeValue(sack,r))});
 }
 const projections:ReturnType<typeof projectSackOffload>[]=[];
 for(const [variantId,part] of [...totals].sort((a,b)=>a[0]-b[0])){
   const stock=await lockInventoryRowExact(tx,companyId,variantId,sack.locationId);
   // Use the same exact removal projection as offload, without persisting
   // its synthetic destination. Both sides must reconcile at booked cents.
   const p=projectSackOffload(stock,{quantity:"0",averageCost:"0"},part.quantity,part.value.toFixed(6));
   projections.push(p);
   await setSackInventoryQuantity(tx,companyId,variantId,sack.locationId,p.source.quantity,p.source.averageCost);
   await addMovement(tx,{companyId,variantId,locationId:sack.locationId,movementType:"adjustment",
     before:stock.quantity,after:p.source.quantity,quantityDelta:-part.quantity,
     eventKey:`pending-sack:${sackId}:submission-reversal:${variantId}`,
     referenceType:"pending_sack",referenceId:sackId,createdBy:actor.userId,
     metadata:{sackId,sackReference:sack.sackReference,kind:"submission_reversal",
       baseValue:part.value.toFixed(6),reason}});
 }
 const stockReconciliation=reconcileSackOffload(projections,sack.baseTotal);
 const evidence=z.object({reclassificationVoucherId:z.number().int().positive().nullable()}).parse(raw);
 let submissionReversalVoucherId:number|null=null;
 if(evidence.reclassificationVoucherId!==null){
   const voucher=await lockVoucherTx(tx,evidence.reclassificationVoucherId,companyId);
   const entries=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),
     eq(voucherEntries.voucherId,voucher.id))).for("update");
   const reversed=buildExactVoucherReversal({companyId,originalVoucherId:voucher.id,original:{voucher,entries},
     reversalVoucherNumber:`RETAIL-SACK-SUBREV-${sackId}`,reversalDate:today,
     description:`Reverse submitted sack ${sack.sackReference}: ${reason}`});
   const posted=await postBalancedVoucherTx(tx,{voucher:{...reversed.voucher,reversalOfVoucherId:voucher.id,optional:false},
     entries:reversed.entries.map(ledgerExactMirrorLine),
     source:{sourceType:"retail-sack-submission-reversal",sourceId:String(sackId),
       idempotencyKey:`retail-sack-submission-reversal:${companyId}:${sackId}`},
     actor:{userId:actor.userId,username:actor.username??null,reason}},deps);
   if(posted.replayed)throw Error("Unexpected submission reversal replay");
   submissionReversalVoucherId=posted.voucher.id;
 }
 return {submissionReversalVoucherId,stockReconciliation,reversedStockQuantity:sack.quantity};
}

export async function reverseExternalPendingSack(
  companyId: number, sackId: number, raw: unknown, actor: RetailJournalActor
) {
  const input = reversePendingSackSchema.parse(raw);
  return db.transaction(async tx => {
    await assertTransactionCompanyScope(tx,companyId);
    await lockSackReceiptNamespaceTx(tx,companyId);
    const [company]=await tx.select({id:companies.id}).from(companies).where(and(
      eq(companies.id,companyId),eq(companies.companyType,"retail"),eq(companies.active,true),eq(companies.baseCurrency,"USD")
    )).limit(1);
    if(!company)throw Error("Active USD Retail company required");
    const [operation] = await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId, companyId),
      eq(retailStockOperations.id, sackId),
      eq(retailStockOperations.operationType, "pending_sack")
    )).limit(1).for("update");
    if (!operation || operation.metadata.receiptKind !== "external") throw new Error("External pending sack not found");
    if (operation.metadata.status === "reversed" &&
        operation.metadata.reversedVersion === input.expectedVersion &&
        operation.metadata.reversalReason === input.reason &&
        (operation.metadata.reversedFromStatus !== "submitted" || input.confirmStockRemoval === true)) {
      return { operationId: sackId, replayed: true, ...operation.metadata };
    }
    const submitted=operation.metadata.status==="submitted";
    if(submitted&&input.confirmStockRemoval!==true)throw Error("Confirm removal of all submitted sack stock");
    const meta = pendingSackStoredMetadata.parse(submitted?{...operation.metadata,status:"pending"}:operation.metadata);
    if (meta.version !== input.expectedVersion) throw new Error("Sack changed; reload before reversing");
    if(!submitted)await assertSackPendingAssetTx(tx,companyId,sackId,meta);
    const [supplier]=await tx.select({id:companyScopedSuppliers.id,openingBalance:companyScopedSuppliers.openingBalance}).from(companyScopedSuppliers).where(and(
      eq(companyScopedSuppliers.companyId,companyId),eq(companyScopedSuppliers.id,meta.supplierId),
      eq(companyScopedSuppliers.active,true),isNull(companyScopedSuppliers.deletedAt)
    )).limit(1).for("update");
    const [location]=await tx.select({id:locations.id}).from(locations).where(and(
      eq(locations.companyId,companyId),eq(locations.id,meta.locationId),eq(locations.active,true),isNull(locations.deletedAt)
    )).limit(1);
    if(!supplier||!location)throw Error("Original supplier and location must be active");
    if(meta.voucherId&&!new MoneyDecimal(supplier.openingBalance??"0").isZero())throw Error("Supplier opening balance requires reconciliation before sack reversal");
    if(operation.metadata.reservationId!==undefined&&operation.metadata.reservationId!==null)throw Error("Factory-linked receipts require coordinated reversal");
    const today = await companyBusinessDate(companyId, tx);
    const closedThrough = await companyClosedThroughTx(tx, companyId);
    if (closedThrough && today <= closedThrough) throw new Error("Current accounting period is closed");
    if(today<meta.invoiceDate)throw Error("Reversal cannot precede the original receipt");
    // Refuse ambiguous settlements before touching either stock or journals.
    if(meta.voucherId){
      const [settlement]=resultRows(await tx.execute(sql`
        SELECT 1 AS found FROM voucher_entries ve JOIN vouchers v ON v.id=ve.voucher_id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId} AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE AND COALESCE(ve.debit_amount,0)>0 LIMIT 1
      `));
      if(settlement)throw Error("Supplier settlement requires reconciliation before sack reversal");
    }
    const submissionReversal=submitted
      ?await removeUnoffloadedSubmissionTx(tx,companyId,sackId,operation.metadata,today,actor,input.reason):null;
    let reversalVoucherId: number | null = null;
    if (meta.voucherId) {
      const voucher = await lockVoucherTx(tx, meta.voucherId, companyId);
      if (voucher.deletedAt || voucher.optional || voucher.reversalOfVoucherId ||
          voucher.sourceModule !== "Retail" || voucher.voucherNumber !== `RETAIL-SACK-${sackId}` ||
          await liveReversalOfTx(tx, companyId, voucher.id)) {
        throw new Error("Original supplier sack voucher is missing or already reversed");
      }
      const entriesBefore=await tx.select().from(voucherEntries).where(and(eq(voucherEntries.companyId,companyId),eq(voucherEntries.voucherId,voucher.id))).for("update");
      const state={entries:entriesBefore};
      const base = new MoneyDecimal(meta.baseTotal).toDecimalPlaces(2);
      const debit = state.entries.filter(line => line.ledgerAccountId === meta.pendingAccountId)
        .reduce((sum,line) => sum.plus(line.debitAmount ?? 0).minus(line.creditAmount ?? 0),new MoneyDecimal(0));
      const credit = state.entries.filter(line => line.supplierId === meta.supplierId)
        .reduce((sum,line) => sum.plus(line.creditAmount ?? 0).minus(line.debitAmount ?? 0),new MoneyDecimal(0));
      if (state.entries.length !== 2 || !meta.pendingAccountId || !debit.eq(base) || !credit.eq(base)) {
        throw new Error("Original pending asset and supplier credit no longer reconcile");
      }
      const reversed = buildExactVoucherReversal({
        companyId, originalVoucherId: voucher.id, original: { voucher, entries: state.entries },
        reversalVoucherNumber: `RETAIL-SACK-REV-${sackId}`, reversalDate: today,
        description: `Reverse external sack ${meta.sackReference}: ${input.reason}`,
      });
      const entries = reversed.entries.map(ledgerExactMirrorLine);
      const posted = await postBalancedVoucherTx(tx, {
        voucher: { ...reversed.voucher, reversalOfVoucherId: voucher.id, optional: false,
          totalAmount: base.toFixed(2) },
        entries,
        source: { sourceType: "retail-sack-reversal", sourceId: String(sackId),
          idempotencyKey: `retail-sack-reversal:${companyId}:${sackId}` },
        actor: { userId: actor.userId, username: actor.username ?? null, reason: input.reason },
      }, deps);
      if (posted.replayed) throw new Error("Unexpected sack reversal replay");
      reversalVoucherId = posted.voucher.id;
    } else if (!new MoneyDecimal(meta.baseTotal).isZero()) {
      throw new Error("Pending sack payable evidence is missing");
    }
    const metadata = { ...operation.metadata, ...submissionReversal, status: "reversed",
      reversedFromStatus:submitted?"submitted":"pending",reversedVersion: meta.version,
      version: meta.version + 1, accountingStatus:"reversed", reversalDate:today, reversedAt: new Date().toISOString(), reversedBy: actor.userId,
      reversalReason: input.reason, reversalVoucherId };
    await tx.update(retailStockOperations).set({ metadata }).where(and(
      eq(retailStockOperations.companyId, companyId), eq(retailStockOperations.id, sackId)
    ));
    return { operationId: sackId, replayed: false, ...metadata };
  });
}
