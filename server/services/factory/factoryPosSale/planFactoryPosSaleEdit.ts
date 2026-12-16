// Extracted from ./factoryPosSaleUpdate.ts
import type { Request } from "express";
import { db } from "../../../db";
import { factoryPosSales } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { FactoryPosSaleRefusalError } from "../../accounting/factoryPosReceipt";
import { factoryPosSaleRateOrThrow, refusedSaleBodyId, saleAmounts } from "./factoryPosSaleAmounts";
import { refuseSale, type FactoryPosSaleBody } from "./factoryPosSaleCreate";

export interface FactoryPosSaleEditRequest {
  /** The session's factory company (or current company). */
  companyId: number | undefined;
  saleId: number;
  body: FactoryPosSaleBody;
  /** Whose locations the sale may name. */
  session: Pick<Request["session"], "factoryCompanyId" | "currentCompanyId">;
}

/** The sale being edited and the edit's fields; refuses a missing, voided or REF SAC sale. */
export async function loadEditableFactoryPosSale({ companyId, saleId, body }: FactoryPosSaleEditRequest) {
  if (!companyId) refuseSale("No company selected");
  const [existingSale] = await db
    .select()
    .from(factoryPosSales)
    .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)));
  if (!existingSale) throw new FactoryPosSaleRefusalError(404, "Sale not found");
  if (
    existingSale.hasRefSacs ||
    (Array.isArray(body?.items) &&
      body.items.some((item: { refSacReference?: unknown }) => item.refSacReference !== undefined))
  ) {
    throw new FactoryPosSaleRefusalError(409, "REF SAC sales cannot be edited. Reverse the sale and create a new one.");
  }
  if (existingSale.status === "VOIDED") refuseSale("Cannot edit a voided sale");
  const { locationId, customerName, customerId, notes, txDate, currencyCode, cashAccountId } = body;
  const { paymentType, depositAmount, items, expenses } = body;
  if (!items || !Array.isArray(items) || items.length === 0) refuseSale("At least one item is required");
  return {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    customerId,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    paymentType,
    depositAmount,
    items,
    expenses,
  };
}

/** Every check of an edit, before any write: the sale, its new amounts and the rate. */
export async function planFactoryPosSaleEdit(request: FactoryPosSaleEditRequest) {
  const {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    customerId,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    paymentType,
    depositAmount,
    items,
    expenses,
  } = await loadEditableFactoryPosSale(request);

  const parsedCustomerId = customerId ? parseInt(customerId) : null;
  const amounts = saleAmounts({ paymentType, depositAmount, items, expenses });
  if (!amounts) refuseSale("Invalid amount");
  const { isCredit, depositAmt, lines, totalAmount, expenseRows, posting } = amounts;
  const refused = await refusedSaleBodyId(request.session, companyId, locationId, cashAccountId, expenseRows);
  if (refused) refuseSale(refused);
  const saleDate = String(txDate || existingSale.txDate);
  const rate = await factoryPosSaleRateOrThrow(companyId, {
    customerId: parsedCustomerId,
    cashAccountId,
    currencyCode,
    saleDate,
    posting,
  });

  return {
    companyId,
    saleId,
    existingSale,
    locationId,
    customerName,
    notes,
    txDate,
    currencyCode,
    cashAccountId,
    items,
    parsedCustomerId,
    isCredit,
    depositAmt,
    lines,
    totalAmount,
    expenseRows,
    posting,
    rate,
  };
}
