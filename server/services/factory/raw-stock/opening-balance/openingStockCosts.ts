import { resolveStoredFxRateOrThrow } from "../../currencyConversion";
import { factorySuppliers, factoryContainers, factoryRawStock } from "@shared/schema";
import { eq, and, sql } from "drizzle-orm";
import { parseMoneyInput, toMoney } from "../../../../lib/money";

export function openingCostUsd(
  current:
    | ({
        costPerKg: typeof factoryRawStock.$inferSelect.costPerKg;
      } & Pick<typeof factoryContainers.$inferSelect, "currencyCode" | "fxRateToUsd" | "fxRateConfirmed">)
    | undefined,
  effectiveCost: number | undefined,
  effectiveCurrency: string | undefined,
  effectiveFx: number | undefined
) {
  const resolvedCost = effectiveCost ?? toMoney(current?.costPerKg).toNumber();
  const resolvedCurrency = effectiveCurrency ?? current?.currencyCode ?? "USD";
  // effectiveFx is the caller's explicit new rate (already validated positive above);
  // otherwise fall back to the stored rate — but only if it's actually resolved, never
  // guessed as 1, since this edit may also be changing the currency to non-USD.
  let resolvedFx: number;
  if (effectiveFx !== undefined) {
    resolvedFx = effectiveFx;
  } else if (resolvedCurrency === "USD") {
    resolvedFx = 1;
  } else {
    resolvedFx = resolveStoredFxRateOrThrow(resolvedCurrency, current?.fxRateToUsd, current?.fxRateConfirmed);
  }
  return resolvedCurrency === "USD" ? toMoney(resolvedCost) : toMoney(resolvedCost).times(resolvedFx);
}

export function parseCommission(commissionAmount: unknown, commissionFxRateToUsd: unknown) {
  const commissionInput = commissionAmount !== undefined ? parseMoneyInput(commissionAmount) : undefined;
  if (commissionInput === null) {
    return { message: "Commission amount must be a number" };
  }
  const commissionFxInput = commissionFxRateToUsd !== undefined ? parseMoneyInput(commissionFxRateToUsd) : undefined;
  if (commissionFxInput === null) {
    return { message: "Commission FX rate must be a number" };
  }

  return { commissionInput, commissionFxInput };
}

export async function resolveSupplier(
  tx: import("../../../../db").DbTransaction,
  companyId: number,
  reqSupplierId: string | undefined,
  supplierName: unknown,
  containerUpdates: Record<string, unknown>
) {
  if (reqSupplierId !== undefined) {
    const [sup] = await tx
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.id, parseInt(reqSupplierId)), eq(factorySuppliers.companyId, companyId)))
      .limit(1);
    if (!sup) throw new Error("Supplier not found");
    containerUpdates.supplierId = sup.id;
  } else if (supplierName !== undefined) {
    const trimmed = String(supplierName).trim();
    const [found] = await tx
      .select({ id: factorySuppliers.id })
      .from(factorySuppliers)
      .where(and(eq(factorySuppliers.companyId, companyId), sql`lower(${factorySuppliers.name}) = lower(${trimmed})`))
      .limit(1);
    if (found) {
      containerUpdates.supplierId = found.id;
    } else {
      const [created] = await tx
        .insert(factorySuppliers)
        .values({ companyId, name: trimmed, isActive: true })
        .returning();
      containerUpdates.supplierId = created.id;
    }
  }
}

export function storedCommission(amount: string | null | undefined) {
  return toMoney(amount ?? 0);
}
