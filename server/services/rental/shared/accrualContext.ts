// Extracted from server/services/rental/shared/accrual.ts: a stage of postRentAccrualForCompany.
import { companyHasRule } from "../../company-rules/companyRuleRegistry";
import { db } from "../../../db";
import { getUtcTodayString, isRentalPeriodDue, isKitweCalendarMonthContract } from "../rentalPeriodService";
import { propertyUnits, propertyContracts } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  linkedTenantContractFilter,
  mergeTenantRentalContracts,
  ownedTenantShopContractFilter,
} from "../tenantRentalContractPolicy";
import { contractBillingTermColumns, contractPeriodDueDates } from "./contractPeriodDueDates";
import { isFutureHadiLinkedRentMonth, isHadiProtectedRentMonth } from "../hadiRentLedgerPolicy";

/**
 * The dominant currency of a batch of contracts (a contract without one counts
 * as USD); USD for an empty batch.
 */
export function dominantContractCurrency(contracts: ReadonlyArray<{ currency: string | null }>): string {
  const currencyCount = new Map<string, number>();
  for (const c of contracts) {
    const cur = c.currency || "USD";
    currencyCount.set(cur, (currencyCount.get(cur) ?? 0) + 1);
  }
  return currencyCount.size > 0 ? [...currencyCount.entries()].sort((a, b) => b[1] - a[1])[0][0] : "USD";
}

function usesKitweCalendarRent(companyId: number, moduleParam: string) {
  return companyHasRule(companyId, "kitwe_calendar_rent") && moduleParam === "ERP" && isKitweCalendarMonthContract(52);
}

export async function loadRentAccrualContext({
  asOfDate,
  companyId,
  moduleParam,
  kitweContractId,
}: {
  asOfDate: string | undefined;
  companyId: number;
  moduleParam: string;
  kitweContractId?: 52 | 53;
}) {
  const scopedKitwe = usesKitweCalendarRent(companyId, moduleParam);
  if (kitweContractId && !scopedKitwe) throw new Error("KITWE_RENT_ACCRUAL_VERIFICATION_SCOPE");
  // FIX #4: use explicit asOfDate instead of hidden new Date() so accruals
  //          are reproducible and safe to call from any date context.
  const effectiveAsOf = asOfDate ?? getUtcTodayString();
  // Load all active SHOP contracts owned by this company for the given module
  const shopContracts = await db
    .select({
      id: propertyContracts.id,
      unitId: propertyContracts.unitId,
      unitNumber: propertyUnits.unitNumber,
      startDate: propertyContracts.startDate,
      currency: propertyContracts.currency,
      ...contractBillingTermColumns,
    })
    .from(propertyContracts)
    .innerJoin(propertyUnits, eq(propertyUnits.id, propertyContracts.unitId))
    .where(ownedTenantShopContractFilter(companyId, moduleParam));

  // Also load shared contracts — units rented FROM another company (linkedCompanyId = this company).
  // These always appear in the Shops view regardless of their unit type, so they should
  // be accrued the same way (Dr Rent Expense / Cr Accrued Rent Payable).
  const sharedContracts = kitweContractId
    ? []
    : await db
        .select({
          ownerCompanyId: propertyContracts.companyId,
          ownerModule: propertyContracts.module,
          id: propertyContracts.id,
          unitId: propertyContracts.unitId,
          unitNumber: propertyUnits.unitNumber,
          startDate: propertyContracts.startDate,
          currency: propertyContracts.currency,
          ...contractBillingTermColumns,
        })
        .from(propertyContracts)
        .innerJoin(propertyUnits, eq(propertyUnits.id, propertyContracts.unitId))
        .where(linkedTenantContractFilter(companyId));

  // Deduplicate in case a contract somehow appears in both (shouldn't happen, but be safe)
  const allContracts = mergeTenantRentalContracts(shopContracts, sharedContracts, "first").filter((c) =>
    kitweContractId ? c.id === kitweContractId : !scopedKitwe || !isKitweCalendarMonthContract(c.id)
  );

  // If there are no SHOP/shared contracts, pass 1 and pass 2 will no-op via
  // their own guards (contractIds.length === 0), but pass 3 (landlord deferred)
  // must still run for landlord-only companies outside PROPERTIES mode.

  const batchCurrency = dominantContractCurrency(allContracts);

  const contractIds = allContracts.map((c) => c.id);
  const hadiLinkedContractIds = new Set(
    companyHasRule(companyId, "linked_shop_rent") && moduleParam === "ERP"
      ? sharedContracts.filter((c) => c.ownerCompanyId === 13 && c.ownerModule === "PROPERTIES").map((c) => c.id)
      : []
  );
  const isFutureLinked = (row: { contractId: number; year: number; month: number }) =>
    isFutureHadiLinkedRentMonth(companyId, moduleParam, hadiLinkedContractIds.has(row.contractId), row.year, row.month);
  const isHistoricalHadiLinked = (row: { contractId: number; year: number; month: number }) =>
    hadiLinkedContractIds.has(row.contractId) && isHadiProtectedRentMonth(companyId, moduleParam, row.year, row.month);

  // Unit name (display label) keyed by unitId
  const unitNameById = new Map(allContracts.map((c) => [c.unitId, c.unitNumber]));

  // Due date of a row's period under its contract's billing terms (null: not one of allContracts)
  const contractDueDate = contractPeriodDueDates(allContracts);

  const [asY, asM, asD] = effectiveAsOf.split("-").map(Number);
  const curYear = asY;
  const curMonth = asM;
  const curDay = asD;

  // isDue: billing-day-aware using explicit effectiveAsOf (not server-local now())
  const isDue = (row: { year: number; month: number; contractId: number }) => {
    const dueDate = contractDueDate(row);
    // Without a known contract the billing day defaults to 1.
    return dueDate !== null
      ? dueDate <= effectiveAsOf
      : isRentalPeriodDue(row.year, row.month, 1, effectiveAsOf, row.contractId);
  };

  const totals = { accrued: 0, alreadyDone: 0 };

  return {
    effectiveAsOf,
    kitweContractId,
    batchCurrency,
    contractIds,
    isFutureLinked,
    isHistoricalHadiLinked,
    unitNameById,
    curYear,
    curMonth,
    curDay,
    isDue,
    totals,
  };
}
