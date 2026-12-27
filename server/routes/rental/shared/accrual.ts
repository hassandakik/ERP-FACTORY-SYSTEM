import { db } from "../../../db";
import { propertyUnits, propertyContracts } from "@shared/schema";
import { eq, and } from "drizzle-orm";
import { type RentAccrualPostingOptions } from "../../../services/rental/shared/accrual-posting";
import { recognizeDeferredLandlordRent } from "./accrualEnsureMonthlyForCompany";
import { loadRentAccrualContext } from "../../../services/rental/shared/accrualContext";
import { rentAccrualPass3 } from "./accrualPass3";
import { rentAccrualPass2 } from "./accrualPass2";
import { rentAccrualPass1 } from "./accrualPass1";
import { isKitweCalendarMonthContract } from "../../../services/rental/rentalPeriodService";
export { ensureMonthlyForCompany } from "./accrualEnsureMonthlyForCompany";

export type { RentAccrualPostingOptions } from "../../../services/rental/shared/accrual-posting";

/**
 * Posts accrual journal vouchers (Dr Rent Expense / Cr Accrued Rent Payable) for
 * all unpaid ERP SHOP ledger rows where:
 *   - accrualVoucherId IS NULL (not yet accrued)
 *   - paidAmount < expectedAmount (still has an outstanding balance)
 *
 * Scoped to ERP module + SHOP unit type only. Safe to call for any contract —
 * it returns 0 immediately if the contract is not an ERP SHOP contract.
 *
 * Returns { accrued, skipped } where accrued = newly-posted rows,
 * skipped = due+unpaid rows that already had an accrual (nothing to do).
 */
export async function postRentAccrualForContract(
  contractId: number,
  shopExpenseAccountName: string
): Promise<{ accrued: number; skipped: number }> {
  // Load contract and verify it is an ERP contract
  const [contract] = await db
    .select()
    .from(propertyContracts)
    .where(and(eq(propertyContracts.id, contractId), eq(propertyContracts.module, "ERP")));
  if (!contract) return { accrued: 0, skipped: 0 };

  // Verify the unit is SHOP type
  const [unit] = await db
    .select({ unitType: propertyUnits.unitType })
    .from(propertyUnits)
    .where(eq(propertyUnits.id, contract.unitId));
  if (!unit || unit.unitType !== "SHOP") return { accrued: 0, skipped: 0 };

  return postRentAccrualForCompany(contract.companyId, shopExpenseAccountName);
}

/**
 * Posts ONE combined accrual journal (Dr Rent Expense / Cr Accrued Rent Payable)
 * for ALL active ERP SHOP contracts of the company that have due, unpaid, unaccrued
 * ledger rows.
 *
 * All rows that are newly accrued point to the same voucher ID so the daybook
 * shows a single journal entry instead of one per unit/month.
 *
 * Returns { accrued: N, skipped: M } where:
 *   accrued = number of ledger rows newly stamped with the combined voucher
 *   skipped = due+unpaid rows already accrued in a prior run
 */
export async function postRentAccrualForCompany(
  companyId: number,
  shopExpenseAccountName: string,
  moduleParam: string = "ERP",
  incomeAccountName: string = "Rental Income",
  asOfDate?: string,
  options: RentAccrualPostingOptions = {}
): Promise<{ accrued: number; skipped: number }> {
  const acx = await loadRentAccrualContext({ asOfDate, companyId, moduleParam });
  const { totals, effectiveAsOf } = acx;
  await runTenantPasses(acx, companyId, shopExpenseAccountName, moduleParam, options);
  if (companyId === 19 && moduleParam === "ERP" && isKitweCalendarMonthContract(52)) {
    const kitwe = await runKitweTenantPasses(effectiveAsOf, shopExpenseAccountName, options);
    totals.accrued += kitwe.accrued;
    totals.alreadyDone += kitwe.skipped;
  }

  // Properties landlord receipts are recognised entirely when cash is received.
  // There is no Deferred Rent Revenue account or later landlord recognition pass.
  // SHOP/shared tenant expense accruals above still run normally in PROPERTIES mode.
  if (moduleParam === "PROPERTIES") {
    return { accrued: totals.accrued, skipped: totals.alreadyDone };
  }

  await recognizeDeferredLandlordRent(companyId, moduleParam, incomeAccountName, effectiveAsOf, options);

  return { accrued: totals.accrued, skipped: totals.alreadyDone };
}

async function runTenantPasses(
  acx: Awaited<ReturnType<typeof loadRentAccrualContext>>,
  companyId: number,
  shopExpenseAccountName: string,
  moduleParam: string,
  options: RentAccrualPostingOptions
) {
  const input = { acx, companyId, shopExpenseAccountName, moduleParam, options };
  await rentAccrualPass1(input);
  await rentAccrualPass2(input);
  await rentAccrualPass3(input);
}

async function runKitweTenantPasses(asOfDate: string, expense: string, options: RentAccrualPostingOptions) {
  const result = { accrued: 0, skipped: 0 };
  for (const kitweContractId of [52, 53] as const) {
    const acx = await loadRentAccrualContext({ asOfDate, companyId: 19, moduleParam: "ERP", kitweContractId });
    if (
      acx.contractIds.length !== 1 ||
      acx.contractIds[0] !== kitweContractId ||
      acx.batchCurrency !== (kitweContractId === 52 ? "ZMW" : "USD")
    ) {
      throw new Error("KITWE_RENT_ACCRUAL_CONTRACT_SCOPE_CHANGED");
    }
    await runTenantPasses(acx, 19, expense, "ERP", options);
    result.accrued += acx.totals.accrued;
    result.skipped += acx.totals.alreadyDone;
  }
  return result;
}

/** Maintenance verification: fixed company, contracts and post-repair date. */
export function postKitweAccrualVerification(asOfDate: string) {
  if (asOfDate !== "2026-12-02" || !isKitweCalendarMonthContract(52)) {
    throw new Error("KITWE_RENT_ACCRUAL_VERIFICATION_SCOPE");
  }
  return runKitweTenantPasses(asOfDate, "Rent Expense - ERP Shops", { trigger: "manual", failOnError: true });
}
