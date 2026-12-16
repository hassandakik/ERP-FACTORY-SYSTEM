import { and, eq, inArray, sql } from "drizzle-orm";
import {
  containers,
  containerOffloads,
  containerSales,
  containerDocuments,
  intercompanyAuditEvents,
  intercompanyTrades,
  poLineItems,
  purchaseOrders,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { assertTransactionCompanyScope } from "../../security/transactionCompanyScope";

import { HISTORICAL_OTW_EVENT, historicalOtwKey } from "./historicalOtwProvenance";

export async function previouslyConvertedContainerIds(tx: DbTransaction, ids: number[]) {
  if (!ids.length) return [];
  const rows = await tx
    .select({ eventKey: intercompanyAuditEvents.eventKey })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventType, HISTORICAL_OTW_EVENT),
        inArray(intercompanyAuditEvents.eventKey, ids.map(historicalOtwKey))
      )
    );
  return ids.filter((id) => rows.some((row) => row.eventKey === historicalOtwKey(id)));
}

export async function assertStillUnreceived(tx: DbTransaction, containerId: number, erp: number, originalPoId: number) {
  await assertTransactionCompanyScope(tx, erp);
  const [physical] = await tx
    .select()
    .from(containers)
    .where(and(eq(containers.id, containerId), eq(containers.companyId, erp), sql`${containers}."deleted_at" IS NULL`))
    .for("update");
  if (!physical || physical.status !== "OTW" || physical.offloadDate)
    throw new Error("Original physical container changed");
  const allPo = await tx.select().from(purchaseOrders).where(eq(purchaseOrders.containerId, containerId)).for("update");
  if (allPo.length !== 1 || allPo[0].id !== originalPoId || allPo[0].companyId !== erp || allPo[0].status !== "Open")
    throw new Error("Original PO grouping changed");
  const [offload, sale, document, trade] = await Promise.all([
    tx
      .select({ id: containerOffloads.id })
      .from(containerOffloads)
      .where(eq(containerOffloads.containerId, containerId))
      .limit(1),
    tx
      .select({ id: containerSales.id })
      .from(containerSales)
      .where(eq(containerSales.containerId, containerId))
      .limit(1),
    tx
      .select({ id: containerDocuments.id })
      .from(containerDocuments)
      .where(eq(containerDocuments.containerId, containerId))
      .limit(1),
    tx
      .select({ id: intercompanyTrades.id })
      .from(intercompanyTrades)
      .where(eq(intercompanyTrades.physicalContainerId, containerId))
      .limit(1),
  ]);
  if (offload.length || sale.length || document.length || trade.length)
    throw new Error("Container acquired new receipt, sale, attachment or trade evidence");
  const originalLines = await tx
    .select()
    .from(poLineItems)
    .where(eq(poLineItems.poId, originalPoId))
    .orderBy(poLineItems.id)
    .for("update");
  return { physical, po: allPo[0], originalLines };
}
