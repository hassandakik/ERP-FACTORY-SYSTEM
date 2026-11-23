// Extracted from ./handleGetFactorySuppliersWithBalancesStep2.ts
import { sumMoney, toMoney } from "../../../../lib/money";
import { factorySuppliers } from "@shared/schema";
import { isPayableContainer, resolveDisplayFx } from "./_helpers";
import { ZERO, handleGetFactorySuppliersWithBalancesStep1 } from "./handleGetFactorySuppliersWithBalancesStep1";

export function computeStatsStep1(
  containers: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactorySuppliersWithBalancesStep1>>, { done: false }>,
    | "allFxTransfers"
    | "allOffloadAdditionalCharges"
    | "allPayments"
    | "configuredFxRates"
    | "containers"
    | "voucherFxUnresolvedSuppliers"
    | "voucherPaidBySupplierCurrency"
    | "voucherPaidBySupplierCurrencyUsd"
  >["containers"],
  s: typeof factorySuppliers.$inferSelect,
  includeOtw: boolean,
  configuredFxRates: Pick<
    Extract<Awaited<ReturnType<typeof handleGetFactorySuppliersWithBalancesStep1>>, { done: false }>,
    | "allFxTransfers"
    | "allOffloadAdditionalCharges"
    | "allPayments"
    | "configuredFxRates"
    | "containers"
    | "voucherFxUnresolvedSuppliers"
    | "voucherPaidBySupplierCurrency"
    | "voucherPaidBySupplierCurrencyUsd"
  >["configuredFxRates"]
) {
  const supplierContainers = containers.filter((c) => c.supplierId === s.id);
  const payableContainers = supplierContainers.filter(
    (c) => isPayableContainer(c) || (includeOtw && (c.status === "PENDING" || c.status === "IN_TRANSIT"))
  );
  const totalContainers = supplierContainers.length;
  const totalKg = sumMoney(supplierContainers.map((c) => c.actualReceivedKg || c.totalKg));
  // Commission accumulates under the supplier, EXCEPT:
  // if this supplier is linked to a broker (has parentId), USD commission flows to the broker.
  const commissionValue = payableContainers.reduce((sum, c) => {
    const commAmt = toMoney(c.commissionAmount);
    if (commAmt.lte(0)) return sum;
    const commCurr = c.commissionCurrencyCode || c.currencyCode || "USD";
    // Linked supplier: USD commission is absorbed by the parent broker — skip here
    if (s.parentId && commCurr === "USD") return sum;
    const commFx = resolveDisplayFx(
      commCurr,
      configuredFxRates[commCurr],
      commCurr === (c.currencyCode || "USD") ? c.fxRateToUsd : undefined,
      commCurr === (c.currencyCode || "USD") ? c.fxRateConfirmed : undefined
    );
    return sum.plus(commCurr === "USD" ? commAmt : commAmt.times(commFx));
  }, ZERO);
  return { supplierContainers, payableContainers, totalContainers, totalKg, commissionValue };
}
