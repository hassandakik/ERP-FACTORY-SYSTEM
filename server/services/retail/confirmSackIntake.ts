/**
 * Phase 2: promote a durable intake to financially confirmed Pending.
 * All source checks, supplier posting and status update share one transaction.
 * The HTTP activation switch remains off until database regression approval.
 */
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { companies, locations, retailStockOperations } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../db";
import { MoneyDecimal } from "../../lib/money";
import { resultRows } from "../../lib/queryResult";
import { assertTransactionCompanyScope } from "../security/transactionCompanyScope";
import { companyBusinessDate } from "../accounting/companyBusinessDate";
import { companyClosedThroughTx } from "../accounting/voucherCorrectionHelpers";
import { postBalancedVoucherTx } from "../accounting/centralPostingEngine";
import { createDatabasePostingDependencies } from "../accounting/databasePostingDependencies";
import { normalizeCurrencyCode, normalizeVoucherEntryAmounts, validateHistoricalRate } from "../accounting/currencyAmounts";
import { ensureFirstRetailSupplierOpeningTx } from "./ensureFirstRetailSupplierOpeningTx";
import { RETAIL_PENDING_SACK_ACCOUNT, pendingSackLineSchema } from "./retailPendingSackService";
import { validateSackCatalogTx, validateSackContentMediaTx } from "./validateSackContentsTx";
import { retailSystemAccountIdTx, type RetailJournalActor } from "./retailLedgerPosting";
import { assertSackReferenceUnclaimedTx, lockSackReceiptNamespaceTx } from "./retailSackReceiptReferenceGuard";
import { reserveFactorySackSourceTx } from "./reserveFactorySackSourceTx";
import { readFactorySackSourceTx } from "./readFactorySackSourceTx";

const deps=createDatabasePostingDependencies();
const id=z.number().int().positive().max(Number.MAX_SAFE_INTEGER);
export const confirmSackIntakeSchema=z.strictObject({
  expectedVersion:z.number().int().nonnegative(),
  confirmNewPayable:z.literal(true),
});
export const sackConfirmationEnabled=()=>process.env.RETAIL_SACK_CONFIRMATION_ENABLED==="true";
const metaSchema=z.object({
  status:z.literal("draft"),accountingStatus:z.literal("not_posted"),voucherId:z.null(),
  version:z.number().int().nonnegative(),sourceType:z.enum(["external","factory"]),
  supplierId:id,locationId:id,sackReference:z.string().trim().min(1).max(191),
  invoiceReference:z.string().max(100),invoiceDate:z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency:z.string().length(3),exchangeRate:z.string(),
  totalCost:z.string().regex(/^\d{1,14}(?:\.\d{1,6})?$/),
  reservationId:id.optional(),factoryCompanyId:id.optional(),
}).passthrough();
const reservationSchema=z.object({
  factoryCompanyId:id,retailCompanyId:id,customerId:id,supplierId:id,receivingLocationId:id,
  orderId:id,dispatchId:id,baleId:id,revision:id,financialId:id,sourceClaimId:id,
  sourceFingerprint:z.string().regex(/^[a-f0-9]{64}$/),goodsCost:z.string(),
  baleReference:z.string().min(1),
  allocationVersion:z.literal(1).optional(),
  billableChargeCost:z.string().regex(/^\d{1,14}\.\d{2}$/).optional(),
  discountCost:z.string().regex(/^\d{1,14}\.\d{2}$/).optional(),
  payableCost:z.string().regex(/^\d{1,14}\.\d{2}$/).optional(),
});

export async function confirmSackIntake(companyId:number,operationId:number,actor:RetailJournalActor,raw:unknown){
  const input=confirmSackIntakeSchema.parse(raw);
  return db.transaction(async tx=>{
    await assertTransactionCompanyScope(tx,companyId);
    await lockSackReceiptNamespaceTx(tx,companyId);
    const [row]=await tx.select().from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.id,operationId),
      inArray(retailStockOperations.operationType,["sack_intake_draft","pending_sack"])
    )).limit(1).for("update");
    if(!row)throw new Error("Sack intake not found");
    if(row.operationType==="pending_sack"&&row.metadata.confirmedVersion===input.expectedVersion){
      return {...row.metadata,operationId,replayed:true};
    }
    if(row.operationType!=="sack_intake_draft")throw new Error("Sack already confirmed");
    const meta=metaSchema.parse(row.metadata);
    if(meta.version!==input.expectedVersion)throw new Error("Sack intake changed; reload before confirming");
    const [company]=await tx.select().from(companies).where(and(eq(companies.id,companyId),eq(companies.active,true))).limit(1);
    if(!company||company.companyType!=="retail"||company.baseCurrency!=="USD")throw new Error("Active USD Retail company required");
    const [supplier]=await tx.select({id:companyScopedSuppliers.id,openingBalance:companyScopedSuppliers.openingBalance}).from(companyScopedSuppliers).where(and(
      eq(companyScopedSuppliers.companyId,companyId),eq(companyScopedSuppliers.id,meta.supplierId),
      eq(companyScopedSuppliers.active,true),isNull(companyScopedSuppliers.deletedAt)
    )).limit(1).for("update");
    const [location]=await tx.select({id:locations.id}).from(locations).where(and(
      eq(locations.companyId,companyId),eq(locations.id,meta.locationId),eq(locations.active,true),isNull(locations.deletedAt)
    )).limit(1);
    if(!supplier||!location)throw new Error("Supplier and receiving location must be active");
    let invoiceReference=meta.invoiceReference;
    if(meta.sourceType==="factory"){
      if(!meta.reservationId||!meta.factoryCompanyId)throw new Error("Missing Factory reservation");
      // The frozen dispatch is USD. A changed draft must never convert its
      // goods price as though it were a foreign-currency supplier invoice.
      if(meta.currency!=="USD"||!new MoneyDecimal(meta.exchangeRate).eq(1))throw new Error("Factory sack currency and rate must match the posted USD source");
      // Opening balances have no physical receipt allocation. Even a credit
      // with no current vouchers can already contain the dispatched goods.
      if(!new MoneyDecimal(supplier.openingBalance??"0").isZero())throw new Error("Supplier opening balance requires source reconciliation before Factory sack confirmation");
      const [reservation]=await tx.select().from(retailStockOperations).where(and(
        eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.id,meta.reservationId),
        eq(retailStockOperations.operationType,"sack_source_reservation")
      )).limit(1);
      if(!reservation)throw new Error("Factory reservation not found");
      const source=reservationSchema.parse(reservation.metadata);
      if(source.retailCompanyId!==companyId||source.factoryCompanyId!==meta.factoryCompanyId||
          source.supplierId!==meta.supplierId||source.receivingLocationId!==meta.locationId||
          source.baleReference!==meta.sackReference||!new MoneyDecimal(source.payableCost??source.goodsCost).eq(meta.totalCost)){
        throw new Error("Factory reservation and intake do not reconcile");
      }
      const proof=await reserveFactorySackSourceTx(tx,{
        factoryCompanyId:source.factoryCompanyId,retailCompanyId:companyId,customerId:source.customerId,
        supplierId:source.supplierId,receivingLocationId:source.receivingLocationId,
        orderId:source.orderId,dispatchId:source.dispatchId,baleId:source.baleId,
        expectedRevision:source.revision,expectedSourceFingerprint:source.sourceFingerprint,
        expectedPayableCost:source.payableCost??source.goodsCost,
      });
      if(!proof.replayed||proof.destinationReservationId!==reservation.id||proof.sourceClaimId!==source.sourceClaimId){
        throw new Error("Factory source claim changed");
      }
      await assertTransactionCompanyScope(tx,source.factoryCompanyId);
      const dispatch=await readFactorySackSourceTx(tx,{
        companyId:source.factoryCompanyId,orderId:source.orderId,dispatchId:source.dispatchId,
        userId:actor.userId,username:actor.username??actor.userId,
      },source.baleId);
      if(dispatch.payableCost!==(source.payableCost??source.goodsCost)||
          dispatch.billableChargeCost!==(source.billableChargeCost??"0.00")||
          dispatch.discountCost!==(source.discountCost??"0.00")||
          !new MoneyDecimal(dispatch.payableCost).eq(meta.totalCost)){
        throw new Error("Factory charge allocation differs from the reviewed reservation; reconcile before confirmation");
      }
      await assertTransactionCompanyScope(tx,companyId);
      invoiceReference=`FACTORY-SACK-${source.factoryCompanyId}-${source.baleId}`;
      // Historical supplier credits without durable source evidence might already
      // include this bale. Do not guess from amounts or names. Only existing
      // source-bound Factory sack credits are distinguishable automatically.
      const [unlinked]=resultRows(await tx.execute(sql`
        SELECT v.id FROM vouchers v JOIN voucher_entries ve ON ve.voucher_id=v.id
        WHERE v.company_id=${companyId} AND ve.company_id=${companyId}
          AND ve.supplier_id=${meta.supplierId}
          AND v.deleted_at IS NULL AND COALESCE(v.optional,FALSE)=FALSE
          AND COALESCE(ve.credit_amount,0)>0
          AND NOT EXISTS (
            SELECT 1 FROM retail_stock_operations r
            JOIN retail_stock_operations reservation ON reservation.company_id=r.company_id
              AND reservation.operation_type='sack_source_reservation'
              AND reservation.id::text=r.metadata->>'reservationId'
            JOIN accounting_posting_requests p ON p.company_id=r.company_id
              AND p.voucher_id=v.id
              AND p.source_type='retail-pending-sack'
              AND p.source_id=r.id::text
              AND p.idempotency_key='retail-pending-sack:'||r.company_id::text||':'||r.id::text
            WHERE r.company_id=${companyId}
              AND r.operation_type='pending_sack' AND r.metadata->>'receiptKind'='factory'
              AND r.metadata->>'status' IN ('pending','submitted')
              AND r.metadata->>'accountingStatus'='posted'
              AND r.metadata->>'voucherId'=v.id::text
              AND r.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'supplierId'=ve.supplier_id::text
              AND reservation.metadata->>'retailCompanyId'=r.company_id::text
              AND reservation.metadata->>'factoryCompanyId'=r.metadata->>'factoryCompanyId'
              AND reservation.metadata->>'baleReference'=r.metadata->>'sackReference'
              AND reservation.metadata->>'sourceClaimId' IS NOT NULL
              AND reservation.metadata->>'sourceFingerprint' ~ '^[a-f0-9]{64}
          ) LIMIT 1
              AND v.voucher_number='RETAIL-SACK-'||r.id::text
              AND v.source_module='Retail' AND v.voucher_type='Journal'
              AND v.posted_by_engine=TRUE AND v.reversal_of_voucher_id IS NULL
          ) LIMIT 1
      `));
      if(unlinked)throw new Error("Existing supplier credit requires source reconciliation before a new Factory payable can be posted");
    }else{
      await assertSackReferenceUnclaimedTx(tx,companyId,meta.sackReference,"ordinary-receipt");
      const [linked]=await tx.select({id:retailStockOperations.id}).from(retailStockOperations).where(and(
        eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.operationType,"sack_source_reservation"),
        sql`${retailStockOperations.metadata}->>'supplierId'=${String(meta.supplierId)}`
      )).limit(1);
      if(linked)throw new Error("Use the verified Factory reservation for this linked supplier");
    }
    const [duplicate]=await tx.select({id:retailStockOperations.id}).from(retailStockOperations).where(and(
      eq(retailStockOperations.companyId,companyId),inArray(retailStockOperations.operationType,["pending_sack","supplier_purchase"]),
      sql`(lower(trim(${retailStockOperations.metadata}->>'sackReference'))=lower(${meta.sackReference})
        OR (${retailStockOperations.metadata}->>'supplierId'=${String(meta.supplierId)}
        AND lower(trim(${retailStockOperations.referenceId}))=lower(${invoiceReference})))`
    )).limit(1);
    if(duplicate)throw new Error("Sack or invoice already received; reconcile the existing payable");
    const today=await companyBusinessDate(companyId,tx);
    const date=meta.invoiceDate;
    if(date>today)throw new Error("Receipt date cannot be in the future");
    const closedThrough=await companyClosedThroughTx(tx,companyId);
    if(closedThrough&&date<=closedThrough)throw new Error("Receipt date is in a closed accounting period");
    const opening=await ensureFirstRetailSupplierOpeningTx(tx,companyId,date,today,actor);
    if(date<opening)throw new Error("Receipt date precedes Retail inventory opening");
    const currency=normalizeCurrencyCode(meta.currency);
    const rate=currency==="USD"?new MoneyDecimal(1):validateHistoricalRate(meta.exchangeRate,"Sack receipt exchange rate");
    const total=new MoneyDecimal(meta.totalCost);
    const rateString=rate.toFixed(6);
    let voucherId:number|null=null;
    let pendingAccountId:number|null=null;
    let baseTotal="0.000000";
    if(total.gt(0)){
      const amount=total.toFixed(6);
      const debit=normalizeVoucherEntryAmounts({transactionCurrency:currency,baseCurrency:"USD",
        transactionDebitAmount:amount,transactionCreditAmount:"0",historicalRate:rateString});
      const credit=normalizeVoucherEntryAmounts({transactionCurrency:currency,baseCurrency:"USD",
        transactionDebitAmount:"0",transactionCreditAmount:amount,historicalRate:rateString});
      baseTotal=debit.baseDebitAmount;
      if(!/^\d{1,14}\.\d{6}$/.test(baseTotal)||new MoneyDecimal(baseTotal).toDecimalPlaces(2).isZero()){
        throw new Error("Sack cost is outside supported accounting precision");
      }
      pendingAccountId=await retailSystemAccountIdTx(tx,companyId,RETAIL_PENDING_SACK_ACCOUNT);
      const posting=await postBalancedVoucherTx(tx,{
        voucher:{companyId,locationId:meta.locationId,voucherNumber:`RETAIL-SACK-${operationId}`,
          voucherType:"Journal",voucherDate:date,totalAmount:debit.debitAmount,optional:false,
          currency,exchangeRate:rateString,sourceModule:"Retail",description:`Pending sack ${meta.sackReference}`},
        entries:[{ledgerAccountId:pendingAccountId,...debit,narration:"Unopened sack inventory"},
          {supplierId:meta.supplierId,...credit,narration:"Supplier credit for unopened sack"}],
        source:{sourceType:"retail-pending-sack",sourceId:String(operationId),
          idempotencyKey:`retail-pending-sack:${companyId}:${operationId}`},
        actor:{userId:actor.userId,username:actor.username??null,reason:"Confirm pending sack intake"},
      },deps);
      if(posting.replayed)throw new Error("Unexpected accounting replay; reconcile sack");
      voucherId=posting.voucher.id;
    }
    const contents=z.array(pendingSackLineSchema).max(50000).parse(row.metadata.contents??[]);
    await validateSackContentMediaTx(tx,companyId,contents);
    await validateSackCatalogTx(tx,companyId,contents);
    const metadata={...row.metadata,receiptKind:meta.sourceType,status:"pending",
      accountingStatus:"posted",confirmedVersion:meta.version,version:meta.version+1,
      confirmedBy:actor.userId,confirmedAt:new Date().toISOString(),sackCode:`SACK-ID-${operationId}`,
      invoiceReference,totalCost:total.toFixed(6),currency,exchangeRate:rateString,baseTotal,
      voucherId,pendingAccountId,contents,contentsPreview:undefined};
    await tx.update(retailStockOperations).set({operationType:"pending_sack",referenceId:invoiceReference,metadata})
      .where(and(eq(retailStockOperations.companyId,companyId),eq(retailStockOperations.id,operationId)));
    return {...metadata,operationId,replayed:false};
  });
}
