import { activeLinkedReceipt } from "../intercompany/activeLinkedReceipt";
import {
  linkedReceiptEffectiveDate,
  linkedReceiptEffectiveSuspended,
} from "../intercompany/linkedReceiptEffectiveFields";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  containers,
  intercompanyTrades,
  intercompanyTradeRevisions,
  intercompanyDestinationReceipts,
  purchaseOrders,
  type Container,
} from "@shared/schema";
import { toMoney } from "../../lib/money";
import { db } from "../../db";
import { hasIntercompanyTradesTable } from "../../lib/intercompanyTradeAvailability";
import { runWithLinkedBuyers } from "../security/addedCompanyScope";

/** The active trades of these containers. The seller's list takes the receipt date from a row of the buyer company. */
function readLinkedTrades(companyId: number, containerIds: number[]) {
  return runWithLinkedBuyers(companyId, containerIds, () =>
    db
      .select({
        containerId: intercompanyTrades.physicalContainerId,
        sourceCompanyId: intercompanyTrades.sourceCompanyId,
        destinationCompanyId: intercompanyTrades.destinationCompanyId,
        supplierId: purchaseOrders.supplierId,
        partialNet: intercompanyTradeRevisions.amountAfter,
        partialGoodsCredit: sql<string>`(${intercompanyTradeRevisions.evidence}#>>'{partialReturn,goodsCredit}')`,
        partialDocumentCredit: sql<string>`(${intercompanyTradeRevisions.evidence}#>>'{partialReturn,documentCredit}')`,
        receiptDate: linkedReceiptEffectiveDate,
        receiptSuspended: linkedReceiptEffectiveSuspended,
        localChargeTotal: intercompanyDestinationReceipts.localChargeTotal,
        sold: sql<boolean>`EXISTS(SELECT 1 FROM intercompany_audit_events a WHERE a.event_key='ic-linked-container-sold:'||${intercompanyTrades.id} AND a.event_type='intercompany-linked-container-sold' AND a.source_company_id=${intercompanyTrades.sourceCompanyId} AND a.relationship_id=${intercompanyTrades.relationshipId} AND a.payload->>'receiptId'=${intercompanyDestinationReceipts.id}::text)`,
      })
      .from(intercompanyTrades)
      .innerJoin(
        containers,
        and(
          eq(containers.id, intercompanyTrades.physicalContainerId),
          eq(containers.companyId, intercompanyTrades.sourceCompanyId)
        )
      )
      .innerJoin(
        purchaseOrders,
        and(
          eq(purchaseOrders.id, intercompanyTrades.destinationPoId),
          eq(purchaseOrders.companyId, intercompanyTrades.destinationCompanyId),
          eq(purchaseOrders.containerId, containers.id)
        )
      )
      .leftJoin(
        intercompanyDestinationReceipts,
        and(
          eq(intercompanyDestinationReceipts.tradeId, intercompanyTrades.id),
          eq(intercompanyDestinationReceipts.destinationCompanyId, intercompanyTrades.destinationCompanyId),
          activeLinkedReceipt()
        )
      )
      .leftJoin(
        intercompanyTradeRevisions,
        and(
          eq(intercompanyTradeRevisions.tradeId, intercompanyTrades.id),
          eq(intercompanyTradeRevisions.kind, "partial_return"),
          sql`${intercompanyTradeRevisions.evidence}#>>'{partialReturn,receiptId}'=${intercompanyDestinationReceipts.id}::text`,
          eq(intercompanyTradeRevisions.state, "completed")
        )
      )
      .where(
        and(
          inArray(intercompanyTrades.physicalContainerId, containerIds),
          eq(intercompanyTrades.state, "active"),
          or(eq(intercompanyTrades.sourceCompanyId, companyId), eq(intercompanyTrades.destinationCompanyId, companyId))
        )
      )
  );
}

/** Read-side projection only. Do not mutate the physical status or invent a
 * legacy container_offloads row. Receipt identity belongs to the linked trade.
 * The destination list shows its own resale supplier, never another tenant's.
 */
export async function projectLinkedContainerList<T extends Container>(
  rows: T[],
  companyId: number
): Promise<Array<T & { linkedLocalChargeTotal?: string }>> {
  if (!rows.length || !(await hasIntercompanyTradesTable())) return rows;
  const exists = await db.execute<{ present: boolean }>(
    sql`SELECT to_regclass('public.intercompany_destination_receipts') IS NOT NULL AS present`
  );
  if (exists.rows[0]?.present !== true) return rows;
  const linked = await readLinkedTrades(
    companyId,
    rows.map((r) => r.id)
  );
  const byId = new Map<number, (typeof linked)[number]>();
  for (const row of linked) {
    if (byId.has(row.containerId)) throw new Error("Ambiguous active container link");
    byId.set(row.containerId, row);
  }
  return rows.map((row) => {
    const link = byId.get(row.id);
    if (!link || link.sourceCompanyId !== row.companyId) return row;
    return {
      ...row,
      ...partialTotals(row, link),
      ...(link.destinationCompanyId === companyId
        ? { supplierId: link.supplierId, linkedLocalChargeTotal: link.localChargeTotal ?? "0.00" }
        : {}),
      ...(link.receiptDate && row.status === "OTW"
        ? { status: link.sold ? "SOLD" : "OFFLOADED", offloadDate: link.receiptDate }
        : {}),
      ...(link.receiptSuspended && row.status === "OTW" ? { linkedReceiptSuspended: true } : {}),
    };
  });
}

function partialTotals(row: Container, link: Awaited<ReturnType<typeof readLinkedTrades>>[number]) {
  if (!link.partialNet) return {};
  return {
    grandTotal: link.partialNet,
    itemsTotal: toMoney(row.itemsTotal).minus(link.partialGoodsCredit).toFixed(2),
    chargesTotal: toMoney(row.chargesTotal).minus(link.partialDocumentCredit).toFixed(2),
  };
}
