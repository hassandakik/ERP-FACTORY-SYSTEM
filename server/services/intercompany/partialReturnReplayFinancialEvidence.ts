import { and, asc, eq, inArray, sql } from "drizzle-orm";
import {
  accountingPostingRequests,
  intercompanyAuditEvents,
  intercompanyPaymentAllocations,
  intercompanyTradeRevisions,
  salesItems,
  voucherEntries,
  vouchers,
} from "@shared/schema";
import { defined } from "@shared/defined";
import type { DbTransaction } from "../../db";
import { resultRows } from "../../lib/queryResult";
import type { TradeData } from "./tradeSyncLoadTradeTx";
import type { readPartialReturnStockEvidence } from "./partialReturnReplayStockEvidence";

type StockEvidence = Awaited<ReturnType<typeof readPartialReturnStockEvidence>>;
async function readRevisions(tx: DbTransaction, data: TradeData) {
  const rows = await tx
    .select({
      id: intercompanyTradeRevisions.id,
      revisionNumber: intercompanyTradeRevisions.revisionNumber,
      kind: intercompanyTradeRevisions.kind,
      state: intercompanyTradeRevisions.state,
      amountBefore: intercompanyTradeRevisions.amountBefore,
      amountAfter: intercompanyTradeRevisions.amountAfter,
      postingDate: intercompanyTradeRevisions.postingDate,
      postedVoucherIds: intercompanyTradeRevisions.postedVoucherIds,
    })
    .from(intercompanyTradeRevisions)
    .where(eq(intercompanyTradeRevisions.tradeId, data.trade.id))
    .orderBy(asc(intercompanyTradeRevisions.revisionNumber))
    .limit(101);
  if (rows.length > 100) throw new Error("REPLAY_REVISION_LIMIT_EXCEEDED");
  const audits = await tx
    .select({
      eventKey: intercompanyAuditEvents.eventKey,
      releasedCredit: sql<unknown>`${intercompanyAuditEvents.payload}->'releasedCredit'`,
    })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.relationshipId, data.trade.relationshipId),
        eq(intercompanyAuditEvents.sourceCompanyId, data.trade.sourceCompanyId),
        inArray(
          intercompanyAuditEvents.eventKey,
          rows.map((row) => "ic-trade-revision:" + row.id)
        )
      )
    );
  return { rows, audits };
}
function saleIds(stock: StockEvidence) {
  const movements = stock.flatMap((row) => row.movements).filter((row) => row.sourceType === "pos-sale");
  const ids = [...new Set(movements.map((row) => Number(row.sourceId)))];
  if (ids.some((id) => !Number.isSafeInteger(id) || id < 1)) throw new Error("AMBIGUOUS_SALE_SOURCE");
  return ids;
}
async function readSales(tx: DbTransaction, companyId: number, ids: number[]) {
  if (!ids.length) return [];
  const rows = await tx
    .select({
      id: salesItems.id,
      voucherId: salesItems.voucherId,
      stockItemId: salesItems.stockItemId,
      quantity: salesItems.quantity,
      totalSales: salesItems.totalSales,
      costPrice: salesItems.costPrice,
      totalCost: salesItems.totalCost,
      valueMoved: salesItems.valueMoved,
      profit: salesItems.profit,
    })
    .from(salesItems)
    .innerJoin(vouchers, eq(vouchers.id, salesItems.voucherId))
    .where(and(eq(vouchers.companyId, companyId), inArray(salesItems.voucherId, ids)))
    .limit(1001);
  if (rows.length > 1000) throw new Error("REPLAY_SALES_LINE_LIMIT_EXCEEDED");
  return rows;
}
async function readCogsPostingIds(tx: DbTransaction, companyId: number, ids: number[]) {
  if (!ids.length) return [];
  return tx
    .select({ voucherId: accountingPostingRequests.voucherId, saleId: accountingPostingRequests.sourceId })
    .from(accountingPostingRequests)
    .where(
      and(
        eq(accountingPostingRequests.companyId, companyId),
        eq(accountingPostingRequests.sourceType, "perpetual-sale-cogs"),
        inArray(accountingPostingRequests.sourceId, ids.map(String))
      )
    )
    .limit(1001);
}
async function readVoucherEvidence(tx: DbTransaction, companies: number[], ids: number[]) {
  const legs = await tx
    .select({
      id: voucherEntries.id,
      voucherId: vouchers.id,
      companyId: vouchers.companyId,
      voucherNumber: vouchers.voucherNumber,
      voucherDate: vouchers.voucherDate,
      type: vouchers.voucherType,
      total: vouchers.totalAmount,
      optional: vouchers.optional,
      deletedAt: vouchers.deletedAt,
      reversalOf: vouchers.reversalOfVoucherId,
      postedByEngine: vouchers.postedByEngine,
      ledgerAccountId: voucherEntries.ledgerAccountId,
      supplierId: voucherEntries.supplierId,
      debit: voucherEntries.debitAmount,
      credit: voucherEntries.creditAmount,
    })
    .from(voucherEntries)
    .innerJoin(vouchers, eq(voucherEntries.voucherId, vouchers.id))
    .where(
      and(
        inArray(vouchers.id, ids),
        inArray(vouchers.companyId, companies),
        eq(voucherEntries.companyId, vouchers.companyId)
      )
    )
    .limit(3001);
  if (legs.length > 3000) throw new Error("REPLAY_LEDGER_LEG_LIMIT_EXCEEDED");
  return legs;
}
async function readClosedPeriods(tx: DbTransaction, companies: number[], day: string) {
  return resultRows<{ companyId: number; lockedThrough: string }>(
    await tx.execute(sql`
    SELECT company_id AS "companyId", GREATEST(
      (SELECT max(period_end_date) FROM fiscal_period_closures f WHERE f.company_id=c.company_id AND f.status='CLOSED'),
      public.erp_management_locked_through(c.company_id)
    )::text AS "lockedThrough"
    FROM (VALUES ${sql.join(
      companies.map((id) => sql`(${id}::int)`),
      sql`,`
    )}) AS c(company_id)
    WHERE GREATEST(
      (SELECT max(period_end_date) FROM fiscal_period_closures f WHERE f.company_id=c.company_id AND f.status='CLOSED'),
      public.erp_management_locked_through(c.company_id)
    ) >= ${day}::date
  `)
  );
}
export async function readPartialReturnFinancialEvidence(tx: DbTransaction, data: TradeData, stock: StockEvidence) {
  const receipt = defined(data.received, "active receipt");
  const companies = [data.trade.sourceCompanyId, data.trade.destinationCompanyId];
  const ids = saleIds(stock);
  const [revision, sales, cogs, closedPeriods, payments] = await Promise.all([
    readRevisions(tx, data),
    readSales(tx, receipt.destinationCompanyId, ids),
    readCogsPostingIds(tx, receipt.destinationCompanyId, ids),
    readClosedPeriods(tx, companies, receipt.postingDate),
    tx
      .select({
        id: intercompanyPaymentAllocations.id,
        paymentId: intercompanyPaymentAllocations.paymentId,
        amount: intercompanyPaymentAllocations.amount,
        kind: intercompanyPaymentAllocations.allocationKind,
      })
      .from(intercompanyPaymentAllocations)
      .where(eq(intercompanyPaymentAllocations.tradeId, data.trade.id))
      .limit(1001),
  ]);
  if (payments.length > 1000 || cogs.length > 1000) throw new Error("REPLAY_FINANCIAL_EVIDENCE_LIMIT_EXCEEDED");
  const originalIds = [
    receipt.receiptVoucherId,
    data.destination.po.voucherId,
    ...data.source.map((row) => row.po.voucherId),
  ].map((id) => defined(id, "original voucher"));
  const voucherIds = [
    ...new Set([
      ...originalIds,
      ...ids,
      ...cogs.map((row) => row.voucherId),
      ...revision.rows.flatMap((row) => row.postedVoucherIds),
    ]),
  ];
  return {
    revision,
    sales,
    cogs,
    closedPeriods,
    payments,
    originalIds,
    ledger: await readVoucherEvidence(tx, companies, voucherIds),
  };
}
