// Extracted from ./linkedTradePhysicalDelete.ts
import { and, eq, inArray, or } from "drizzle-orm";
import { containerCharges, importLogs, intercompanyAuditEvents, intercompanyTrades } from "@shared/schema";
import { db, type DbTransaction } from "../../../db";
import { deleteContainerRowTx } from "../../containers/offload-suspended-sales/deleteContainerRowTx";
import { rejectEdit, type EditIdentity, withTradeScope } from "../tradeSync";

const idsOf = (value: unknown): number[] =>
  Array.isArray(value) && value.every((v) => Number.isSafeInteger(v) && v > 0) ? (value as number[]) : [];

export const CONSOLIDATED_IMPORT_EVENT = "container-import-vouchers-consolidated";

/**
 * The import evidence as it stands today: migration 0052 merged legacy
 * Purchase/Sales/Journal vouchers into one Purchase, recorded in an
 * append-only consolidation event that supersedes the original voucher ids.
 */
export function effectiveImportPayload(importPayload: unknown, consolidatedPayload: unknown): unknown {
  if (!importPayload || typeof importPayload !== "object") return importPayload;
  if (!consolidatedPayload || typeof consolidatedPayload !== "object") return importPayload;
  const merged = { ...(importPayload as Record<string, unknown>) };
  const consolidated = consolidatedPayload as Record<string, unknown>;
  delete merged.sourceSaleVoucherId;
  delete merged.sourceCostVoucherId;
  merged.sourcePurchaseVoucherId = consolidated.sourcePurchaseVoucherId;
  merged.originalSupplierVoucherIds = consolidated.originalSupplierVoucherIds;
  return merged;
}

export function deletionVoucherIds(payload: unknown): number[] {
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  const list = [
    ...idsOf(record.originalSupplierVoucherIds),
    record.sourceSaleVoucherId,
    record.sourceCostVoucherId,
    record.destinationVoucherId,
  ];
  return list.filter((n): n is number => Number.isSafeInteger(n) && Number(n) > 0);
}

// Resolve the original import vouchers only; other voucher families must
// never be treated as permission to delete their linked financial records.
export async function daybookLinkedVoucherTrades(voucherIds: readonly number[], actor: EditIdentity) {
  if (!voucherIds.length || voucherIds.length > 100 || voucherIds.some((id) => !Number.isSafeInteger(id) || id <= 0)) {
    rejectEdit("Invalid Daybook voucher selection", "IC_DELETE_IDS", 422);
  }
  const trades = await withTradeScope(actor, [], () =>
    db
      .select()
      .from(intercompanyTrades)
      .where(
        or(
          eq(intercompanyTrades.sourceCompanyId, actor.initiatingCompanyId),
          eq(intercompanyTrades.destinationCompanyId, actor.initiatingCompanyId)
        )
      )
  );
  if (!trades.length) return {} as Record<number, { tradeId: number; version: number }>;
  return withTradeScope(
    actor,
    trades.flatMap((t) => [t.sourceCompanyId, t.destinationCompanyId]),
    async () => {
      const events = await db
        .select()
        .from(intercompanyAuditEvents)
        .where(
          and(
            inArray(intercompanyAuditEvents.relationshipId, [...new Set(trades.map((t) => t.relationshipId))]),
            inArray(intercompanyAuditEvents.eventType, ["container-import-confirmed", CONSOLIDATED_IMPORT_EVENT])
          )
        );
      const candidates = new Set(voucherIds);
      const output: Record<number, { tradeId: number; version: number }> = {};
      for (const trade of trades) {
        if (trade.state !== "active") continue;
        const event = events.find(
          (row) =>
            row.eventType === "container-import-confirmed" &&
            row.eventKey.startsWith("ic-container-import:") &&
            row.eventKey.endsWith(":" + trade.id) &&
            (row.payload as Record<string, unknown> | null)?.physicalContainerId === trade.physicalContainerId
        );
        if (!event) continue;
        const consolidated = events.find(
          (row) =>
            row.eventType === CONSOLIDATED_IMPORT_EVENT &&
            row.eventKey === "ic-container-import-consolidated:" + trade.id
        );
        for (const id of deletionVoucherIds(effectiveImportPayload(event.payload, consolidated?.payload))) {
          if (candidates.has(id)) output[id] = { tradeId: trade.id, version: trade.version };
        }
      }
      return output;
    }
  );
}

/**
 * Removes the physical container and the rows that belong only to it. Existing
 * tracking documents and later references to the container are protected by
 * foreign keys, and POS sales still waiting for its next offload refuse the
 * delete: the transaction aborts rather than forcing a cascade.
 */
export async function removePhysicalContainerTx(tx: DbTransaction, containerId: number): Promise<void> {
  await tx.delete(containerCharges).where(eq(containerCharges.containerId, containerId));
  await tx.delete(importLogs).where(eq(importLogs.containerId, containerId));
  await deleteContainerRowTx(tx, containerId);
}
