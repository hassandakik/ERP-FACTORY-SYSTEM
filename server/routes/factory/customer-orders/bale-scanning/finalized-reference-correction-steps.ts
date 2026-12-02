/**
 * Steps of applyFinalizedReferenceCorrection (./finalized-reference-correction.ts)
 * that run inside its transaction once the invoice, REF and historical pricing
 * have been verified: pricing an added REF, moving the REF onto or off the
 * invoice, and rewriting the article's invoice line.
 */
import type { Request } from "express";
import { and, eq, sql } from "drizzle-orm";
import type Decimal from "decimal.js";
import {
  customerOrderBales,
  customerOrderBalesHistory,
  customerOrderBaleRemovals,
  customerOrderLines,
  customerOrders,
  customerProformaLines,
  factoryBales,
} from "@shared/schema";
import type { DbTransaction } from "../../../../db";
import { toMoney } from "../../../../lib/money";
import { writeAuditEvent } from "../../../../services/audit/auditService";
import { reversePriorityAllocationForDeletedBaleTx } from "../priorityAutoAllocation";
import { ReturnBlocked } from "./finalized-returns-helpers";

export function refuse(reason: string): never {
  throw new ReturnBlocked(reason);
}

export type Correction = { action: "add" | "remove"; reference: string; unitPrice?: string; expectedQty: number };

export const normalized = (code: string | null | undefined) =>
  String(code ?? "")
    .trim()
    .toUpperCase();

type Order = typeof customerOrders.$inferSelect;
type Bale = typeof factoryBales.$inferSelect;
type Assignment = typeof customerOrderBales.$inferSelect;
type Line = typeof customerOrderLines.$inferSelect;

/** Price a REF being added: the invoice line's price, else a loading-specific or proforma price, else the supplied one. */
export async function priceAddedReferenceTx(
  tx: DbTransaction,
  input: {
    cid: number;
    oid: number;
    order: Order;
    bale: Bale;
    line: Line | undefined;
    article: string;
    correction: Correction;
    mode: string;
    rate: Decimal;
  }
): Promise<{ used: Decimal; mode: string; rate: Decimal }> {
  const { cid, oid, order, bale, line, article, correction } = input;
  let { mode, rate } = input;
  let used: Decimal;
  let defaultPrice = line?.pricePerBale;
  if (!line && order.proformaIdUsed) {
    const proforma = await tx
      .select()
      .from(customerProformaLines)
      .where(
        and(
          eq(customerProformaLines.proformaId, order.proformaIdUsed),
          sql`UPPER(TRIM(${customerProformaLines.articleCode})) = ${normalized(article)}`
        )
      );
    if (proforma.length > 1) refuse("Multiple proforma prices exist for this article. Review first.");
    const extra = await tx.execute(sql`
      SELECT price_per_bale::text AS price FROM customer_order_extra_expected_lines
       WHERE company_id = ${cid} AND order_id = ${oid}
         AND UPPER(TRIM(article_code)) = ${normalized(article)}
    `);
    if (extra.rows.length > 1) refuse("Multiple loading-specific prices exist for this article.");
    if (extra.rows.length) defaultPrice = String(extra.rows[0].price);
    else if (proforma[0]) {
      mode = proforma[0].pricingMode;
      rate = toMoney(proforma[0].pricePerKg);
      defaultPrice = proforma[0].pricePerBale;
    }
  }
  if (mode === "per_kg") {
    if (correction.unitPrice != null) {
      const supplied = toMoney(correction.unitPrice);
      if (line && !supplied.eq(rate))
        refuse("Existing per-kg invoice rates cannot be changed through a REF correction.");
      rate = supplied;
    }
    if (!rate.gt(0)) refuse("Enter the confirmed price per kg.");
    used = toMoney(bale.weightKg).times(rate).toDecimalPlaces(2);
  } else if (mode === "per_bale") {
    if (correction.unitPrice == null && !defaultPrice)
      refuse("Enter the agreed selling price per bale for this new article.");
    used = toMoney(correction.unitPrice ?? defaultPrice).toDecimalPlaces(2);
  } else refuse("Unknown pricing mode.");
  if (used.lt(0) || !toMoney(bale.weightKg).gt(0)) refuse("Invalid price or physical weight.");
  return { used, mode, rate };
}

/** Load the REF onto the invoice (SOLD), or take it off and return it to stock with its history kept. */
export async function moveReferenceTx(
  tx: DbTransaction,
  input: {
    req: Request;
    cid: number;
    oid: number;
    correction: Correction;
    bale: Bale;
    /** The REF's stock location, already verified present by the caller. */
    locationId: number;
    existing: Assignment | undefined;
    article: string;
    name: string;
    nameAr: string | null;
    used: Decimal;
    actor: string;
    reason: string;
  }
): Promise<void> {
  const { req, cid, oid, correction, bale, locationId, existing, article, name, nameAr, used, actor, reason } = input;
  if (correction.action === "add") {
    await tx.insert(customerOrderBales).values({
      orderId: oid,
      baleId: bale.id,
      baleReference: bale.referenceNumber,
      locationId,
      weight: bale.weightKg,
      articleCode: article,
      baleName: name,
      baleNameAr: nameAr,
      priceUsed: used.toFixed(2),
      scannedBy: actor,
    });
    await tx.update(factoryBales).set({ status: "SOLD", updatedAt: new Date() }).where(eq(factoryBales.id, bale.id));
    return;
  }
  // A remove was already refused unless the REF is on this invoice.
  const removed = existing!;
  await tx.insert(customerOrderBalesHistory).values({
    originalId: removed.id,
    orderId: oid,
    baleId: bale.id,
    baleReference: removed.baleReference,
    locationId: removed.locationId,
    weight: removed.weight,
    articleCode: removed.articleCode,
    baleName: removed.baleName,
    baleNameAr: removed.baleNameAr,
    priceUsed: removed.priceUsed,
    scannedBy: removed.scannedBy,
  });
  await tx.delete(customerOrderBales).where(eq(customerOrderBales.id, removed.id));
  await tx.update(factoryBales).set({ status: "IN_STOCK", updatedAt: new Date() }).where(eq(factoryBales.id, bale.id));
  await tx.insert(customerOrderBaleRemovals).values({
    orderId: oid,
    baleId: bale.id,
    referenceNumber: removed.baleReference,
    articleCode: removed.articleCode,
    productName: removed.baleName,
    weightKg: removed.weight,
    removedByUserId: req.session.userId == null ? null : String(req.session.userId),
    removedByUsername: actor,
  });
  await reversePriorityAllocationForDeletedBaleTx(tx, {
    companyId: cid,
    baleId: bale.id,
    detachedOrderId: oid,
    actor,
    actorId: req.session.userId == null ? null : String(req.session.userId),
    reason,
  });
}

/** Rewrite the article's invoice line for its new quantity, weight and value, deleting it when it empties. */
export async function writeArticleLineTx(
  tx: DbTransaction,
  input: {
    oid: number;
    line: Line | undefined;
    article: string;
    name: string;
    nameAr: string | null;
    qty: number;
    weight: Decimal;
    value: Decimal;
    mode: string;
    rate: Decimal;
  }
): Promise<void> {
  const { oid, line, article, name, nameAr, qty, weight, value, mode, rate } = input;
  if (qty === 0 && line) {
    await tx.delete(customerOrderLines).where(eq(customerOrderLines.id, line.id));
    return;
  }
  const amounts = {
    qty,
    totalWeight: weight.toFixed(3),
    weightPerBale: weight.dividedBy(qty).toFixed(3),
    totalPrice: value.toFixed(2),
    pricePerBale: value.dividedBy(qty).toFixed(2),
    pricingMode: mode,
    pricePerKg: mode === "per_kg" ? rate.toFixed(6) : null,
  };
  if (line) await tx.update(customerOrderLines).set(amounts).where(eq(customerOrderLines.id, line.id));
  else
    await tx.insert(customerOrderLines).values({
      orderId: oid,
      articleCode: article,
      baleName: name,
      baleNameAr: nameAr,
      ...amounts,
    });
}

/** Audit the correction: which REF came on or off, why, and the invoice total before and after. */
export async function auditReferenceCorrectionTx(
  tx: DbTransaction,
  input: {
    req: Request;
    cid: number;
    oid: number;
    invoiceNumber: string;
    correction: Correction;
    reference: string;
    reason: string;
    originalTotal: Decimal;
    revisedTotal: Decimal;
  }
): Promise<void> {
  const { req, cid, oid, invoiceNumber, correction, reference, reason, originalTotal, revisedTotal } = input;
  await writeAuditEvent(
    {
      userId: req.session.userId ?? undefined,
      username: req.session.username ?? undefined,
      companyId: cid,
      action: "update",
      tableName: "customer_orders",
      recordId: oid,
      recordIdentifier: "Invoice " + invoiceNumber,
      changes: {
        reference: {
          old: correction.action === "remove" ? reference : null,
          new: correction.action === "add" ? reference : null,
        },
        reason: { old: null, new: reason },
        total: { old: originalTotal.toFixed(2), new: revisedTotal.toFixed(2) },
      },
    },
    tx
  );
}
