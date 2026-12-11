import { sql } from "drizzle-orm";
import { db, type DatabaseOrTransaction } from "../../../db";
import { companyClosedThroughTx, dateOnly } from "../../accounting/voucherCorrectionHelpers";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import { CLOSED_POS_PRICE_SOURCE, CLOSED_POS_PRICE_MODULE, buildClosedPosPriceState, ClosedPosPriceError, type ClosedPosOriginalLine, type ClosedPosPriceEvidence } from "@shared/closedPosPriceCorrection";
import type { VoucherRow } from "./posEditSaleTypes";

export function canCorrectClosedPosPrice(role: string | undefined) {
  return ["Admin", "Owner", "Developer"].includes(role ?? "");
}

/** Read posting-owned evidence rather than trusting a client total. A missing,
 * modified or retired correction fails closed; never silently drop a delta. */
export async function readClosedPosPriceState(executor: DatabaseOrTransaction, voucher: Pick<VoucherRow, "id" | "companyId" | "locationId">, original: readonly ClosedPosOriginalLine[]) {
  const result = await executor.execute(sql`
    SELECT v.id AS "voucherId", v.source_module AS module, v.optional, v.deleted_at AS deleted,
      v.location_id AS "locationId", v.reversal_of_voucher_id AS reversed,
      s.stock_item_id AS "stockItemId", s.selling_price::text AS "sellingPrice",
      s.total_sales::text AS "totalSales", s.quantity::text AS quantity,
      s.total_cost::text AS cost, s.value_moved::text AS relief
    FROM accounting_posting_requests p
    JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
    LEFT JOIN sales_items s ON s.voucher_id=v.id
    WHERE p.company_id=${voucher.companyId} AND p.source_type=${CLOSED_POS_PRICE_SOURCE}
      AND p.source_id LIKE ${String(voucher.id) + ":%"}
    ORDER BY v.id,s.id
  `);
  const rows = result.rows as unknown as (ClosedPosPriceEvidence & { module: string; optional: boolean; deleted: unknown; locationId: number; reversed: number | null; quantity: string; cost: string; relief: string })[];
  for (const r of rows) {
    if (r.module !== CLOSED_POS_PRICE_MODULE || r.deleted || r.optional || r.reversed != null ||
        r.locationId !== voucher.locationId || r.stockItemId == null ||
        r.quantity == null || Number(r.quantity) !== 0 || r.cost == null || Number(r.cost) !== 0 ||
        r.relief == null || Number(r.relief) !== 0)
      throw new ClosedPosPriceError("Correction history is incomplete. Review the original and linked adjustment vouchers.");
  }
  return buildClosedPosPriceState(original, rows);
}

export async function readClosedPosPriceEditor(voucher: VoucherRow, lines: readonly ClosedPosOriginalLine[], role: string | undefined) {
  if (!canCorrectClosedPosPrice(role) || voucher.voucherType !== "Sales" || voucher.sourceModule === CLOSED_POS_PRICE_MODULE ||
      voucherMutationBlockReason(voucher) || voucher.optional || voucher.deletedAt || voucher.reversalOfVoucherId != null || voucher.currency !== "USD") return null;
  if (!lines.length) return null;
  const closedThrough = await companyClosedThroughTx(db, voucher.companyId);
  if (!closedThrough || ![voucher.voucherDate, voucher.effectiveDate].map(dateOnly).some(day => day != null && day <= closedThrough)) return null;
  try {
    const state = await readClosedPosPriceState(db, voucher, lines);
    return { ...state, closedThrough };
  } catch (error) {
    if (error instanceof ClosedPosPriceError) return null; // existing edit refusal remains authoritative
    throw error;
  }
}
