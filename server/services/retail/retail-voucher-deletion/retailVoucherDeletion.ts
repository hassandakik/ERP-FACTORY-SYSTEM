import { and, eq, gt } from "drizzle-orm";
import {
  accountingPostingRequests,
  companies,
  retailProductVariants,
  retailVariantInventory,
  retailStockMovements,
  vouchers,
  type Voucher,
  type VoucherEntry,
} from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { MoneyDecimal, toMoney } from "../../../lib/money";
import { assertVoucherEditableTx } from "../../accounting/voucherCorrection";
import { retireVouchersTx, type VoucherRetirementActor } from "../../accounting/voucher-retirement/voucherRetirement";
import { retailStockSourceId, RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT } from "../retailInventoryJournal";
import { cents, retailSystemAccountIdTx } from "../retail-sack-custody/retailLedgerPosting";
import { ensureRetailAccountingSettingsTx } from "../retail-accounting-settings/retailAccountingSettingsService";
import { addMovement } from "../retailStockLedger";
import { assertNoLiveSackStockTx } from "../shared/retailSackStockGuard";
import { reverseRetailSaleForDeletionTx } from "./retailSaleVoucherDeletion";

import { isRetailReversibleVoucher } from "../retailVoucherDeletionPolicy";
import { defined } from "@shared/defined";

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new HttpError(409, message);
}

type StockRow = typeof retailVariantInventory.$inferSelect;
type Movement = typeof retailStockMovements.$inferSelect;
type Posting = typeof accountingPostingRequests.$inferSelect;
type Entry = VoucherEntry;

const net = (entry: Entry) => toMoney(entry.debitAmount).minus(toMoney(entry.creditAmount));
const value = (quantity: string, cost: string) => toMoney(quantity).times(cost);

function sameEvent(movement: Movement, sourceId: string): boolean {
  const suffix = ":" + movement.locationId;
  return (
    movement.eventKey.endsWith(suffix) && retailStockSourceId(movement.eventKey.slice(0, -suffix.length)) === sourceId
  );
}

function previousStock(
  row: StockRow,
  movement: Movement | undefined,
  legacyDelta: ReturnType<typeof toMoney> | undefined
): { quantity: string; cost: string } {
  const quantity = movement?.quantityBefore ?? row.quantity;
  check(toMoney(quantity).gte(0) && toMoney(row.quantity).gte(0), "Negative stock needs a manual correction");
  if (movement) {
    check(
      toMoney(movement.quantityAfter).eq(row.quantity) &&
        toMoney(movement.quantityAfter).minus(movement.quantityBefore).eq(movement.quantityDelta),
      "Stock changed after this voucher; correct the newer transaction first"
    );
  }
  const beforeCost = movement?.metadata.averageCostBefore;
  const afterCost = movement?.metadata.averageCostAfter;
  if (typeof beforeCost === "string" && typeof afterCost === "string") {
    check(toMoney(afterCost).eq(row.averageCost), "Stock cost changed after this voucher");
    return { quantity, cost: beforeCost };
  }
  // Old journals did not snapshot average cost. Only reconstruct a single
  // location with an exactly representable booked value; never apportion a
  // net journal across several locations or guess a fractional-cent history.
  check(
    legacyDelta !== undefined,
    "Historical stock cost is ambiguous across locations; use the product correction workflow"
  );
  const current = value(row.quantity, row.averageCost);
  if (toMoney(quantity).isZero()) {
    check(cents(current).eq(legacyDelta), "Original stock value no longer reconciles to the journal");
    return { quantity, cost: "0" };
  }
  check(current.eq(cents(current)), "Historical fractional-cent stock value requires review");
  const prior = current.minus(legacyDelta);
  const cost = prior.div(quantity).toDecimalPlaces(6);
  check(cost.gte(0) && cost.times(quantity).eq(prior), "Historical average cost cannot be reconstructed exactly");
  return { quantity, cost: cost.toFixed(6) };
}

async function originalProductTx(tx: DbTransaction, voucher: Voucher, marker: Posting) {
  const companyId = voucher.companyId;
  const match = /^Retail product stock · product (\d+) · variant (\d+)$/.exec(voucher.description ?? "");
  check(
    match && voucher.voucherNumber === "RETAIL-STK-PRODUCT-" + marker.sourceId,
    "Original Retail product voucher identity is invalid"
  );
  const productId = Number(match[1]);
  const variantId = Number(match[2]);
  const [variant] = await tx
    .select({ id: retailProductVariants.id })
    .from(retailProductVariants)
    .where(
      and(
        eq(retailProductVariants.companyId, companyId),
        eq(retailProductVariants.id, variantId),
        eq(retailProductVariants.productId, productId)
      )
    )
    .for("update");
  check(variant, "Original Retail product variant is missing");
  return { variantId, productId };
}

async function verifyOriginalStockEventTx(
  tx: DbTransaction,
  voucher: Voucher,
  marker: Posting,
  variantId: number,
  productId: number
) {
  const companyId = voucher.companyId;
  const stocks = await tx
    .select()
    .from(retailVariantInventory)
    .where(and(eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.variantId, variantId)))
    .orderBy(retailVariantInventory.locationId)
    .for("update");
  await assertNoLiveSackStockTx(tx, companyId, variantId);
  const movements = await tx
    .select()
    .from(retailStockMovements)
    .where(and(eq(retailStockMovements.companyId, companyId), eq(retailStockMovements.variantId, variantId)))
    .orderBy(retailStockMovements.id);
  const event = movements.filter((move) => sameEvent(move, marker.sourceId));
  check(
    event.every(
      (move) =>
        move.movementType === "adjustment" &&
        ["retail_product_create", "retail_product_edit"].includes(move.referenceType ?? "") &&
        move.referenceId === String(productId)
    ),
    "Original Retail stock movement does not match this voucher"
  );
  check(
    new Set(event.map((move) => move.locationId)).size === event.length,
    "Original Retail stock movement is ambiguous"
  );
  check(
    event.every((move) => stocks.some((row) => row.locationId === move.locationId)),
    "Original Retail stock location is missing"
  );
  const [newerVoucher] = await tx
    .select({ id: vouchers.id })
    .from(vouchers)
    .where(
      and(
        eq(vouchers.companyId, companyId),
        eq(vouchers.description, defined(voucher.description, "retail voucher description")),
        eq(vouchers.sourceModule, "Retail"),
        gt(vouchers.id, voucher.id)
      )
    )
    .limit(1);
  check(!newerVoucher, "A newer product stock voucher exists; correct it before deleting this one");
  const eventIds = new Set(event.map((move) => move.id));
  const lastEventId = Math.max(0, ...eventIds);
  check(
    !movements.some(
      (move) => !eventIds.has(move.id) && (lastEventId ? move.id > lastEventId : move.createdAt >= marker.createdAt)
    ),
    "This stock has subsequent movements; correct those before deleting this voucher"
  );
  return { stocks, event };
}

async function stockReversalPlanTx(
  tx: DbTransaction,
  companyId: number,
  stocks: StockRow[],
  event: Movement[],
  entries: Entry[]
) {
  // Quantity changes have a movement. Legacy cost-only changes did not.
  const touched = stocks.filter((row) => event.some((move) => move.locationId === row.locationId));
  const snapshotted =
    event.length > 0 &&
    event.every(
      (move) =>
        typeof move.metadata.averageCostBefore === "string" && typeof move.metadata.averageCostAfter === "string"
    );
  const nonzero = stocks.filter((row) => !toMoney(row.quantity).isZero() || touched.includes(row));
  const candidates = snapshotted ? touched : nonzero;
  check(candidates.length > 0, "Original Retail stock rows could not be verified");
  check(snapshotted || candidates.length === 1, "Historical multi-location stock value cannot be reconstructed safely");

  const expected = new Map<number, ReturnType<typeof toMoney>>();
  const add = (id: number, amount: ReturnType<typeof toMoney>) =>
    expected.set(id, (expected.get(id) ?? new MoneyDecimal(0)).plus(amount));
  const plan = [];
  for (const row of candidates) {
    const { inventoryAssetLedgerAccountId } = await ensureRetailAccountingSettingsTx(tx, companyId, row.locationId);
    const adjustmentId = await retailSystemAccountIdTx(tx, companyId, RETAIL_INVENTORY_ADJUSTMENT_ACCOUNT);
    check(inventoryAssetLedgerAccountId !== adjustmentId, "Inventory and adjustment accounts must be different");
    const originalDelta = entries
      .filter((entry) => entry.ledgerAccountId === inventoryAssetLedgerAccountId)
      .reduce((sum, entry) => sum.plus(net(entry)), new MoneyDecimal(0));
    const movement = event.find((move) => move.locationId === row.locationId);
    const prior = previousStock(row, movement, snapshotted ? undefined : originalDelta);
    const delta = cents(value(row.quantity, row.averageCost).minus(value(prior.quantity, prior.cost)));
    add(inventoryAssetLedgerAccountId, delta);
    add(adjustmentId, delta.negated());
    plan.push({ row, prior });
  }
  return { expected, plan };
}

function reconcileReversalEntries(entries: Entry[], expected: Map<number, ReturnType<typeof toMoney>>) {
  const actual = new Map<number, ReturnType<typeof toMoney>>();
  for (const entry of entries) {
    check(
      entry.ledgerAccountId && !entry.customerId && !entry.supplierId && !entry.bankAccountId && !entry.employeeId,
      "Unexpected account on Retail product stock voucher"
    );
    actual.set(entry.ledgerAccountId, (actual.get(entry.ledgerAccountId) ?? new MoneyDecimal(0)).plus(net(entry)));
  }
  check(
    [...new Set([...actual.keys(), ...expected.keys()])].every((id) =>
      (actual.get(id) ?? new MoneyDecimal(0)).eq(expected.get(id) ?? 0)
    ),
    "Retail stock reversal does not reconcile to the original accounting entries"
  );
}

async function reverseProductStockTx(
  tx: DbTransaction,
  voucher: Voucher,
  marker: Posting,
  entries: Entry[],
  actor: VoucherRetirementActor
) {
  const companyId = voucher.companyId;
  const { variantId, productId } = await originalProductTx(tx, voucher, marker);
  const { stocks, event } = await verifyOriginalStockEventTx(tx, voucher, marker, variantId, productId);
  const { expected, plan } = await stockReversalPlanTx(tx, companyId, stocks, event, entries);
  reconcileReversalEntries(entries, expected);
  for (const { row, prior } of plan) {
    await tx
      .update(retailVariantInventory)
      .set({
        quantity: prior.quantity,
        averageCost: prior.cost,
        updatedAt: new Date(),
      })
      .where(and(eq(retailVariantInventory.companyId, companyId), eq(retailVariantInventory.id, row.id)));
    await addMovement(tx, {
      companyId,
      variantId,
      locationId: row.locationId,
      movementType: "reversal",
      quantityDelta: toMoney(prior.quantity).minus(row.quantity).toNumber(),
      before: Number(row.quantity),
      after: Number(prior.quantity),
      eventKey: "retail-voucher-delete:" + voucher.id + ":" + row.locationId,
      referenceType: "retail_voucher_delete",
      referenceId: voucher.id,
      createdBy: String(actor.userId),
      metadata: {
        voucherId: voucher.id,
        originalSourceId: marker.sourceId,
        averageCostBefore: row.averageCost,
        averageCostAfter: prior.cost,
      },
    });
  }
}

/** Source-owned deletion: all stock/payment changes and voucher retirement share
 * one transaction. The original entries and reversal movement remain auditable. */
export async function deleteRetailSystemVoucherTx(
  tx: DbTransaction,
  companyId: number,
  voucherId: number,
  actor: VoucherRetirementActor
): Promise<void> {
  const [company] = await tx
    .select({ companyType: companies.companyType })
    .from(companies)
    .where(eq(companies.id, companyId))
    .limit(1);
  check(company?.companyType === "retail", "Retail voucher deletion requires the Retail company");
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, voucherId)))
    .for("update");
  check(
    voucher && isRetailReversibleVoucher(voucher),
    "This Retail voucher must be reversed through its originating workflow"
  );
  if (voucher.deletedAt) return;
  check(
    voucher.currency === "USD" && !voucher.reversalOfVoucherId,
    "Non-USD or reversal journals require their originating correction workflow"
  );
  const { before } = await assertVoucherEditableTx(tx, voucherId, { companyId, purpose: "delete" });
  const markers = await tx
    .select()
    .from(accountingPostingRequests)
    .where(and(eq(accountingPostingRequests.companyId, companyId), eq(accountingPostingRequests.voucherId, voucherId)));
  const marker = markers[0];
  check(
    markers.length === 1 && marker.idempotencyKey === marker.sourceType + ":" + marker.sourceId,
    "Original Retail posting identity is missing or invalid"
  );
  if (marker.sourceType === "retail-pos-sale") {
    await reverseRetailSaleForDeletionTx(tx, voucher, marker.sourceId, before.entries, actor);
  } else if (marker.sourceType === "retail-stock-product") {
    await reverseProductStockTx(tx, voucher, marker, before.entries, actor);
  } else {
    throw new HttpError(409, "This Retail voucher must be reversed through its originating workflow");
  }
  const retired = await retireVouchersTx(tx, {
    companyId,
    voucherIds: [voucherId],
    reason: "Retail voucher deletion with source reversal",
    actor,
    metadata: { sourceType: marker.sourceType, sourceId: marker.sourceId },
  });
  check(retired.length === 1, "Retail voucher retirement did not complete");
}
