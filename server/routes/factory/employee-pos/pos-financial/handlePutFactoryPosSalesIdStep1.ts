// Extracted from ./sale-write-helpers.ts
import type { Request, Response } from "express";
import { db } from "../../../../db";
import { factoryPosSales } from "@shared/schema";
import { eq, and } from "drizzle-orm";

export async function handlePutFactoryPosSalesIdStep1(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };
  const saleId = parseInt(req.params.id);

  const [existingSale] = await db
    .select()
    .from(factoryPosSales)
    .where(and(eq(factoryPosSales.id, saleId), eq(factoryPosSales.companyId, companyId)));
  if (!existingSale) return { done: true as const, value: res.status(404).json({ message: "Sale not found" }) };
  if (existingSale.status === "VOIDED")
    return { done: true as const, value: res.status(400).json({ message: "Cannot edit a voided sale" }) };

  const {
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
  } = req.body;
  if (!items || !Array.isArray(items) || items.length === 0) {
    return { done: true as const, value: res.status(400).json({ message: "At least one item is required" }) };
  }
  return {
    done: false as const,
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
