import { companyBusinessDayOf } from "../../services/accounting/companyBusinessDate";
import { eq, and, sql, inArray } from "drizzle-orm";
import { db } from "../../db";
import { adjustInventory, receiveInventoryAtValue } from "../../inventoryHelper";
import * as schema from "@shared/schema";
import { createDatabaseStockMovementAdapter } from "../../services/inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import { MoneyDecimal, toMoney } from "../../lib/money";
import {
  postInventoryMovementJournalTx,
  type InventoryMovementLine,
} from "../../services/accounting/perpetualInventory/inventoryMovementJournal";
import { getStockGroupLocationArchiveById } from "./stockMovementStorageHelpers";
import { loadStockGroupArchiveTarget } from "./loadStockGroupArchiveTarget";
export {
  getStockGroupLocationArchives,
  getStockGroupLocationArchiveById,
  getStockGroupLocationArchiveItems,
  deleteStockGroupLocationArchive,
  permanentlyDeleteStockGroupLocationArchive,
} from "./stockMovementStorageHelpers";

const canonicalStockMovementAdapter = createDatabaseStockMovementAdapter();

// ---------------------------------------------------------------------------
// Stock Group Location Archives
// ---------------------------------------------------------------------------

export async function archiveStockGroupAtLocation(
  companyId: number,
  locationId: number,
  stockGroupId: number | null,
  archivedBy: string,
  notes?: string
): Promise<schema.StockGroupLocationArchive> {
  const { location, stockGroupName, stockItems, stockItemIds, occurredAt } = await loadStockGroupArchiveTarget(
    companyId,
    locationId,
    stockGroupId
  );
  // Wave 11: header, items, the stock change and its journal are one
  // transaction, so an archive can never exist without its stock having moved
  // (or the other way round).
  return db.transaction(async (tx) => {
    const inventoryRecords = await tx
      .select({
        stockItemId: schema.inventory.stockItemId,
        quantity: schema.inventory.quantity,
        averageRate: schema.inventory.averageRate,
        totalValue: schema.inventory.totalValue,
      })
      .from(schema.inventory)
      .where(
        and(
          eq(schema.inventory.locationId, locationId),
          eq(schema.inventory.companyId, companyId),
          inArray(schema.inventory.stockItemId, stockItemIds),
          sql`${schema.inventory.quantity}::numeric > 0`
        )
      )
      .orderBy(schema.inventory.stockItemId)
      .for("update");

    if (inventoryRecords.length === 0) throw new Error("No inventory found for this stock group at this location");

    let totalQuantity = new MoneyDecimal(0);
    let totalValue = new MoneyDecimal(0);
    for (const inv of inventoryRecords) {
      totalQuantity = totalQuantity.plus(toMoney(inv.quantity));
      totalValue = totalValue.plus(toMoney(inv.totalValue));
    }

    const [archive] = await tx
      .insert(schema.stockGroupLocationArchives)
      .values({
        companyId,
        locationId,
        stockGroupId,
        locationName: location.name,
        stockGroupName,
        totalQuantity: totalQuantity.toString(),
        totalValue: totalValue.toFixed(2),
        itemCount: inventoryRecords.length,
        archivedBy,
        notes,
      })
      .returning();

    const archiveItems = inventoryRecords.map((inv) => {
      const item = stockItems.find((s) => s.id === inv.stockItemId);
      return {
        archiveId: archive.id,
        stockItemId: inv.stockItemId,
        stockItemCode: item?.code || "",
        stockItemName: item?.name || "",
        quantity: inv.quantity,
        averageRate: inv.averageRate,
        totalValue: inv.totalValue,
      };
    });
    await tx.insert(schema.stockGroupLocationArchiveItems).values(archiveItems);

    const lines: InventoryMovementLine[] = [];
    for (const inv of inventoryRecords) {
      // The whole quantity is issued: the row is emptied and its value relieved.
      const issued = await adjustInventory(
        tx,
        locationId,
        inv.stockItemId,
        toMoney(inv.quantity).negated().toNumber(),
        companyId,
        undefined,
        "stock_group_location_archive",
        archive.id
      );
      lines.push({
        stockItemId: inv.stockItemId,
        locationId,
        valueDelta: issued.valueDelta,
        quantityDelta: toMoney(inv.quantity).negated().toFixed(3),
      });

      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId: inv.stockItemId,
          kind: "adjustment",
          quantity: inv.quantity,
          unitCost: inv.averageRate,
          fromLocationId: locationId,
          occurredAt,
          source: {
            sourceType: "stock_group_location_archive",
            sourceId: String(archive.id),
            idempotencyKey: `stock-group-archive:${companyId}:${archive.id}:${inv.stockItemId}`,
          },
          actor: { username: archivedBy, reason: notes || "Stock group location archive" },
          allowNegativeStock: true,
        },
        canonicalStockMovementAdapter
      );
    }

    // Wave 11: under perpetual inventory the archived value leaves the ledger too.
    await postInventoryMovementJournalTx(tx, {
      companyId,
      sourceType: "stock-archive",
      sourceId: archive.id,
      date: await companyBusinessDayOf(companyId, occurredAt, tx),
      reference: `${stockGroupName} @ ${location.name}`,
      lines,
      offsetAccountCode: "INVENTORY_ADJUSTMENT",
      narration: "Stock group archived",
      actor: { userId: archivedBy, username: archivedBy },
      locationId,
    });

    return archive;
  });
}

export async function restoreStockGroupLocationArchive(
  archiveId: number,
  companyId: number
): Promise<schema.StockGroupLocationArchive> {
  const archive = await getStockGroupLocationArchiveById(archiveId, companyId);
  if (!archive) throw new Error("Archive not found");
  if (archive.restoredAt) throw new Error("Archive has already been restored");
  if (archive.deletedAt) throw new Error("Archive has been deleted");

  const occurredAt = new Date().toISOString();

  return db.transaction(async (tx) => {
    // The archive row is locked, so two restores cannot both add the stock back.
    const [locked] = await tx
      .select()
      .from(schema.stockGroupLocationArchives)
      .where(
        and(
          eq(schema.stockGroupLocationArchives.id, archiveId),
          eq(schema.stockGroupLocationArchives.companyId, companyId)
        )
      )
      .for("update");
    if (!locked || locked.restoredAt) throw new Error("Archive has already been restored");
    const archiveItems = await tx
      .select()
      .from(schema.stockGroupLocationArchiveItems)
      .where(eq(schema.stockGroupLocationArchiveItems.archiveId, archiveId));
    const lines: InventoryMovementLine[] = [];
    // Items in id order, so the row locks are taken in a fixed order.
    for (const item of [...archiveItems].sort((a, b) => a.stockItemId - b.stockItemId)) {
      // The archived quantity is received back at exactly its archived value.
      const received = await receiveInventoryAtValue(tx, {
        locationId: archive.locationId,
        stockItemId: item.stockItemId,
        quantity: item.quantity,
        value: item.totalValue,
        companyId,
        sourceVoucherType: "stock_group_location_archive_restore",
        sourceVoucherId: archiveId,
      });
      lines.push({
        stockItemId: item.stockItemId,
        locationId: archive.locationId,
        valueDelta: received.valueDelta,
        quantityDelta: toMoney(item.quantity).toFixed(3),
      });

      await postStockMovementTx(
        tx,
        {
          companyId,
          stockItemId: item.stockItemId,
          kind: "adjustment",
          quantity: item.quantity,
          unitCost: item.averageRate,
          toLocationId: archive.locationId,
          occurredAt,
          source: {
            sourceType: "stock_group_location_archive_restore",
            sourceId: String(archiveId),
            idempotencyKey: `stock-group-archive-restore:${companyId}:${archiveId}:${item.stockItemId}`,
          },
        },
        canonicalStockMovementAdapter
      );
    }

    // Wave 11: under perpetual inventory the restored value comes back into the ledger.
    await postInventoryMovementJournalTx(tx, {
      companyId,
      sourceType: "stock-archive-restore",
      sourceId: archiveId,
      date: await companyBusinessDayOf(companyId, occurredAt, tx),
      reference: `${archive.stockGroupName} @ ${archive.locationName}`,
      lines,
      offsetAccountCode: "INVENTORY_ADJUSTMENT",
      narration: "Stock group archive restored",
      locationId: archive.locationId,
    });

    const [updated] = await tx
      .update(schema.stockGroupLocationArchives)
      .set({ restoredAt: sql`now()` })
      .where(eq(schema.stockGroupLocationArchives.id, archiveId))
      .returning();
    return updated;
  });
}
