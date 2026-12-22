import { hasRolePermission } from "@shared/accessControlV2RolePermissions";
import { and, eq, isNull, sql } from "drizzle-orm";
import { companies, intercompanyAuditEvents,propertiesSupplierAliases,vouchers,voucherEntries } from "@shared/schema";
import { companyScopedSuppliers } from "@shared/schema/supplierCompanyScope";
import { db } from "../../../db";
import { getAccessibleCompanyIds } from "../../../security/companyAccessBoundary";
import { withinTrustedPair } from "../getTradingSetup";
import { TradingImportError } from "../container-trading-workbook/containerTradingWorkbook";
import { SUPPLIER_HISTORY_EVENT, type SupplierHistoryEvidence } from "../payment-core/supplierHistoryEvidence";
import { auditDigest,validCutoverDate } from "../payment-core/cutoverAuditCore";
import { getPartyBalance } from "../../accounting/balances/ledgerBalanceEngine";
import { buildSupplierContinuityStatement } from "./supplierContinuityStatement";

type Payload = { targetSupplierId: number; sourceSupplierId: number; historyDigest: string; history: SupplierHistoryEvidence["history"]; rehearsalOnly?: boolean;targetVoucherId:number|null;sourceVoucherId:number|null };

/** A separate archive, not a replacement for the live ledger. Only explicitly
 * committed, non-rehearsal history may be shown; no duplicate accounting rows.
 */
export async function readCentralizedSupplierHistory(input: { propertiesCompanyId: number; targetSupplierId: number; userId: string; role: string;asOf?:string }) {
  const { propertiesCompanyId, targetSupplierId, userId, role,asOf } = input;
  if(asOf!==undefined&&!validCutoverDate(asOf))throw new TradingImportError(400,"Invalid supplier statement date");
  if (!hasRolePermission(role, "system.developer")) throw new TradingImportError(403, "Historical cross-company archive requires Developer access");
  const allowed = await getAccessibleCompanyIds(userId);
  if (!allowed.has(propertiesCompanyId)) throw new TradingImportError(403, "Properties company is not authorized");
  return withinTrustedPair(propertiesCompanyId, [...allowed].filter((id) => id !== propertiesCompanyId), () => db.transaction(async tx => {
    const [company] = await tx.select({ id: companies.id }).from(companies).where(and(eq(companies.id, propertiesCompanyId), eq(companies.companyType, "properties"), eq(companies.active, true)));
    const [target] = await tx.select({ id: companyScopedSuppliers.id }).from(companyScopedSuppliers).where(and(eq(companyScopedSuppliers.id, targetSupplierId), eq(companyScopedSuppliers.companyId, propertiesCompanyId)));
    requireSupplierMapping(company, target);
    const events = await tx.select({ id:intercompanyAuditEvents.id,eventKey: intercompanyAuditEvents.eventKey, payload: intercompanyAuditEvents.payload }).from(intercompanyAuditEvents)
      .where(and(eq(intercompanyAuditEvents.sourceCompanyId, propertiesCompanyId), eq(intercompanyAuditEvents.eventType, SUPPLIER_HISTORY_EVENT), eq(intercompanyAuditEvents.sourceReference, String(targetSupplierId))))
      .orderBy(intercompanyAuditEvents.id).limit(1001);
    limitHistoryEvents(events);
    const aliases=await tx.select().from(propertiesSupplierAliases).where(and(eq(propertiesSupplierAliases.propertiesCompanyId,propertiesCompanyId),eq(propertiesSupplierAliases.targetSupplierId,targetSupplierId)));
    const histories: Array<{ historyDigest: string; history: SupplierHistoryEvidence["history"];targetVoucherId:number|null }> = [];
    const seen = new Set<number>();
    for (const event of events) {
      const payload = event.payload as Payload;
      if (payload.rehearsalOnly !== false) continue;
      const h = validateHistoryPayload(payload, targetSupplierId, propertiesCompanyId, seen);
      if (!allowed.has(h.sourceCompanyId) || h.rows.some((row) => !allowed.has(row.companyId)) ||
        h.purchaseOrders.some((po) => !allowed.has(po.companyId)) ||
        h.originalBalanceByCompany.some((row) => !allowed.has(row.companyId))) throw new TradingImportError(403, "Historical posting company is not authorized");
      const alias=aliases.find(a=>a.historyEventId===event.id);
      if(!alias||alias.sourceSupplierId!==h.sourceSupplierId||alias.sourceCompanyId!==h.sourceCompanyId||alias.historyDigest!==payload.historyDigest||alias.effectiveDate!==h.cutoverDate||alias.targetVoucherId!==payload.targetVoucherId||alias.sourceVoucherId!==payload.sourceVoucherId)throw new TradingImportError(409,"Original supplier alias does not match committed history");
      seen.add(h.sourceSupplierId);
      histories.push({ historyDigest: payload.historyDigest, history: h,targetVoucherId:alias.targetVoucherId });
    }
    let continuity:ReturnType<typeof buildSupplierContinuityStatement>|null=null,continuityHold:string|null=null;
    if(asOf&&histories.length){
      const ledger=await getPartyBalance(tx,{companyId:propertiesCompanyId,kind:"supplier",id:targetSupplierId,asOf});
      const live=await tx.select({entryId:voucherEntries.id,voucherId:vouchers.id,companyId:vouchers.companyId,bookedDate:sql<string>`COALESCE(${vouchers.effectiveDate},${vouchers.voucherDate})::text`,voucherNumber:vouchers.voucherNumber,voucherType:vouchers.voucherType,description:vouchers.description,narration:voucherEntries.narration,debit:voucherEntries.debitAmount,credit:voucherEntries.creditAmount,baseDebit:voucherEntries.baseDebitAmount,baseCredit:voucherEntries.baseCreditAmount})
        .from(voucherEntries).innerJoin(vouchers,and(eq(vouchers.id,voucherEntries.voucherId),eq(vouchers.companyId,voucherEntries.companyId)))
        .where(and(eq(vouchers.companyId,propertiesCompanyId),eq(voucherEntries.supplierId,targetSupplierId),eq(vouchers.optional,false),isNull(vouchers.deletedAt),isNull(voucherEntries.ledgerAccountId),isNull(voucherEntries.bankAccountId),isNull(voucherEntries.fixedAssetId),sql`COALESCE(${vouchers.effectiveDate},${vouchers.voucherDate}) <= ${asOf}::date`)).orderBy(voucherEntries.id).limit(50001);
      if(!ledger||live.length>50000)continuityHold="Complete current supplier statement is unavailable";
      else try{continuity=buildSupplierContinuityStatement({asOf,propertiesCompanyId,targetSupplierId,targetOpening:ledger.masterOpening,targetClosing:ledger.historicalBaseClosing,archives:histories.map(h=>({...h.history,targetVoucherId:h.targetVoucherId})),targetRows:live});}
      catch(error){continuityHold=error instanceof Error?error.message:"Statement reconciliation required";}
    }
    return { targetSupplierId, propertiesCompanyId, histories,continuity,continuityHold,displayOnly: true, countsInCurrentLedger: false };
  },{isolationLevel:"repeatable read",accessMode:"read only"}));
}

function validateHistoryPayload(
  payload: Payload,
  targetSupplierId: number,
  propertiesCompanyId: number,
  seen: Set<number>
) {
  const h = payload.history;
  if (
    !h ||
    h.targetSupplierId !== targetSupplierId ||
    h.propertiesCompanyId !== propertiesCompanyId ||
    payload.sourceSupplierId !== h.sourceSupplierId ||
    payload.targetSupplierId !== targetSupplierId ||
    h.displayOnly !== true ||
    h.countsInCurrentLedger !== false ||
    auditDigest(h) !== payload.historyDigest ||
    seen.has(h.sourceSupplierId)
  )
    throw new TradingImportError(409, "Historical archive failed integrity verification");
  return h;
}

function limitHistoryEvents(events: { id: number; eventKey: string; payload: unknown }[]) {
  if (events.length > 1000) throw new TradingImportError(409, "Historical archive requires partitioned retrieval");
}

function requireSupplierMapping(company: { id: number }, target: { id: number }) {
  if (!company || !target) throw new TradingImportError(404, "Properties supplier not found");
}
