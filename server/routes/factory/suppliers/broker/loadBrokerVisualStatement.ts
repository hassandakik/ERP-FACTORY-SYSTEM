// Extracted from ./visual-statement.ts
import type { Request, Response } from "express";
import { parseId } from "../../../../lib/parseId";
import { db } from "../../../../db";
import { sqlArray } from "../../../../lib/sqlArray";
import {
  factorySuppliers,
  factoryContainers,
  factorySupplierPayments,
  factorySupplierFxTransfers,
} from "@shared/schema";
import { eq, and, sql, inArray, isNull } from "drizzle-orm";
import { toMoney } from "../../../../lib/money";
import { sendNoCompanySelected } from "../../../../lib/noCompanySelected";
import { resolveActiveCompanyId } from "../../../helpers/resolveActiveCompanyId";
import { supplierPaidFreight } from "../../../../services/factory/suppliers/_supplierStatementHelpers";

export async function loadBrokerVisualStatement(req: Request, res: Response) {
  const companyId = resolveActiveCompanyId(req);
  if (!companyId) return { done: true as const, value: sendNoCompanySelected(res) };
  const brokerId = parseId(req.params.id);
  if (brokerId === null) return { done: true as const, value: res.status(400).json({ message: "Invalid id" }) };
  const from: string | undefined = req.query.from as string | undefined;
  const to: string | undefined = req.query.to as string | undefined;

  // Broker + linked suppliers
  const [broker] = await db
    .select()
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.id, brokerId), eq(factorySuppliers.companyId, companyId)));
  if (!broker) return { done: true as const, value: res.status(404).json({ message: "Supplier not found" }) };

  const linked = await db
    .select()
    .from(factorySuppliers)
    .where(and(eq(factorySuppliers.parentId, brokerId), eq(factorySuppliers.companyId, companyId)));
  const allSupplierIds = [broker.id, ...linked.map((s) => s.id)];
  const nameMap: Record<number, string> = {};
  for (const s of [broker, ...linked]) nameMap[s.id] = s.name;
  const nameOf = (supplierId: number | null): string =>
    supplierId != null ? nameMap[supplierId] || "Unknown" : "Unknown";

  // Containers (filtered by arrival date if provided)
  // Drizzle's repeated where() calls replace the predicate, even in dynamic mode.
  // Keep tenant/supplier constraints and both optional date bounds in one clause.
  const containers = await db
    .select()
    .from(factoryContainers)
    .where(
      and(
        eq(factoryContainers.companyId, companyId),
        inArray(factoryContainers.supplierId, allSupplierIds),
        isNull(factoryContainers.deletedAt),
        from ? sql`${factoryContainers.arrivalDate} >= ${from}` : undefined,
        to ? sql`${factoryContainers.arrivalDate} <= ${to}` : undefined
      )
    )
    .orderBy(factoryContainers.arrivalDate, factoryContainers.createdAt);

  // Build container rows
  const containerRows = containers.map((c) => {
    const kg = toMoney(c.actualReceivedKg || c.totalKg || "0");
    const rate = toMoney(c.ratePerKg);
    return {
      id: c.id,
      supplierName: nameOf(c.supplierId),
      containerNumber: c.containerNumber,
      weight: kg.toNumber(),
      ratePerKg: rate.toNumber(),
      goodsAmount: kg.times(rate).toNumber(),
      goodsCurrency: c.currencyCode || "USD",
      freightAmount: supplierPaidFreight(c).toNumber(),
      // Freight with no currency of its own is in the container's currency (as every other reader).
      freightCurrency: c.freightCurrencyCode || c.currencyCode || "USD",
      commissionAmount: toMoney(c.commissionAmount).toNumber(),
      commissionCurrency: c.commissionCurrencyCode || "USD",
      arrivalDate: c.arrivalDate ? String(c.arrivalDate) : null,
      status: c.status,
    };
  });

  // Payments (direct)
  const payments = await db
    .select()
    .from(factorySupplierPayments)
    .where(
      and(
        eq(factorySupplierPayments.companyId, companyId),
        inArray(factorySupplierPayments.supplierId, allSupplierIds),
        from ? sql`${factorySupplierPayments.date} >= ${from}` : undefined,
        to ? sql`${factorySupplierPayments.date} <= ${to}` : undefined
      )
    )
    .orderBy(factorySupplierPayments.date);

  // FX transfers involving any of the suppliers
  const fxTransfers = await db
    .select()
    .from(factorySupplierFxTransfers)
    .where(
      and(
        eq(factorySupplierFxTransfers.companyId, companyId),
        sql`(${factorySupplierFxTransfers.fromSupplierId} = ANY(${sqlArray(allSupplierIds)}) OR ${factorySupplierFxTransfers.toSupplierId} = ANY(${sqlArray(allSupplierIds)}))`,
        from ? sql`${factorySupplierFxTransfers.date} >= ${from}` : undefined,
        to ? sql`${factorySupplierFxTransfers.date} <= ${to}` : undefined
      )
    )
    .orderBy(factorySupplierFxTransfers.date);
  return {
    done: false as const,
    companyId,
    brokerId,
    from,
    to,
    broker,
    linked,
    allSupplierIds,
    nameMap,
    containerRows,
    payments,
    fxTransfers,
  };
}
