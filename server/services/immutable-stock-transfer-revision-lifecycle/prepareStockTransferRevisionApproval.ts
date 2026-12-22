// Extracted from ./approveImmutableStockTransferRevision.ts
import { type AuditTxHook, finishWithAudit } from "../../lib/auditTxHook";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { inventory, stockTransferItems, stockTransferRevisionItems } from "@shared/schema";
import type { LifecycleError } from "../immutableStockTransferRevisionInput";
import { lifecycleError, positiveInteger } from "./immutableStockTransferRevisionQueries";
import { lineAmount, MoneyDecimal } from "../../lib/money";
import {
  assertCompanyScope,
  toRevisionAuditItems,
  type ReviewImmutableRevisionResult,
} from "./immutableStockTransferRevisionLifecycleAssertCompanyScope";
import { lockedPendingRevisions, lockedRevision } from "./createImmutableStockTransferRevision";

export async function prepareStockTransferRevisionApproval(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  auditTx: AuditTxHook<ReviewImmutableRevisionResult> | undefined,
  revisionId: number,
  companyId: number
) {
  const finish = finishWithAudit(tx, auditTx);
  const requested = await lockedRevision(tx, revisionId);
  if (!requested) throw new Error("Revision not found");
  if (Number(requested.company_id) !== companyId) {
    throw lifecycleError("Revision belongs to a different company", "STOCK_TRANSFER_REVISION_SCOPE");
  }
  if (requested.deleted_at) throw new Error("Deleted stock transfers cannot be revised");

  const transferId = Number(requested.transfer_id);
  const voucherId = Number(requested.voucher_id);
  const revisionNumber = Number(requested.revision_number);
  const inventoryApplied = Boolean(requested.inventory_applied);
  const destinationLocationId = positiveInteger(requested.destination_location_id, "Destination location ID");

  if (requested.status === "approved") {
    const currentItems = await tx
      .select({ quantity: stockTransferItems.quantity, rate: stockTransferItems.rate })
      .from(stockTransferItems)
      .where(eq(stockTransferItems.transferId, transferId));
    const currentRevisionItems = await tx
      .select()
      .from(stockTransferRevisionItems)
      .where(eq(stockTransferRevisionItems.revisionId, revisionId));
    return {
      done: true as const,
      value: Promise.resolve<ReviewImmutableRevisionResult>({
        revisionId,
        transferId,
        voucherId,
        revisionNumber,
        transition: "no-op",
        changedItemCount: 0,
        appliedRevisionCount: 0,
        inventoryApplied,
        totalAmount: currentItems
          .reduce((sum, item) => sum.plus(lineAmount(item.quantity, item.rate)), new MoneyDecimal(0))
          .toFixed(2),
        items: toRevisionAuditItems(currentRevisionItems),
      }),
    };
  }
  if (requested.status !== "pending") {
    throw lifecycleError(
      `Revision #${revisionNumber} is ${requested.status} and cannot be approved`,
      "STOCK_TRANSFER_REVISION_STATUS"
    );
  }

  // Approving one pending revision approves every pending revision on the
  // transfer. Each POS location submits its own, and they are merged per
  // (stockItemId, sourceLocationId) with the newest revision winning the key.
  const pendingRevisions = await lockedPendingRevisions(tx, transferId);
  const pendingIds = pendingRevisions.map((revision) => revision.id);
  if (!pendingIds.includes(revisionId)) pendingIds.push(revisionId);
  const revisionOrder = new Map(pendingRevisions.map((revision, index) => [revision.id, index]));

  const pendingItems = await tx
    .select()
    .from(stockTransferRevisionItems)
    .where(inArray(stockTransferRevisionItems.revisionId, pendingIds));
  if (pendingItems.length === 0) throw new Error("Pending revision has no items");

  const revisionItems = latestRevisionItems(pendingItems, revisionOrder);

  // A pending revision every one of whose items lost its key contributed
  // nothing and is recorded as superseded rather than approved.
  const contributingRevisionIds = new Set(revisionItems.map((item) => item.revisionId));
  contributingRevisionIds.add(revisionId);
  const overriddenRevisionIds = pendingIds.filter((id) => !contributingRevisionIds.has(id));

  const scopedItems = pendingItems.map((item) => ({
    sourceLocationId: positiveInteger(item.sourceLocationId, "Source location ID"),
    stockItemId: item.stockItemId,
  }));
  await assertCompanyScope(tx, companyId, destinationLocationId, scopedItems);

  const existingItems = await tx.select().from(stockTransferItems).where(eq(stockTransferItems.transferId, transferId));
  const changes: Array<{
    existing: (typeof existingItems)[number] | null;
    stockItemId: number;
    sourceLocationId: number;
    oldQuantity: number;
    newQuantity: number;
    delta: number;
    rate: number;
  }> = [];
  // Every pending item — winners and overridden alike — was authored against
  // the transfer's current quantities, so all of them must still agree with
  // them before any of the merged changes are applied.
  const revisionNumbersById = new Map(pendingRevisions.map((revision) => [revision.id, revision.revisionNumber]));
  for (const item of pendingItems) {
    const sourceLocationId = positiveInteger(item.sourceLocationId, "Source location ID");
    const existing = existingItems.find(
      (candidate: (typeof existingItems)[number]) =>
        candidate.stockItemId === item.stockItemId && candidate.sourceLocationId === sourceLocationId
    );
    const resolveExistingQuantity = () => existing?.quantity ?? 0;
    const oldQuantity = Number(resolveExistingQuantity());
    const expectedQuantity = Number(item.originalQuantity);
    if (Math.abs(oldQuantity - expectedQuantity) > 0.001) {
      const resolveRevisionRevisionNumbersId = () => `Revision #${revisionNumbersById.get(item.revisionId) ?? revisionNumber} is stale for ${item.stockItemName}. Expected ${expectedQuantity}, current transfer quantity is ${oldQuantity}.`;
      const error: LifecycleError = lifecycleError(
        resolveRevisionRevisionNumbersId(),
        "STOCK_TRANSFER_REVISION_STALE"
      );
      error.stockItemId = item.stockItemId;
      error.sourceLocationId = sourceLocationId;
      throw error;
    }
  }
  for (const item of revisionItems) {
    const sourceLocationId = positiveInteger(item.sourceLocationId, "Source location ID");
    const existing =
      existingItems.find(
        (candidate) => candidate.stockItemId === item.stockItemId && candidate.sourceLocationId === sourceLocationId
      ) || null;
    const oldQuantity = Number(existing?.quantity ?? 0);
    const newQuantity = Number(item.newQuantity);
    const resolveExistingRate = () => existing?.rate ?? 0;
    let rate = Number(resolveExistingRate());
    if (!existing) {
      const [sourceInventory] = await tx
        .select({ averageRate: inventory.averageRate })
        .from(inventory)
        .where(
          and(
            eq(inventory.companyId, companyId),
            eq(inventory.locationId, sourceLocationId),
            eq(inventory.stockItemId, item.stockItemId)
          )
        )
        .limit(1);
      const resolveSourceInventoryAverageRate = () => Number(sourceInventory?.averageRate ?? 0);
      rate = resolveSourceInventoryAverageRate();
    }
    const resolveRate = () => Number.isFinite(rate) ? rate : 0;
    changes.push({
      existing,
      stockItemId: item.stockItemId,
      sourceLocationId,
      oldQuantity,
      newQuantity,
      delta: newQuantity - oldQuantity,
      rate: resolveRate(),
    });
  }
  return {
    done: false as const,
    finish,
    transferId,
    voucherId,
    revisionNumber,
    inventoryApplied,
    destinationLocationId,
    pendingIds,
    revisionItems,
    overriddenRevisionIds,
    changes,
  };
}
function latestRevisionItems(
  pendingItems: (typeof stockTransferRevisionItems.$inferSelect)[],
  revisionOrder: ReadonlyMap<number, number>
) {
  // Last writer wins per key; every contributing revision is still validated
  // against the transfer's current quantities below.
  const winningItems = new Map<string, (typeof pendingItems)[number]>();
  for (const item of pendingItems) {
    const key = `${item.stockItemId}:${item.sourceLocationId ?? ""}`;
    const current = winningItems.get(key);
    const nextRank = revisionOrder.get(item.revisionId) ?? -1;
    const currentRank = current ? revisionOrder.get(current.revisionId) ?? -1 : -1;
    if (!current || nextRank > currentRank || (nextRank === currentRank && item.id > current.id)) {
      winningItems.set(key, item);
    }
  }
  return Array.from(winningItems.values());
}
