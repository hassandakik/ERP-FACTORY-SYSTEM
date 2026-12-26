import { createHash } from "node:crypto";
import Decimal from "decimal.js";
import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  companies,
  locations,
  stockItems,
  stockAdjustmentItems,
  stockAdjustmentVouchers,
  vouchers,
  wasteDispatches,
} from "@shared/schema";
import { db, type DbTransaction } from "../../db";
import { voucherMutationBlockReason } from "../../lib/migratedVoucherGuard";
import { assertVoucherEditableTx, companyClosedThroughTx } from "../accounting/voucherCorrection";
import { updateStockAdjustment } from "../../storage/stock-ops/updateStockAdjustment";
import { deleteStockAdjustmentVoucher } from "../stockAdjustmentDeletion";
import { logAudit } from "../../routes/helpers/_helpers";

export type CorrectionRow = { date: string; location: string; name: string; produced: number };
export type CorrectionSelection = { voucherId: number; lineId: number; token: string; remove: number };
type Actor = { userId: string; username: string };

export class BulkCorrectionError extends Error {}
export const normalizeCorrectionName = (s: string) => s.trim().toUpperCase().replace(/\s+/g, " ");

export async function assertErpCorrectionCompany(tx: DbTransaction, companyId: number) {
  const [company] = await tx.select({ type: companies.companyType }).from(companies).where(eq(companies.id, companyId));
  if (company?.type !== "erp") throw new BulkCorrectionError("Select an ERP company before using bulk correction.");
}

async function readDocuments(tx: DbTransaction, companyId: number, filter: { dates: string[] } | { ids: number[] }) {
  const rows = await tx
    .select({
      voucher: vouchers,
      adjustment: stockAdjustmentVouchers,
      item: stockAdjustmentItems,
      name: stockItems.name,
      code: stockItems.code,
      location: locations.name,
      wasteId: wasteDispatches.id,
    })
    .from(vouchers)
    .innerJoin(stockAdjustmentVouchers, eq(stockAdjustmentVouchers.voucherId, vouchers.id))
    .innerJoin(stockAdjustmentItems, eq(stockAdjustmentItems.adjustmentId, stockAdjustmentVouchers.id))
    .leftJoin(stockItems, and(eq(stockItems.id, stockAdjustmentItems.stockItemId), eq(stockItems.companyId, companyId)))
    .leftJoin(locations, and(eq(locations.id, stockAdjustmentVouchers.locationId), eq(locations.companyId, companyId)))
    .leftJoin(wasteDispatches, eq(wasteDispatches.voucherId, vouchers.id))
    .where(
      and(
        eq(vouchers.companyId, companyId),
        isNull(vouchers.deletedAt),
        "dates" in filter ? inArray(vouchers.voucherDate, filter.dates) : inArray(vouchers.id, filter.ids)
      )
    );
  const documents = new Map<number, { rows: typeof rows; token: string }>();
  for (const row of rows) {
    const group = documents.get(row.voucher.id) ?? { rows: [], token: "" };
    group.rows.push(row);
    documents.set(row.voucher.id, group);
  }
  for (const group of documents.values()) {
    group.rows.sort((a, b) => a.item.id - b.item.id);
    group.token = createHash("sha256").update(JSON.stringify(group.rows)).digest("hex");
  }
  return documents;
}

type Document = Awaited<ReturnType<typeof readDocuments>> extends Map<number, infer V> ? V : never;
type DocumentRow = Document["rows"][number];
function production(row: DocumentRow) {
  const type = row.adjustment.adjustmentType.trim().toLowerCase();
  return (type === "production" || type === "mixed") && new Decimal(row.item.quantity).gt(0);
}

function blockReason(doc: Document, closedThrough: string | null) {
  const { voucher, adjustment } = doc.rows[0];
  if (!["production", "mixed", "stock adjustment"].includes(voucher.voucherType.trim().toLowerCase()))
    return "Not a supported production voucher.";
  if (voucher.optional) return "Optional/draft voucher: correct it separately.";
  if (voucherMutationBlockReason(voucher)) return "Protected voucher: use its originating workflow.";
  if (voucher.reversalOfVoucherId != null || voucher.postedByEngine)
    return "Engine-owned or reversal voucher: manual review required.";
  if (closedThrough && [voucher.voucherDate, voucher.effectiveDate].some((d) => d && d <= closedThrough))
    return "Closed accounting period: cannot edit historical voucher.";
  if (doc.rows.some((r) => r.wasteId != null || r.adjustment.id !== adjustment.id || !r.name || !r.location))
    return "Linked, inconsistent or out-of-scope voucher: manual review required.";
  const type = adjustment.adjustmentType.trim().toLowerCase();
  if (!["production", "mixed", "consumption"].includes(type)) return "Unknown adjustment type.";
  if (
    doc.rows.some(
      (r) =>
        new Decimal(r.item.quantity).isZero() ||
        new Decimal(r.item.rate).isNegative() ||
        new Decimal(r.item.totalAmount).isNegative() ||
        (type === "production" && new Decimal(r.item.quantity).isNegative())
    )
  )
    return "Invalid historical quantity or rate; manual review required.";
  const keys = doc.rows.map((r) => r.item.stockItemId + ":" + production(r));
  if (new Set(keys).size !== keys.length)
    return "Duplicate item/direction in original voucher: manual review required.";
  return null;
}

export async function previewBulkCorrection(companyId: number, rows: CorrectionRow[]) {
  return db.transaction(async (tx) => {
    await assertErpCorrectionCompany(tx, companyId);
    const docs = await readDocuments(tx, companyId, { dates: [...new Set(rows.map((r) => r.date))] });
    const closedThrough = await companyClosedThroughTx(tx, companyId);
    return rows.map((row) => {
      const matches = [...docs.values()].flatMap((doc) =>
        doc.rows
          .filter(
            (r) =>
              production(r) &&
              r.voucher.voucherDate === row.date &&
              normalizeCorrectionName(r.location ?? "") === normalizeCorrectionName(row.location) &&
              normalizeCorrectionName(r.name ?? "") === normalizeCorrectionName(row.name) &&
              new Decimal(r.item.quantity).eq(row.produced)
          )
          .map((r) => ({ doc, r }))
      );
      if (matches.length !== 1)
        return {
          match: null,
          message: matches.length
            ? "Multiple matching original lines; review manually."
            : "No exact date/location/item/produced quantity match.",
        };
      const { doc, r } = matches[0];
      const message = blockReason(doc, closedThrough);
      if (message) return { match: null, message };
      return {
        match: {
          voucherId: r.voucher.id,
          voucherNumber: r.voucher.voucherNumber,
          lineId: r.item.id,
          itemCode: r.code ?? "",
          token: doc.token,
          produced: Number(r.item.quantity),
        },
        message: "",
      };
    });
  });
}

/** Lock every original voucher before matching its current complete snapshot.
 * All edits/deletions and audit rows share one transaction; no partial batch. */
export async function applyBulkCorrection(
  companyId: number,
  selections: CorrectionSelection[],
  reason: string,
  actor: Actor
) {
  return db.transaction(async (tx) => {
    await assertErpCorrectionCompany(tx, companyId);
    const ids = [...new Set(selections.map((s) => s.voucherId))].sort((a, b) => a - b);
    if (new Set(selections.map((s) => s.lineId)).size !== selections.length)
      throw new BulkCorrectionError("The same original line was selected twice. Combine the quantities.");
    for (const id of ids) await assertVoucherEditableTx(tx, id, { companyId });
    const docs = await readDocuments(tx, companyId, { ids });
    const closedThrough = await companyClosedThroughTx(tx, companyId);
    const plans = ids.map((id) => {
      const doc = docs.get(id);
      const selected = selections.filter((s) => s.voucherId === id);
      if (!doc || selected.some((s) => s.token !== doc.token))
        throw new BulkCorrectionError("Original voucher changed. Run preview again; nothing was applied.");
      const blocked = blockReason(doc, closedThrough);
      if (blocked) throw new BulkCorrectionError(blocked);
      for (const s of selected) {
        const row = doc.rows.find((r) => r.item.id === s.lineId);
        if (!row || !production(row) || new Decimal(s.remove).gt(row.item.quantity) || s.remove <= 0)
          throw new BulkCorrectionError(
            "Removal quantity exceeds the original production or the line is no longer valid."
          );
      }
      const remaining = doc.rows.flatMap((r) => {
        const s = selected.find((x) => x.lineId === r.item.id);
        const quantity = new Decimal(r.item.quantity).minus(s?.remove ?? 0);
        if (quantity.isZero()) return [];
        // The standard editor costs a changed production line at its original
        // rate. Refuse legacy rounded lines if the proportional value differs.
        if (
          s &&
          !quantity
            .times(r.item.rate)
            .toDecimalPlaces(2)
            .eq(new Decimal(r.item.totalAmount).times(quantity).div(r.item.quantity).toDecimalPlaces(2))
        )
          throw new BulkCorrectionError(
            "Historical rate/value differs; this partial correction requires manual review."
          );
        return [{ stockItemId: r.item.stockItemId, quantity: quantity.toFixed(3), rate: r.item.rate }];
      });
      return { doc, selected, remaining };
    });
    for (const { doc, selected, remaining } of plans) {
      const { voucher, adjustment } = doc.rows[0];
      const audit = async (action: "update" | "delete", newVoucher: unknown, newItems: unknown) => {
        await logAudit(
          {
            ...actor,
            companyId,
            action,
            tableName: "vouchers",
            recordId: voucher.id,
            recordIdentifier: voucher.voucherNumber,
            changes: {
              reason: { new: reason },
              bulkCorrection: { new: selected.map((s) => ({ lineId: s.lineId, remove: s.remove })) },
              voucher: { old: voucher, new: newVoucher },
              items: { old: doc.rows.map((r) => r.item), new: newItems },
            },
          },
          tx
        );
      };
      if (!remaining.length) {
        await deleteStockAdjustmentVoucher(
          { companyId, voucherId: voucher.id },
          async (_, result) => {
            await audit("delete", result.voucher, []);
          },
          tx
        );
      } else {
        await updateStockAdjustment(
          adjustment.id,
          adjustment.locationId,
          adjustment.adjustmentType,
          adjustment.notes ?? "",
          remaining,
          undefined,
          async (_, result) => {
            await audit("update", result.voucher, result.items);
          },
          tx
        );
      }
    }
    return {
      vouchers: plans.length,
      lines: selections.length,
      removed: selections.reduce((n, s) => n.plus(s.remove), new Decimal(0)).toNumber(),
    };
  });
}
