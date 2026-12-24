// Extracted from ./bulk-settlement.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import {
  factorySuppliers,
  factoryContainers,
  factorySupplierPayments,
  factorySupplierFxTransfers,
} from "@shared/schema";
import { eq, and, desc, inArray } from "drizzle-orm";
import { isPayableContainer } from "./_helpers";
import type Decimal from "decimal.js";
import { MoneyDecimal, parseMoneyInput, toMoney } from "../../../../lib/money";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";

export const ZERO = new MoneyDecimal(0);

/** Adds an amount to a per-key running total. */
export function addTo(totals: Map<number, Decimal>, key: number, amount: Decimal) {
  totals.set(key, (totals.get(key) ?? ZERO).plus(amount));
}

export async function parseBulkFxSettlementRequest(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const brokerId = parseId(req.params.brokerId);
  if (brokerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  if (isNaN(brokerId)) return { done: true as const, value: res.status(400).json({ message: "Invalid broker ID" }) };
  const { fromCurrencyCode, totalAmount, fxRateToUsd, date, notes, order = "oldest", dryRun = false } = req.body;
  const hasCurrencyCodeTotalAmount = () => !fromCurrencyCode || !totalAmount || !fxRateToUsd;
  if (hasCurrencyCodeTotalAmount())
    return {
      done: true as const,
      value: res.status(400).json({ message: "fromCurrencyCode, totalAmount, and fxRateToUsd are required" }),
    };

  // Read as parseFloat read them; one that does not parse is refused (it
  // used to pass the "<= 0" check as NaN).
  const total = parseMoneyInput(totalAmount) ?? ZERO;
  const fxRate = parseMoneyInput(fxRateToUsd) ?? ZERO;
  if (total.lessThanOrEqualTo(0) || fxRate.lessThanOrEqualTo(0))
    return {
      done: true as const,
      value: res.status(400).json({ message: "Amount and rate must be greater than zero" }),
    };

  // Verify broker exists
  const [broker] = await db
    .select()
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.id, brokerId), eq(factorySuppliers.companyId, companyId)));
  if (!broker) return { done: true as const, value: res.status(404).json({ message: "Broker not found" }) };

  // Get all active linked suppliers
  const linkedSuppliers = await db
    .select()
    .from(factorySuppliers)
    .where(
      and(
        eq(factorySuppliers.parentId, brokerId),
        eq(factorySuppliers.companyId, companyId),
        eq(factorySuppliers.isActive, true)
      )
    );
  if (linkedSuppliers.length === 0)
    return {
      done: true as const,
      value: res.status(400).json({ message: "No active linked suppliers found for this broker" }),
    };

  const linkedIds = linkedSuppliers.map((s) => s.id);

  // Get all payable containers for linked suppliers in the given currency
  const allContainers = (
    await db
      .select({
        id: factoryContainers.id,
        supplierId: factoryContainers.supplierId,
        status: factoryContainers.status,
        totalKg: factoryContainers.totalKg,
        actualReceivedKg: factoryContainers.actualReceivedKg,
        ratePerKg: factoryContainers.ratePerKg,
        freight: factoryContainers.freight,
        freightCurrencyCode: factoryContainers.freightCurrencyCode,
        currencyCode: factoryContainers.currencyCode,
        commissionAmount: factoryContainers.commissionAmount,
        commissionCurrencyCode: factoryContainers.commissionCurrencyCode,
        createdAt: factoryContainers.createdAt,
        arrivalDate: factoryContainers.arrivalDate,
      })
      .from(factoryContainers)
      .where(
        and(
          eq(factoryContainers.companyId, companyId),
          inArray(factoryContainers.supplierId, linkedIds),
          eq(factoryContainers.currencyCode, fromCurrencyCode)
        )
      )
      .orderBy(order === "newest" ? desc(factoryContainers.createdAt) : factoryContainers.createdAt)
  ).filter(isPayableContainer);

  // Get payments in this currency for linked suppliers
  const allPayments = await db
    .select({
      supplierId: factorySupplierPayments.supplierId,
      amount: factorySupplierPayments.amount,
    })
    .from(factorySupplierPayments)
    .where(
      and(
        eq(factorySupplierPayments.companyId, companyId),
        inArray(factorySupplierPayments.supplierId, linkedIds),
        eq(factorySupplierPayments.currencyCode, fromCurrencyCode)
      )
    );

  // Get existing FX transfers out for linked suppliers in this currency
  const allFxOut = await db
    .select({
      fromSupplierId: factorySupplierFxTransfers.fromSupplierId,
      fromAmount: factorySupplierFxTransfers.fromAmount,
    })
    .from(factorySupplierFxTransfers)
    .where(
      and(
        eq(factorySupplierFxTransfers.companyId, companyId),
        inArray(factorySupplierFxTransfers.fromSupplierId, linkedIds),
        eq(factorySupplierFxTransfers.fromCurrencyCode, fromCurrencyCode)
      )
    );

  // Aggregate payment and FX-out totals per supplier
  const paymentsBySupplier = new Map<number, Decimal>();
  for (const p of allPayments) addTo(paymentsBySupplier, p.supplierId, toMoney(p.amount));

  const fxOutBySupplier = new Map<number, Decimal>();
  for (const f of allFxOut) addTo(fxOutBySupplier, f.fromSupplierId, toMoney(f.fromAmount));
  return {
    done: false as const,
    companyId,
    brokerId,
    fromCurrencyCode,
    date,
    notes,
    order,
    dryRun,
    total,
    fxRate,
    broker,
    linkedSuppliers,
    allContainers,
    paymentsBySupplier,
    fxOutBySupplier,
  };
}
