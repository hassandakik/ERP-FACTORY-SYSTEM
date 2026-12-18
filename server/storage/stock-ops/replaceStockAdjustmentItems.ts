// Extracted from ./updateStockAdjustment.ts
import Decimal from "decimal.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { type DbTransaction } from "../../db";
import { postStockMovementTx } from "../../services/inventory/stockMovementIntegrityService";
import { inventoryQuantity, inventoryUnitCost, toInventoryDecimal } from "../../lib/inventoryMath";
import * as schema from "@shared/schema";
import {
  inventoryLedgerNetTx,
  lineValueMoved,
  restoreIssuedValueTx,
  reverseReceivedValueTx,
} from "../../services/inventory/value-exact-reversal/valueExactReversal";
import { canonicalStockMovementAdapter, isProductionAdjustment } from "./updateStockTransfer";
import type { lockStockAdjustmentVoucher } from "./lockStockAdjustmentVoucher";

export async function replaceStockAdjustmentItems(
  { voucher }: Pick<Awaited<ReturnType<typeof lockStockAdjustmentVoucher>>, "voucher">,
  { tx, id, existingAdjustment, locationId, adjustmentType, notes }: ReplacementContext
) {
  const isOptional = voucher.optional;

  const existingItems = await tx
    .select()
    .from(schema.stockAdjustmentItems)
    .where(eq(schema.stockAdjustmentItems.adjustmentId, id));

  const [location] = await tx
    .select()
    .from(schema.locations)
    .where(eq(schema.locations.id, existingAdjustment.locationId));
  if (!location) throw new Error(`Location ${existingAdjustment.locationId} not found`);

  // Keep the old lines available after deletion. Matching them to replacement
  // consumption lines lets an unchanged historical issue retain its exact
  // stored value while any newly-added quantity is costed from the live stock.
  const usedHistoricalItemIds = new Set<number>();
  // Inventory the voucher carried before the edit, and what the reversal of
  // its old lines actually moved in the sub-ledger.
  const ledgerBefore = await inventoryLedgerNetTx(tx, location.companyId, [existingAdjustment.voucherId]);
  const reversalDeltas: Decimal[] = [];

  if (!isOptional) {
    existingItems.sort((a, b) => a.stockItemId - b.stockItemId || a.id - b.id);
    for (const oldItem of existingItems) {
      const quantity = toInventoryDecimal(oldItem.quantity);
      const absoluteQuantity = quantity.abs();
      // Wave 11: the exact value the line moved (legacy lines: their total).
      const storedTotalAmount = lineValueMoved({ valueMoved: oldItem.valueMoved, total: oldItem.totalAmount });
      const resolveStoredRate = () => absoluteQuantity.gt(0)
        ? storedTotalAmount.dividedBy(absoluteQuantity)
        : toInventoryDecimal(oldItem.rate);
      const storedRate = resolveStoredRate();
      const wasProduction = isProductionAdjustment(existingAdjustment.adjustmentType, quantity);
      const reversal = {
        companyId: location.companyId,
        locationId: existingAdjustment.locationId,
        stockItemId: oldItem.stockItemId,
        quantity: absoluteQuantity,
        value: storedTotalAmount,
        sourceVoucherType: "stock_adjustment_edit_reverse",
        sourceVoucherId: existingAdjustment.voucherId,
      };
      reversalDeltas.push(
        wasProduction ? await reverseReceivedValueTx(tx, reversal) : await restoreIssuedValueTx(tx, reversal)
      );
      if (!absoluteQuantity.isZero()) {
        const resolveFromLocationId = () => wasProduction ? existingAdjustment.locationId : undefined;
        const resolveToLocationId = () => wasProduction ? undefined : existingAdjustment.locationId;
        await postStockMovementTx(
          tx,
          {
            companyId: location.companyId,
            stockItemId: oldItem.stockItemId,
            kind: "adjustment",
            quantity: inventoryQuantity(absoluteQuantity),
            unitCost: inventoryUnitCost(storedRate),
            fromLocationId: resolveFromLocationId(),
            toLocationId: resolveToLocationId(),
            occurredAt: new Date().toISOString(),
            source: {
              sourceType: "stock_adjustment_edit_reverse",
              sourceId: String(existingAdjustment.voucherId),
              idempotencyKey: `stock-adjustment-edit:reverse:${location.companyId}:${id}:${oldItem.id}`,
            },
            allowNegativeStock: true,
          },
          canonicalStockMovementAdapter
        );
      }
    }
  }
  await tx.delete(schema.stockAdjustmentItems).where(eq(schema.stockAdjustmentItems.adjustmentId, id));

  if (!isOptional) {
    // Older adjustment edits used separate production/consumption accounts;
    // the current create/update path posts both through STOCK_ADJUSTMENT. Clean
    // all three codes so repeated edits cannot accumulate duplicate entries.
    const generatedAccounts = await tx
      .select({ id: schema.ledgerAccounts.id })
      .from(schema.ledgerAccounts)
      .where(
        and(
          eq(schema.ledgerAccounts.companyId, location.companyId),
          inArray(schema.ledgerAccounts.code, ["STOCK_ADJUSTMENT", "PRODUCTION_ADJUSTMENT", "CONSUMPTION_EXPENSE"]),
          isNull(schema.ledgerAccounts.deletedAt)
        )
      );
    const accountIdsToDelete = generatedAccounts.map((account) => account.id);
    if (accountIdsToDelete.length > 0) {
      await tx
        .delete(schema.voucherEntries)
        .where(
          and(
            eq(schema.voucherEntries.voucherId, existingAdjustment.voucherId),
            inArray(schema.voucherEntries.ledgerAccountId, accountIdsToDelete)
          )
        );
    }
  }

  const [updatedAdjustment] = await tx
    .update(schema.stockAdjustmentVouchers)
    .set({ locationId, adjustmentType, notes })
    .where(eq(schema.stockAdjustmentVouchers.id, id))
    .returning();

  const [newLocation] = await tx.select().from(schema.locations).where(eq(schema.locations.id, locationId));
  if (!newLocation) throw new Error(`Location ${locationId} not found`);

  const findOrCreateAdjustmentAccount = async (
    code: string,
    name: string,
    accountType: string,
    openingBalanceSide: "Dr" | "Cr"
  ): Promise<number> => {
    // A soft-deleted system account still owns the unique (company_id, code)
    // key. Editing an adjustment must therefore restore that row instead of
    // trying to insert a duplicate. The upsert also makes concurrent account
    // creation from different vouchers safe.
    let [account] = await tx
      .select()
      .from(schema.ledgerAccounts)
      .where(and(eq(schema.ledgerAccounts.companyId, newLocation.companyId), eq(schema.ledgerAccounts.code, code)))
      .limit(1);

    if (account?.deletedAt || account?.active === false) {
      [account] = await tx
        .update(schema.ledgerAccounts)
        .set({
          name,
          accountType,
          subType: accountType,
          openingBalanceSide,
          active: true,
          isHidden: false,
          deletedAt: null,
        })
        .where(eq(schema.ledgerAccounts.id, account.id))
        .returning();
    }

    if (!account) {
      [account] = await tx
        .insert(schema.ledgerAccounts)
        .values({
          companyId: newLocation.companyId,
          code,
          name,
          accountType,
          subType: accountType,
          openingBalance: "0",
          openingBalanceSide,
        })
        .onConflictDoUpdate({
          target: [schema.ledgerAccounts.companyId, schema.ledgerAccounts.code],
          set: {
            name,
            accountType,
            subType: accountType,
            openingBalanceSide,
            active: true,
            isHidden: false,
            deletedAt: null,
          },
        })
        .returning();
    }
    return account.id;
  };

  // Production and consumption both post to STOCK_ADJUSTMENT.
  let productionAccountId: number | null = null;
  if (!isOptional) {
    productionAccountId = await findOrCreateAdjustmentAccount(
      "STOCK_ADJUSTMENT",
      "Stock Adjustment (Production/Consumption)",
      "Indirect Expense",
      "Dr"
    );
  }
  return {
    isOptional,
    existingItems,
    location,
    usedHistoricalItemIds,
    ledgerBefore,
    reversalDeltas,
    updatedAdjustment,
    newLocation,
    productionAccountId,
  };
}

type ReplacementContext = {
  tx: DbTransaction;
  id: number;
  existingAdjustment: {
    id: number;
    voucherId: number;
    locationId: number;
    adjustmentType: string;
    notes: string | null;
    createdAt: Date;
  };
  locationId: number;
  adjustmentType: string;
  notes: string;
};
