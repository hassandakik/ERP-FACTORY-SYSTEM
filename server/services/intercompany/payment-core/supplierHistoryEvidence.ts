import { and, eq, inArray } from "drizzle-orm";
import { intercompanyAuditEvents } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { auditDigest, exactAmount } from "./cutoverAuditCore";
import type { CutoverBaseline } from "./supplierTransferPlan";

export const SUPPLIER_HISTORY_EVENT = "properties-supplier-history-centralized";
export const SUPPLIER_BATCH_EVENT = "properties-supplier-cutover-batch";
export const supplierHistoryKey = (supplierId: number) => `properties-supplier-cutover:v1:${supplierId}`;

export async function previouslyTransferredSupplierIds(tx: DbTransaction, sourceIds: number[]) {
  if (!sourceIds.length) return [];
  const keys = sourceIds.map(supplierHistoryKey);
  const events = await tx.select({ eventKey: intercompanyAuditEvents.eventKey }).from(intercompanyAuditEvents)
    .where(and(eq(intercompanyAuditEvents.eventType, SUPPLIER_HISTORY_EVENT), inArray(intercompanyAuditEvents.eventKey, keys)));
  return sourceIds.filter((id) => events.some((e) => e.eventKey === supplierHistoryKey(id)));
}

/**
 * Display-only archival evidence. Source IDs, dates, native amounts and even
 * excluded/deleted rows are retained; this is never fed into the balance engine.
 */
export function buildSupplierHistoryEvidence(baseline: CutoverBaseline, sourceSupplierId: number, targetSupplierId: number) {
  const { data } = baseline;
  const supplier = data.documents.supplierMasters.find((s) => s.id === sourceSupplierId && s.companyId === data.erpCompanyId);
  const balances = data.analysis.supplierRows.find((s) => s.supplierId === sourceSupplierId);
  if (!supplier || !balances) throw new Error("Original supplier history missing");
  const vouchers = new Map(data.documents.voucherRows.map((v) => [v.id, v]));
  const companies = new Map(data.topology.map((c) => [c.id, c.name]));
  const seen = new Set<number>();
  const rows = data.documents.entries.filter((e) => e.supplierId === sourceSupplierId).map((entry) => {
    if (seen.has(entry.id)) throw new Error("Repeated original supplier entry");
    seen.add(entry.id);
    const voucher = vouchers.get(entry.voucherId);
    if (!voucher || voucher.companyId !== entry.companyId) throw new Error("Missing original voucher evidence");
    const bookedDate = voucher.effectiveDate ?? voucher.voucherDate;
    const owned = entry.ledgerAccountId === null && entry.bankAccountId === null && entry.fixedAssetId === null;
    const counts = owned && !voucher.optional && !voucher.deletedAt && bookedDate <= data.asOf;
    return {
      entryId: entry.id, voucherId: voucher.id, companyId: voucher.companyId, companyName: companies.get(voucher.companyId) ?? null,
      voucherNumber: voucher.originalVoucherNumber ?? voucher.voucherNumber, voucherType: voucher.voucherType,
      voucherDate: voucher.voucherDate, effectiveDate: voucher.effectiveDate, bookedDate,
      description: voucher.description, narration: entry.narration, reversalOfVoucherId: voucher.reversalOfVoucherId,
      deleted: Boolean(voucher.deletedAt), optional: voucher.optional, supplierOwned: owned, countsInHistoricalBalance: counts,
      debit: entry.debitAmount, credit: entry.creditAmount, baseDebit: entry.baseDebitAmount, baseCredit: entry.baseCreditAmount,
      transactionCurrency: entry.transactionCurrency ?? voucher.currency, transactionDebit: entry.transactionDebitAmount,
      transactionCredit: entry.transactionCreditAmount, historicalRate: entry.historicalExchangeRate, rateConvention: entry.rateConvention,
    };
  }).sort((a, b) => a.bookedDate.localeCompare(b.bookedDate) || a.voucherId - b.voucherId || a.entryId - b.entryId);
  const purchaseOrders = data.documents.pos.filter((p) => p.supplierId === sourceSupplierId).map((p) => ({
    poId: p.id, companyId: p.companyId, poNumber: p.poNumber, containerId: p.containerId, status: p.status, voucherId: p.voucherId,
    containerNumber: data.documents.physical.find((c) => c.id === p.containerId)?.containerNumber ?? null,
    containerStatus: data.documents.physical.find((c) => c.id === p.containerId)?.status ?? null,
    original: p, lines: data.documents.lines.filter((l) => l.line.poId === p.id),
  }));
  const opening = balances.balanceByPostingCompany.reduce((sum, row) => sum.plus(exactAmount(row.opening)), exactAmount("0")).toFixed(2);
  const recomputed = rows.filter((row) => row.countsInHistoricalBalance).reduce((sum, row) =>
    sum.plus(exactAmount(row.baseDebit ?? row.debit ?? "0")).minus(exactAmount(row.baseCredit ?? row.credit ?? "0")), exactAmount(opening)).toFixed(2);
  if (recomputed !== balances.total) throw new Error("Archived supplier history does not reconcile to original balance");
  const history = {
    version: "supplier-history-v1", baselineDigest: baseline.digest, cutoverDate: data.asOf,
    sourceSupplierId, sourceCompanyId: data.erpCompanyId, targetSupplierId, propertiesCompanyId: data.propertiesCompanyId,
    originalSupplier: supplier, opening, originalClosing: balances.total,
    originalBalanceByCompany: balances.balanceByPostingCompany, rows, purchaseOrders,
    displayOnly: true, countsInCurrentLedger: false,
  };
  return { digest: auditDigest(history), history };
}

export type SupplierHistoryEvidence = ReturnType<typeof buildSupplierHistoryEvidence>;
