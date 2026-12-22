import Decimal from "decimal.js";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { spStockMovements, vouchers, voucherEntries } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { resultRows } from "../../../lib/queryResult";
import { reverseInventoryByExactValue } from "../../../inventoryHelper";
import { canonicalStockMovements } from "../../inventory/canonicalStockMovementTables";
import { createDatabaseStockMovementAdapter } from "../../inventory/databaseStockMovementAdapter";
import { postStockMovementTx } from "../../inventory/stockMovementIntegrityService";
import { requireSpInventoryMapping } from "../../sp/spInventoryIntegrity";
import { SpLifecycleError } from "../../sp/spLifecyclePolicy";
import { mirroredUsdLines, postFactoryVoucherTx } from "../../factory/factory-voucher-posting/factoryVoucherPosting";
import {
  GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE,
  GOLDEN_COAST_PHASE8_SOURCE_TYPE,
} from "../../accounting/golden-coast-container-offload/goldenCoastContainerOffload";

type Lot = typeof spStockMovements.$inferSelect;
type CanonicalMovement = typeof canonicalStockMovements.$inferSelect;
type OffloadIdentity = {
  id: number;
  container_id: number;
  voucher_id_stock: number | null;
  voucher_id_reversal: number | null;
};
const reversalSource = "GC_PHASE8_OFFLOAD_REVERSAL";
const adapter = createDatabaseStockMovementAdapter();

function conflict(message: string): never {
  throw new SpLifecycleError(message, "SP_LIFECYCLE_CONFLICT", 409);
}

/** Identify the original GC posting by both voucher family and canonical source. */
export async function loadGoldenCoastReversalJournal(
  tx: DbTransaction,
  companyId: number,
  offload: OffloadIdentity,
  lots: Lot[]
) {
  const hasGcLots = lots.some((lot) => lot.sourceType === GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE);
  if (!offload.voucher_id_stock) {
    if (hasGcLots) conflict("Golden Coast original voucher is missing.");
    return null;
  }
  const [voucher] = await tx
    .select()
    .from(vouchers)
    .where(and(eq(vouchers.companyId, companyId), eq(vouchers.id, offload.voucher_id_stock)))
    .for("update");
  const phase8 = voucher?.voucherNumber?.startsWith("GC-C8-") && voucher.voucherNumber.endsWith("-O");
  if (!phase8 && !hasGcLots) return null;
  if (
    !voucher ||
    !phase8 ||
    voucher.deletedAt ||
    voucher.optional ||
    voucher.currency !== "USD" ||
    voucher.voucherType !== "Journal" ||
    offload.voucher_id_reversal != null ||
    lots.some((lot) => lot.sourceType !== GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE)
  ) {
    conflict("Golden Coast offload journal or original stock lots cannot be verified.");
  }
  const markers = resultRows<{ source_id: string }>(
    await tx.execute(sql`
    SELECT source_id FROM accounting_posting_requests WHERE company_id = ${companyId}
      AND voucher_id = ${voucher.id} AND source_type = ${GOLDEN_COAST_PHASE8_SOURCE_TYPE}
  `)
  );
  if (
    markers.length !== 1 ||
    !markers[0].source_id.startsWith(`container:${offload.container_id}:`) ||
    !markers[0].source_id.endsWith(":offload")
  )
    conflict("Golden Coast original posting identity is unavailable.");
  return voucher;
}

/** Match every original lot to exactly one unused canonical receipt. */
export function matchGoldenCoastReceiptMovements(lots: Lot[], original: CanonicalMovement[]) {
  const remaining = [...original];
  const matched = lots.map((lot) => {
    if (!new Decimal(lot.qtyIn).gt(0) || !new Decimal(lot.qtyRemaining).eq(lot.qtyIn)) {
      conflict(`Stock lot #${lot.id} has been consumed or is invalid.`);
    }
    const i = remaining.findIndex(
      (entry) =>
        entry.movementKind === "adjustment" &&
        entry.reversalOfMovementId == null &&
        entry.stockItemId === lot.stockItemId &&
        entry.locationId === lot.locationId &&
        new Decimal(entry.quantityDelta).eq(lot.qtyIn) &&
        new Decimal(entry.unitCost).eq(lot.finalUnitCostUsd)
    );
    if (i === -1) conflict(`Original inventory receipt for lot #${lot.id} cannot be verified.`);
    return { lot, receipt: remaining.splice(i, 1)[0] };
  });
  if (remaining.length) conflict("Original inventory receipt has unmatched movements.");
  return matched;
}

export async function reverseGoldenCoastStock(
  tx: DbTransaction,
  args: {
    companyId: number;
    offloadId: number;
    voucherId: number;
    reason: string;
    lots: Lot[];
  }
) {
  const { companyId, offloadId, voucherId, reason, lots } = args;
  const original = await tx
    .select()
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, companyId),
        eq(canonicalStockMovements.sourceType, GOLDEN_COAST_PHASE8_OFFLOAD_FIFO_SOURCE),
        eq(canonicalStockMovements.sourceId, String(voucherId))
      )
    )
    .orderBy(asc(canonicalStockMovements.id))
    .for("update");
  const matched = matchGoldenCoastReceiptMovements(lots, original);
  const [alreadyReversed] = await tx
    .select({ id: canonicalStockMovements.id })
    .from(canonicalStockMovements)
    .where(
      and(
        eq(canonicalStockMovements.companyId, companyId),
        inArray(
          canonicalStockMovements.reversalOfMovementId,
          original.map((row) => row.id)
        )
      )
    )
    .limit(1);
  if (alreadyReversed) conflict("An original Golden Coast inventory movement is already reversed.");

  for (const { lot, receipt } of matched) {
    const mapping = await requireSpInventoryMapping(tx, {
      companyId,
      stockItemId: lot.stockItemId,
      locationId: lot.locationId,
      context: "Golden Coast offload reversal",
    });
    // The original SP inventory receipt rounded each line to cents. Remove that
    // exact value, never the current moving-average cost of later receipts.
    const receiptValue = new Decimal(lot.qtyIn).mul(lot.finalUnitCostUsd).toDecimalPlaces(2);
    const result = await reverseInventoryByExactValue(
      tx,
      mapping.locationId,
      mapping.stockItemId,
      Number(lot.qtyIn),
      receiptValue,
      companyId,
      reversalSource,
      offloadId
    );
    if (
      !result ||
      result.newQuantity < 0 ||
      result.newTotalValue < 0 ||
      (result.newQuantity === 0 && result.newTotalValue !== 0) ||
      !new Decimal(result.valueDelta).negated().eq(receiptValue)
    ) {
      conflict(`Insufficient remaining inventory value or quantity for lot #${lot.id}.`);
    }
    const posted = await postStockMovementTx(
      tx,
      {
        companyId,
        stockItemId: mapping.stockItemId,
        kind: "reversal",
        quantity: lot.qtyIn,
        unitCost: lot.finalUnitCostUsd,
        fromLocationId: mapping.locationId,
        reversalOfMovementId: receipt.id,
        occurredAt: new Date().toISOString(),
        source: {
          sourceType: reversalSource,
          sourceId: String(offloadId),
          idempotencyKey: `gc-offload-reverse:${companyId}:${offloadId}:${lot.id}`,
        },
        actor: { reason },
      },
      adapter
    );
    if (posted.idempotent) conflict("Golden Coast inventory reversal was already posted.");
  }
}

export async function reverseGoldenCoastJournal(
  tx: DbTransaction,
  args: {
    companyId: number;
    offloadId: number;
    voucher: typeof vouchers.$inferSelect;
    reversalDate: string;
    reason: string;
    actor: import("../../accounting/centralPostingEngine").PostingActor;
  }
) {
  const { companyId, offloadId, voucher, reversalDate, reason } = args;
  if (reversalDate < String(voucher.voucherDate).slice(0, 10)) conflict("Reversal date cannot precede the offload.");
  const entries = await tx.select().from(voucherEntries).where(eq(voucherEntries.voucherId, voucher.id));
  if (entries.length < 2) conflict("Golden Coast journal entries are incomplete.");
  const description = `Golden Coast offload #${offloadId} reversal — ${reason}`;
  const posted = await postFactoryVoucherTx(tx, {
    companyId,
    voucherDate: reversalDate,
    locationId: voucher.locationId,
    currency: "USD",
    fxRateToUsd: "1",
    sourceModule: "SP",
    voucherNumber: `GC-C8-REV-${companyId}-${offloadId}`,
    description,
    source: { sourceType: "golden-coast-offload-reversal", sourceId: `${offloadId}:${voucher.id}`, phase: "mirror" },
    lines: mirroredUsdLines(entries, description),
    actor: { ...args.actor, reason },
  });
  if (posted.replayed) conflict("Golden Coast accounting reversal was already posted.");
  return posted.voucher.id;
}
