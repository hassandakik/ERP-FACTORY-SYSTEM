import { hasActiveBaleOrder } from "../../../services/factory/bales/hasActiveBaleOrder";
import { baleRemovalKey, inspectBaleRemovalCyclesTx } from "../stock/baleRemovalCycles";
import { BaleStatusChangeRefusal } from "../../../services/factory/baleStatusPolicy";
import { factoryBaleProducts, factoryBales, factoryPhysicalBaleDeletions } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import {
  assertNoLiveLoadingLinkOutsideLoadingStatusTx,
  assertNotOnFinalizedOrderTx,
} from "./baleStatusWriteGuards";

import type { DbTransaction } from "../../../db";
type Bale = typeof factoryBales.$inferSelect;
type Deletion = typeof factoryPhysicalBaleDeletions.$inferSelect;
export async function verifyRestoreLocation(
  tx: DbTransaction,
  companyId: number,
  bale: Bale,
  physicalDeletion: Deletion
) {
  const id = bale.id;
  const locationId = physicalDeletion.originalLocationId;
  if (
    !locationId ||
    bale.erpLocationId !== locationId ||
    !["IN_STOCK", "RESERVED_FOR_ORDER"].includes(physicalDeletion.previousStatus)
  ) {
    throw new BaleStatusChangeRefusal(
      "Original inventory location or stock status cannot be verified. Reconcile this bale before re-entry.",
      [{ id, from: bale.status, to: "IN_STOCK" }]
    );
  }
  await assertNotOnFinalizedOrderTx(tx, companyId, "IN_STOCK", [id]);
  await assertNoLiveLoadingLinkOutsideLoadingStatusTx(tx, companyId, [id], "IN_STOCK");
  if (await hasActiveBaleOrder(tx, id, companyId)) {
    throw new BaleStatusChangeRefusal("Remove the bale from its active customer order before restoring it.", [
      { id, from: bale.status, to: "IN_STOCK" },
    ]);
  }
  return locationId;
}
export async function originalBaleDebit(
  tx: DbTransaction,
  companyId: number,
  bale: Bale,
  physicalDeletions: Deletion[],
  locationId: number
) {
  const id = bale.id,
    physicalDeletion = physicalDeletions[0];
  const cycles = await inspectBaleRemovalCyclesTx(tx, companyId, id);
  const expectedKey = baleRemovalKey(companyId, id, physicalDeletions.length > 1 ? physicalDeletion.id : undefined);
  const original = cycles.open[0];
  if (
    !cycles.valid ||
    cycles.open.length !== 1 ||
    cycles.removals.length !== physicalDeletions.length ||
    !original ||
    original.locationId !== locationId ||
    original.idempotencyKey !== expectedKey
  ) {
    throw new BaleStatusChangeRefusal(
      "The current stock debit is missing, already reversed, or inconsistent. Reconcile inventory before restoring this bale.",
      [{ id, from: bale.status, to: "IN_STOCK" }]
    );
  }
  return original;
}
export async function currentBaleCode(tx: DbTransaction, companyId: number, bale: Bale) {
  const [product] = bale.productId
    ? await tx
        .select({ articleCode: factoryBaleProducts.articleCode, code: factoryBaleProducts.code })
        .from(factoryBaleProducts)
        .where(and(eq(factoryBaleProducts.companyId, companyId), eq(factoryBaleProducts.id, bale.productId)))
        .limit(1)
    : [];
  const currentCode = bale.productId ? product?.articleCode || product?.code : bale.articleCode || bale.baleCode;
  return currentCode;
}
