/**
 * Full offline mode (Phase D1b): a container Purchase voucher and its purchase
 * order as they stand, reduced to one SHA-256 (the voucher digest of
 * paymentSnapshot.ts plus the order's lines and total). A PC records it
 * before an offline edit; the cloud computes it the same way before applying,
 * so a purchase changed in the cloud meanwhile is held, not overwritten.
 */
import { sql } from "drizzle-orm";
import type { DbTransaction } from "../db";
import { hashEvidence } from "./edgeSyncStageProtocol.mjs";
import { phase9VoucherSnapshotTx } from "./paymentSnapshot";

/** The digest, with the voucher locked; null if it is not a Purchase voucher of this company with an order. */
export async function phase9PurchaseSnapshotTx(
  tx: Pick<DbTransaction, "execute">,
  companyId: number,
  voucherId: number
): Promise<string | null> {
  const voucher = await phase9VoucherSnapshotTx(tx, companyId, voucherId, ["Purchase"]);
  if (!voucher) return null;
  const order = await tx.execute(sql`
    SELECT id, items_total::text AS "itemsTotal" FROM purchase_orders WHERE voucher_id = ${voucherId} LIMIT 1
  `);
  const po = order.rows[0] as { id: number; itemsTotal: string } | undefined;
  if (!po) return null;
  const lines = await tx.execute(sql`
    SELECT stock_item_id, item_name, quantity::text AS quantity, rate::text AS rate, line_total::text AS line_total
      FROM po_line_items WHERE po_id = ${po.id}
  `);
  return hashEvidence({
    voucher,
    itemsTotal: po.itemsTotal,
    lines: (lines.rows as Array<Record<string, unknown>>).map((line) => JSON.stringify(line)).sort(),
  });
}
