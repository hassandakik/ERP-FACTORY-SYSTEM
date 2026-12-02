// Extracted from ./accrual.ts: a stage of postRentAccrualForCompany.
import { db } from "../../../db";
import {
  getUtcTodayString,
  isRentalPeriodDue,
  getRentalBillingDay,
  getRentalPeriodDueDate,
  isKitweCalendarMonthContract,
  rentalBillingTerms,
} from "../../../services/rental/rentalPeriodService";
import { propertyUnits, propertyContracts } from "@shared/schema";
import { eq } from "drizzle-orm";
import {
  linkedTenantContractFilter,
  mergeTenantRentalContracts,
  ownedTenantShopContractFilter,
} from "../../../services/rental/tenantRentalContractPolicy";
import { isFutureHadiLinkedRentMonth, isHadiProtectedRentMonth } from "../../../services/rental/hadiRentLedgerPolicy";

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
  const scopedKitwe = companyId === 19 && moduleParam === "ERP" && isKitweCalendarMonthContract(52);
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
      billingPolicy: propertyContracts.billingPolicy,
      openingProration: propertyContracts.openingProration,
      openingAmount: propertyContracts.openingAmount,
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
          billingPolicy: propertyContracts.billingPolicy,
          openingProration: propertyContracts.openingProration,
          openingAmount: propertyContracts.openingAmount,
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

  // Determine the dominant currency for this batch of contracts (fallback USD).
  const currencyCount = new Map<string, number>();
  for (const c of allContracts) {
    const cur = c.currency || "USD";
    currencyCount.set(cur, (currencyCount.get(cur) ?? 0) + 1);
  }
  const batchCurrency = currencyCount.size > 0 ? [...currencyCount.entries()].sort((a, b) => b[1] - a[1])[0][0] : "USD";

  const contractIds = allContracts.map((c) => c.id);
  const hadiLinkedContractIds = new Set(
    companyId === 1 && moduleParam === "ERP"
      ? sharedContracts.filter((c) => c.ownerCompanyId === 13 && c.ownerModule === "PROPERTIES").map((c) => c.id)
      : []
  );
  const isFutureLinked = (row: { contractId: number; year: number; month: number }) =>
    isFutureHadiLinkedRentMonth(companyId, moduleParam, hadiLinkedContractIds.has(row.contractId), row.year, row.month);
  const isHistoricalHadiLinked = (row: { contractId: number; year: number; month: number }) =>
    hadiLinkedContractIds.has(row.contractId) && isHadiProtectedRentMonth(companyId, moduleParam, row.year, row.month);

  // Unit name (display label) keyed by unitId
  const unitNameById = new Map(allContracts.map((c) => [c.unitId, c.unitNumber]));

  // Billing day (day-of-month) keyed by contractId
  const contractById = new Map(allContracts.map((c) => [c.id, c]));
  const billingDayByContract = new Map(
    allContracts.map((c) => [c.id, getRentalBillingDay(c.startDate, c.id, rentalBillingTerms(c))])
  );

  const [asY, asM, asD] = effectiveAsOf.split("-").map(Number);
  const curYear = asY;
  const curMonth = asM;
  const curDay = asD;

  // isDue: billing-day-aware using explicit effectiveAsOf (not server-local now())
  const isDue = (row: { year: number; month: number; contractId: number }) => {
    const billingDay = billingDayByContract.get(row.contractId) ?? 1;
    const contract = contractById.get(row.contractId);
    return contract
      ? getRentalPeriodDueDate(
          row.year,
          row.month,
          billingDay,
          row.contractId,
          rentalBillingTerms(contract),
          contract.startDate
        ) <= effectiveAsOf
      : isRentalPeriodDue(row.year, row.month, billingDay, effectiveAsOf, row.contractId);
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
