import { pinnedDbClient } from "../../../lib/pinnedDbClient";
import { and, eq } from "drizzle-orm";

import { companies, retailPosReturnItems, retailPosReturns, retailPosSaleItems, retailPosSales } from "@shared/schema";
import { db } from "../../../db";
import { lineAmount, moneyString, MoneyDecimal, toMoney } from "../../../lib/money";
import { loadSaleResponse } from "./retailSaleServiceLoadSaleResponse";

type ReturnLine = {
  saleItemId: number;
  quantity: string;
  grossUnitPrice: string;
  unitCost: string;
  restocked: boolean;
};

/**
 * Exact persisted sale/refund facts for one canonical Retail sale.
 *
 * This intentionally excludes customer, operator, notes, tender, images and
 * sack-source identities. Authorization, including cost access, belongs at the
 * caller boundary; this service only produces the bounded accounting history.
 */
export async function loadRetailSaleHistory(companyId: number, saleId: number) {
  const canonical = await loadSaleResponse(companyId, saleId);
  if (!canonical) return null;

  const { header, lines, returned, refundHeaders } = await historyRecords(companyId, saleId);
  if (!header[0]) return null;

  const canonicalLineIds = new Set(canonical.items.map((line) => line.id));
  if (canonicalLineIds.size !== lines.length || lines.some((line) => !canonicalLineIds.has(line.saleItemId))) {
    throw new Error("Retail sale history does not match the canonical sale response");
  }
  const returnsByLine = new Map<number, ReturnLine[]>();
  for (const line of returned) {
    const group = returnsByLine.get(line.saleItemId) ?? [];
    group.push(line);
    returnsByLine.set(line.saleItemId, group);
  }

  const outputLines = lines.map((line) => {
    const returnLines = returnsByLine.get(line.saleItemId) ?? [];
    let returnedQuantity = new MoneyDecimal(0);
    let refundedAmount = new MoneyDecimal(0);
    let returnedCost = new MoneyDecimal(0);
    for (const item of returnLines) {
      returnedQuantity = returnedQuantity.plus(toMoney(item.quantity));
      refundedAmount = refundedAmount.plus(lineAmount(item.quantity, item.grossUnitPrice));
      if (item.restocked) returnedCost = returnedCost.plus(lineAmount(item.quantity, item.unitCost));
    }
    if (!returnedQuantity.eq(toMoney(line.returnedQuantity))) {
      throw new Error("Retail sale returned quantity is inconsistent with return history");
    }
    return {
      saleItemId: line.saleItemId,
      variantId: line.variantId,
      soldQuantity: toMoney(line.quantity).toDecimalPlaces(3).toFixed(3),
      returnedQuantity: returnedQuantity.toDecimalPlaces(3).toFixed(3),
      paidAmount: moneyString(line.lineTotal),
      refundedAmount: moneyString(refundedAmount),
      cost: moneyString(lineAmount(line.quantity, line.unitCost)),
      returnedCost: moneyString(returnedCost),
    };
  });
  const lineRefundTotal = outputLines.reduce(
    (total, line) => total.plus(toMoney(line.refundedAmount)),
    new MoneyDecimal(0)
  );
  const headerRefundTotal = refundHeaders.reduce(
    (total, row) => total.plus(toMoney(row.refundAmount)),
    new MoneyDecimal(0)
  );
  if (!lineRefundTotal.eq(headerRefundTotal.toDecimalPlaces(2))) {
    throw new Error("Retail sale refund totals are inconsistent with return history");
  }

  return {
    companyId,
    saleId: canonical.id,
    locationId: canonical.locationId,
    shiftId: canonical.shiftId,
    currency: header[0].baseCurrency,
    status: canonical.status,
    total: moneyString(header[0].totalAmount),
    refunded: moneyString(lineRefundTotal),
    lines: outputLines,
  };
}

async function historyRecords(companyId: number, saleId: number) {
  const queries = [
    db
      .select({
        totalAmount: retailPosSales.totalAmount,
        baseCurrency: companies.baseCurrency,
      })
      .from(retailPosSales)
      .innerJoin(companies, eq(companies.id, retailPosSales.companyId))
      .where(and(eq(retailPosSales.id, saleId), eq(retailPosSales.companyId, companyId)))
      .limit(1),
    db
      .select({
        saleItemId: retailPosSaleItems.id,
        variantId: retailPosSaleItems.variantId,
        quantity: retailPosSaleItems.quantity,
        returnedQuantity: retailPosSaleItems.returnedQuantity,
        lineTotal: retailPosSaleItems.lineTotal,
        unitCost: retailPosSaleItems.unitCost,
      })
      .from(retailPosSaleItems)
      .where(and(eq(retailPosSaleItems.companyId, companyId), eq(retailPosSaleItems.saleId, saleId)))
      .orderBy(retailPosSaleItems.id),
    db
      .select({
        saleItemId: retailPosReturnItems.saleItemId,
        quantity: retailPosReturnItems.quantity,
        grossUnitPrice: retailPosReturnItems.grossUnitPrice,
        unitCost: retailPosReturnItems.unitCost,
        restocked: retailPosReturnItems.restocked,
      })
      .from(retailPosReturnItems)
      .innerJoin(
        retailPosReturns,
        and(
          eq(retailPosReturns.id, retailPosReturnItems.returnId),
          eq(retailPosReturns.companyId, companyId),
          eq(retailPosReturns.saleId, saleId)
        )
      )
      .where(eq(retailPosReturnItems.companyId, companyId)),
    db
      .select({ refundAmount: retailPosReturns.refundAmount })
      .from(retailPosReturns)
      .where(and(eq(retailPosReturns.companyId, companyId), eq(retailPosReturns.saleId, saleId))),
  ] as const;
  // Drizzle builders are lazy. A pinned transaction must finish each query
  // before starting another on that client. The normal pool can fan out.
  const [header, lines, returned, refundHeaders] = pinnedDbClient()
    ? ([await queries[0], await queries[1], await queries[2], await queries[3]] as const)
    : await Promise.all(queries);
  return { header, lines, returned, refundHeaders };
}
