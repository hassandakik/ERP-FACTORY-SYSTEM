import { and, eq, sql } from "drizzle-orm";
import {
  containers,
  containerOffloads,
  intercompanyTrades,
  intercompanyDestinationReceipts,
  intercompanyImportBatchContainers,
  intercompanyImportBatches,
  intercompanyAuditEvents,
} from "@shared/schema";
import { db } from "../../db";
import { activeLinkedReceipt } from "../intercompany/activeLinkedReceipt";
import {
  linkedReceiptEffectiveDate,
  linkedReceiptEffectiveSuspended,
  linkedReceiptEffectiveVersion,
} from "../intercompany/linkedReceiptEffectiveFields";
import { containerDetailVisibilityCondition } from "../../lib/containerDetailVisibilityCondition";

// Reads behind GET /api/containers/:id: the container, its active linked
// intercompany trade and that trade's destination receipt evidence.

/** The container the company may see; owner-only SQL when the intercompany tables are absent. */
export async function findVisibleContainer(containerId: number, companyId: number, hasTradeTable: boolean) {
  const [container] = await db
    .select()
    .from(containers)
    .where(containerDetailVisibilityCondition(containerId, companyId, hasTradeTable))
    .limit(1);
  return container;
}

/** Active trades of the physical container from its owner, seen by the company on either side (at most 2). */
export async function findActiveLinkedTrades(
  hasTradeTable: boolean,
  containerId: number,
  ownerCompanyId: number,
  companyId: number
) {
  if (!hasTradeTable) return [];
  return db
    .select({
      id: intercompanyTrades.id,
      version: intercompanyTrades.version,
      relationshipId: intercompanyTrades.relationshipId,
      sourceCompanyId: intercompanyTrades.sourceCompanyId,
      destinationCompanyId: intercompanyTrades.destinationCompanyId,
      destinationPoId: intercompanyTrades.destinationPoId,
    })
    .from(intercompanyTrades)
    .where(
      and(
        eq(intercompanyTrades.physicalContainerId, containerId),
        eq(intercompanyTrades.sourceCompanyId, ownerCompanyId),
        eq(intercompanyTrades.state, "active"),
        sql`(${intercompanyTrades.sourceCompanyId}=${companyId} OR ${intercompanyTrades.destinationCompanyId}=${companyId})`
      )
    )
    .limit(2);
}

export type LinkedContainerTrade = Awaited<ReturnType<typeof findActiveLinkedTrades>>[number];

/** The import batch origin kind (e.g. historical-po) of a linked trade. */
export async function linkedTradeOriginKind(tradeId: number) {
  const [row] = await db
    .select({ kind: intercompanyImportBatches.originKind })
    .from(intercompanyImportBatchContainers)
    .innerJoin(intercompanyImportBatches, eq(intercompanyImportBatches.id, intercompanyImportBatchContainers.batchId))
    .where(eq(intercompanyImportBatchContainers.tradeId, tradeId))
    .limit(1);
  return row?.kind;
}

/** The latest active destination receipt of a linked trade, with its effective date, suspension and version. */
export async function activeLinkedReceiptForTrade(trade: LinkedContainerTrade) {
  const [receipt] = await db
    .select({
      id: intercompanyDestinationReceipts.id,
      postingDate: linkedReceiptEffectiveDate,
      suspended: linkedReceiptEffectiveSuspended,
      lifecycleVersion: linkedReceiptEffectiveVersion,
      locationId: intercompanyDestinationReceipts.locationId,
      landedCost: intercompanyDestinationReceipts.landedCost,
      localChargeTotal: intercompanyDestinationReceipts.localChargeTotal,
      localChargeVoucherId: intercompanyDestinationReceipts.localChargeVoucherId,
    })
    .from(intercompanyDestinationReceipts)
    .innerJoin(
      intercompanyTrades,
      and(
        eq(intercompanyTrades.id, intercompanyDestinationReceipts.tradeId),
        eq(intercompanyTrades.destinationCompanyId, intercompanyDestinationReceipts.destinationCompanyId),
        eq(intercompanyTrades.relationshipId, intercompanyDestinationReceipts.relationshipId)
      )
    )
    .where(
      and(
        eq(intercompanyDestinationReceipts.tradeId, trade.id),
        eq(intercompanyDestinationReceipts.destinationCompanyId, trade.destinationCompanyId),
        activeLinkedReceipt()
      )
    )
    .orderBy(sql`${intercompanyDestinationReceipts.id} DESC`)
    .limit(1);
  return receipt;
}

export type LinkedContainerReceipt = NonNullable<Awaited<ReturnType<typeof activeLinkedReceiptForTrade>>>;

/** The local charges recorded for a receipt: the latest transport edit's payload, else the receipt event's. */
export async function linkedReceiptLocalCharges(trade: LinkedContainerTrade, receiptId: number) {
  const [receiptAudit] = await db
    .select({
      payload: sql<unknown>`coalesce((select edit.payload from intercompany_audit_events edit
          where edit.event_type='linked-transport-edit' and edit.source_reference=${String(receiptId)}
            and edit.source_company_id=${trade.sourceCompanyId}
            and edit.relationship_id=${trade.relationshipId}
          order by edit.id desc limit 1),${intercompanyAuditEvents.payload})`,
    })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "ic-destination-stock-received:" + receiptId),
        eq(intercompanyAuditEvents.eventType, "intercompany-destination-stock-received"),
        eq(intercompanyAuditEvents.relationshipId, trade.relationshipId),
        eq(intercompanyAuditEvents.sourceCompanyId, trade.sourceCompanyId)
      )
    )
    .limit(1);
  return (receiptAudit?.payload as { localCharges?: unknown } | undefined)?.localCharges;
}

/** Whether the linked container was sold from this receipt. */
export async function linkedContainerSold(trade: LinkedContainerTrade, receiptId: number): Promise<boolean> {
  const rows = await db
    .select({ id: intercompanyAuditEvents.id })
    .from(intercompanyAuditEvents)
    .where(
      and(
        eq(intercompanyAuditEvents.eventKey, "ic-linked-container-sold:" + trade.id),
        eq(intercompanyAuditEvents.eventType, "intercompany-linked-container-sold"),
        eq(intercompanyAuditEvents.relationshipId, trade.relationshipId),
        eq(intercompanyAuditEvents.sourceCompanyId, trade.sourceCompanyId),
        sql`${intercompanyAuditEvents.payload}->>'receiptId'=${String(receiptId)}`
      )
    )
    .limit(1);
  return rows.length === 1;
}

/** The container's offload record id, if one exists. */
export async function containerOffloadRecordId(containerId: number): Promise<number | undefined> {
  const [offloadRow] = await db
    .select({ id: containerOffloads.id })
    .from(containerOffloads)
    .where(eq(containerOffloads.containerId, containerId))
    .limit(1);
  return offloadRow?.id;
}
