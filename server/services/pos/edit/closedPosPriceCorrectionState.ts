import { and, eq, sql } from "drizzle-orm";
import { voucherEntries } from "@shared/schema";
import { db, type DatabaseOrTransaction } from "../../../db";
import { companyClosedThroughTx, dateOnly } from "../../accounting/voucherCorrectionHelpers";
import { voucherMutationBlockReason } from "../../../lib/migratedVoucherGuard";
import {
  CLOSED_POS_PRICE_SOURCE,
  CLOSED_POS_PRICE_MODULE,
  ClosedPosPriceError,
} from "@shared/closedPosPriceCorrection";
import { buildClosedSaleState, type ClosedSaleLine, type ClosedSaleDelta } from "@shared/closedPosSaleCorrection";
import { toMoney } from "../../../lib/money";
import { readVoucherEntryNets } from "../../accounting/balances/voucherEntryNets";
import type { VoucherRow } from "./posEditSaleTypes";
import type { PosLineTarget } from "../saleAccountingLines";

export function canCorrectClosedPosPrice(role: string | undefined) {
  return ["Admin", "Owner", "Developer"].includes(role ?? "");
}
export async function readClosedSalePayment(executor: DatabaseOrTransaction, companyId: number, voucherId: number) {
  const entries = await executor
    .select()
    .from(voucherEntries)
    .where(and(eq(voucherEntries.companyId, companyId), eq(voucherEntries.voucherId, voucherId)));
  const debits = entries.filter((e) => toMoney(e.baseDebitAmount ?? e.debitAmount).gt(0));
  const credits = entries.filter((e) => toMoney(e.baseCreditAmount ?? e.creditAmount).gt(0));
  if (
    entries.length !== 2 ||
    debits.length !== 1 ||
    credits.length !== 1 ||
    !credits[0].ledgerAccountId ||
    !toMoney(debits[0].baseDebitAmount ?? debits[0].debitAmount).eq(
      credits[0].baseCreditAmount ?? credits[0].creditAmount ?? 0
    ) ||
    entries.some(
      (e) =>
        (e.transactionCurrency ?? "USD") !== "USD" ||
        e.employeeId ||
        e.supplierId ||
        e.fixedAssetId ||
        e.factorySupplierId
    )
  )
    throw new ClosedPosPriceError("Sale has no unambiguous USD payment and revenue pair");
  const d = debits[0],
    c = credits[0];
  if (
    toMoney(d.baseCreditAmount ?? d.creditAmount).gt(0) ||
    toMoney(c.baseDebitAmount ?? c.debitAmount).gt(0) ||
    (!d.ledgerAccountId && !d.bankAccountId && !d.customerId) ||
    c.bankAccountId ||
    c.customerId
  )
    throw new ClosedPosPriceError("Sale contains ambiguous financial lines");
  const payment: PosLineTarget = {
    ledgerAccountId: d.ledgerAccountId,
    bankAccountId: d.bankAccountId,
    customerId: d.customerId,
  };
  return {
    payment,
    revenueAccountId: c.ledgerAccountId,
    total: toMoney(d.baseDebitAmount ?? d.debitAmount).toFixed(2),
  };
}
/** The original row is locked by the caller for a write. Check the entire
 * linked posting chain, including the signed sale-line/ledger agreement. */
export async function readClosedPosPriceState(
  executor: DatabaseOrTransaction,
  voucher: Pick<VoucherRow, "id" | "companyId" | "locationId" | "isCreditSale">,
  original: readonly ClosedSaleLine[]
) {
  const first = await readClosedSalePayment(executor, voucher.companyId, voucher.id);
  if (!original.reduce((s, l) => s.plus(l.totalSales), toMoney(0)).eq(first.total))
    throw new ClosedPosPriceError("Original sale lines do not equal posted revenue");
  const r = await executor.execute(sql`
    SELECT v.id AS "voucherId", p.source_id AS "sourceId",v.source_module AS module,
      v.optional,v.deleted_at AS deleted,v.location_id AS "locationId",
      v.reversal_of_voucher_id AS reversed,v.is_credit_sale AS "isCreditSale",
      v.total_amount::text AS "headerTotal",s.id,s.stock_item_id AS "stockItemId",
      s.quantity::text AS quantity,s.selling_price::text AS "sellingPrice",
      s.total_sales::text AS "totalSales",s.total_cost::text AS "totalCost",
      s.value_moved::text AS "valueMoved",si.name AS "stockItemName",si.code AS "stockItemCode"
    FROM accounting_posting_requests p
    JOIN vouchers v ON v.id=p.voucher_id AND v.company_id=p.company_id
    LEFT JOIN sales_items s ON s.voucher_id=v.id
    LEFT JOIN stock_items si ON si.id=s.stock_item_id AND si.company_id=v.company_id
    WHERE p.company_id=${voucher.companyId} AND p.source_type=${CLOSED_POS_PRICE_SOURCE}
      AND p.source_id LIKE ${String(voucher.id) + ":%"}
    ORDER BY v.id,s.id
  `);
  type Evidence = ClosedSaleDelta & {
    sourceId: string;
    module: string;
    optional: boolean;
    deleted: unknown;
    locationId: number;
    reversed: number | null;
    isCreditSale: boolean;
    headerTotal: string;
    revenueNet: string;
  };
  // Revenue posted by each correction voucher (credit minus debit), every voucher in the chain.
  const debitNets = await readVoucherEntryNets(executor, {
    companyId: voucher.companyId,
    voucherIds: sql`SELECT p.voucher_id FROM accounting_posting_requests p
      WHERE p.company_id=${voucher.companyId} AND p.source_type=${CLOSED_POS_PRICE_SOURCE}
        AND p.source_id LIKE ${String(voucher.id) + ":%"}`,
    accountIds: first.revenueAccountId == null ? [] : [first.revenueAccountId],
  });
  const rows = (r.rows as unknown as Omit<Evidence, "revenueNet">[]).map((row) => ({
    ...row,
    revenueNet: toMoney(0)
      .minus(debitNets.get(Number(row.voucherId)) ?? 0)
      .toString(),
  })) as Evidence[];
  const groups = new Map<number, Evidence[]>();
  for (const row of rows) {
    if (
      row.module !== CLOSED_POS_PRICE_MODULE ||
      row.deleted ||
      row.optional ||
      row.reversed != null ||
      row.locationId !== voucher.locationId ||
      row.id == null ||
      row.stockItemId == null ||
      row.valueMoved === null ||
      row.quantity == null
    )
      throw new ClosedPosPriceError("Incomplete closed-sale correction evidence");
    const group = groups.get(row.voucherId) ?? [];
    group.push(row);
    groups.set(row.voucherId, group);
  }
  let payment = first.payment,
    isCreditSale = Boolean(voucher.isCreditSale),
    previousRevision = 0;
  let pendingReverse: number | null = null;
  for (const [id, group] of groups) {
    const row = group[0],
      parts = row.sourceId.split(":");
    if (parts[0] !== String(voucher.id) || Number(parts[1]) !== previousRevision)
      throw new ClosedPosPriceError("Correction history revision mismatch");
    const net = group.reduce((s, l) => s.plus(l.totalSales), toMoney(0));
    if (!net.eq(row.revenueNet) || !net.abs().eq(row.headerTotal))
      throw new ClosedPosPriceError("Correction ledger and sales rows differ");
    if (parts.length === 2) {
      if (pendingReverse !== null) throw new ClosedPosPriceError("Missing replacement correction");
      previousRevision = id;
    } else if (parts.length === 3 && parts[2] === "reverse") {
      if (pendingReverse !== null || !net.lt(0)) throw new ClosedPosPriceError("Invalid reversal chain");
      pendingReverse = id;
    } else if (parts.length === 3 && parts[2] === "replace") {
      if (pendingReverse === null || !net.gt(0)) throw new ClosedPosPriceError("Invalid replacement chain");
      const posted = await readClosedSalePayment(executor, voucher.companyId, id);
      if (posted.revenueAccountId !== first.revenueAccountId)
        throw new ClosedPosPriceError("Correction revenue account changed");
      payment = posted.payment;
      isCreditSale = Boolean(row.isCreditSale);
      pendingReverse = null;
      previousRevision = id;
    } else throw new ClosedPosPriceError("Unknown correction revision");
  }
  if (pendingReverse !== null) throw new ClosedPosPriceError("Missing replacement correction");
  const state = buildClosedSaleState(original, rows);
  return { ...state, payment, isCreditSale, revenueAccountId: first.revenueAccountId };
}

export async function readClosedPosPriceEditor(
  voucher: VoucherRow,
  lines: readonly ClosedSaleLine[],
  role: string | undefined
) {
  if (
    !canCorrectClosedPosPrice(role) ||
    voucher.voucherType !== "Sales" ||
    voucherMutationBlockReason(voucher) ||
    voucher.optional ||
    voucher.deletedAt ||
    voucher.reversalOfVoucherId != null ||
    voucher.currency !== "USD" ||
    !lines.length
  )
    return null;
  const closedThrough = await companyClosedThroughTx(db, voucher.companyId);
  if (
    !closedThrough ||
    ![voucher.voucherDate, voucher.effectiveDate].map(dateOnly).some((day) => day != null && day <= closedThrough)
  )
    return null;
  try {
    const state = await readClosedPosPriceState(db, voucher, lines);
    return { ...state, closedThrough };
  } catch (error) {
    if (error instanceof ClosedPosPriceError) return null;
    throw error;
  }
}
