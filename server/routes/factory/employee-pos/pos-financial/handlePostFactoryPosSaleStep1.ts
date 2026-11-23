// Extracted from ./registerPosSaleWriteRoutesPart1.ts
import type { Request, Response } from "express";

export function handlePostFactoryPosSaleStep1(req: Request, res: Response) {
  const companyId = req.session.factoryCompanyId || req.session.currentCompanyId;
  const rawUserId = req.session.userId;
  const userId: number | null = rawUserId && !isNaN(Number(rawUserId)) ? Number(rawUserId) : null;
  if (!companyId) return { done: true as const, value: res.status(400).json({ message: "No company selected" }) };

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

  // Validate item quantities against available stock
  for (const item of items) {
    if (!item.productId && !item.productName)
      return { done: true as const, value: res.status(400).json({ message: "Each item needs a product" }) };
    if (!item.quantity || item.quantity <= 0)
      return { done: true as const, value: res.status(400).json({ message: "Quantity must be positive" }) };
  }
  return {
    done: false as const,
    companyId,
    userId,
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
