/**
 * Reversing a received Golden Coast container: the till sales of its stock are
 * held first, so the stock they sold is back before the offload's journal is
 * mirrored and its stock leaves at the value it was received at.
 */
import { sql } from "drizzle-orm";
import type { spStockMovements, vouchers } from "@shared/schema";
import type { DbTransaction } from "../../../db";
import { HttpError } from "../../../lib/httpError";
import { firstRow } from "../../../lib/queryResult";
import type { PostingActor } from "../../accounting/centralPostingEngine";
import { positiveIds } from "../../containers/offload-lifecycle/types";
import { offloadSalesActor } from "../../containers/offload-suspended-sales/offloadSaleRefusal";
import type { SuspendedOffloadSales } from "../../containers/offload-suspended-sales/suspendOffloadSalesTx";
import { reverseGoldenCoastJournal, reverseGoldenCoastStock } from "../golden-coast-offload/reverseGoldenCoastOffload";
import { holdGoldenCoastOffloadSalesTx } from "./holdGoldenCoastOffloadSalesTx";

export interface GoldenCoastOffloadReversal {
  companyId: number;
  offloadId: number;
  /** The offload's own journal, already verified; null for an offload that is not Golden Coast's. */
  voucher: typeof vouchers.$inferSelect | null;
  lots: (typeof spStockMovements.$inferSelect)[];
  reversalDate: string;
  reason: string;
  actor: PostingActor;
}

type ReceivedContainer = { container_id: number; container_number: string | null; offload_date: string | null };

/** Holds the till sales of every location the offload put stock in. */
async function holdSalesOfLotsTx(tx: DbTransaction, reversal: GoldenCoastOffloadReversal) {
  const { companyId, offloadId, lots } = reversal;
  const received = firstRow<ReceivedContainer>(
    await tx.execute(sql`
      SELECT o.container_id, c.container_number, o.offload_date::text AS offload_date
      FROM sp_offloads o
      JOIN sp_containers c ON c.id = o.container_id AND c.company_id = o.company_id
      WHERE o.id = ${offloadId} AND o.company_id = ${companyId}
    `)
  );
  const held: SuspendedOffloadSales = { suspended: 0, leftPosted: 0 };
  if (!received) return held;
  const locationIds = new Set(lots.flatMap((lot) => (lot.locationId == null ? [] : [lot.locationId])));
  for (const locationId of locationIds) {
    const atLocation = await holdGoldenCoastOffloadSalesTx(tx, {
      companyId,
      containerId: Number(received.container_id),
      containerNumber: received.container_number ?? `#${received.container_id}`,
      locationId,
      offloadDate: received.offload_date,
      stockItemIds: positiveIds(lots.filter((lot) => lot.locationId === locationId).map((lot) => lot.stockItemId)),
      actor: offloadSalesActor(reversal.actor),
    });
    held.suspended += atLocation.suspended;
    held.leftPosted += atLocation.leftPosted;
  }
  return held;
}

/**
 * A sale left posted still holds stock the container has to give back. When
 * that leaves a lot short, the reversal is refused here with the reason,
 * before the stock is touched.
 */
async function assertStockNotHeldByPostedSalesTx(
  tx: DbTransaction,
  reversal: GoldenCoastOffloadReversal,
  leftPosted: number
) {
  for (const lot of reversal.lots) {
    const inStock = firstRow<{ enough: boolean }>(
      await tx.execute(sql`
        SELECT COALESCE(SUM(quantity), 0) >= ${lot.qtyIn}::numeric AS enough
        FROM inventory
        WHERE company_id = ${reversal.companyId}
          AND stock_item_id = ${lot.stockItemId}
          AND location_id = ${lot.locationId}
      `)
    );
    if (!inStock?.enough) throw HttpError.coded(409, "GC_OFFLOAD_STOCK_HELD_BY_POSTED_SALES", { count: leftPosted });
  }
}

/**
 * Returns the mirror journal and what happened to the till sales of the
 * container's stock. An offload that is not Golden Coast's is left to its own
 * reversal: nothing is posted here and no sales are held.
 */
export async function reverseGoldenCoastOffloadTx(
  tx: DbTransaction,
  reversal: GoldenCoastOffloadReversal
): Promise<{ reversalVoucherIds: number[]; heldSales: SuspendedOffloadSales | null }> {
  const { companyId, offloadId, voucher, reason } = reversal;
  if (!voucher) return { reversalVoucherIds: [], heldSales: null };
  const heldSales = await holdSalesOfLotsTx(tx, reversal);
  if (heldSales.leftPosted > 0) await assertStockNotHeldByPostedSalesTx(tx, reversal, heldSales.leftPosted);
  const reversalVoucherId = await reverseGoldenCoastJournal(tx, {
    companyId,
    offloadId,
    voucher,
    reversalDate: reversal.reversalDate,
    reason,
    actor: reversal.actor,
  });
  await reverseGoldenCoastStock(tx, { companyId, offloadId, voucherId: voucher.id, reason, lots: reversal.lots });
  return { reversalVoucherIds: [reversalVoucherId], heldSales };
}
