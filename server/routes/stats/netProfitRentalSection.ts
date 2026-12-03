import { and, eq, inArray, isNotNull, lte, sql } from "drizzle-orm";

import { propertyContracts, propertyMonthlyLedger, propertyPayments, propertyUnits } from "@shared/schema";
import { db } from "../../db";
import {
  calculateErpRentalPositions,
  expectedTenantRentByContract,
  type RentalOutstanding,
} from "../../services/rental/erpRentalPositionMath";
import {
  linkedTenantContractFilter,
  mergeTenantRentalContracts,
  ownedTenantShopContractFilter,
} from "../../services/rental/tenantRentalContractPolicy";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { isRentalRateRequiredError, recordedRentalPaymentRate } from "../../services/rental/rentalPaymentRate";
import { toMoney } from "../../lib/money";
import { getUtcTodayString } from "../../services/rental/rentalPeriodService";

export type { RentalOutstanding } from "../../services/rental/erpRentalPositionMath";

/** Contract columns needed to bill tenant rent by the contract's own rental terms. */
const tenantRentContractColumns = {
  id: propertyContracts.id,
  currency: propertyContracts.currency,
  startDate: propertyContracts.startDate,
  billingPolicy: propertyContracts.billingPolicy,
  openingProration: propertyContracts.openingProration,
  openingAmount: propertyContracts.openingAmount,
};

/**
 * Report-date FX rates for every unsettled native-currency (non USD/CFA)
 * contract, keyed by contract id.
 */
async function loadNativeRentalRates(
  companyId: number,
  activeContracts: readonly { id: number; currency: string | null }[],
  expectedMap: ReturnType<typeof expectedTenantRentByContract>,
  paidRows: readonly { contractId: number | null; paid: string }[],
  asOf: string
): Promise<Map<number, string>> {
  const paidByContract = new Map(paidRows.map((row) => [row.contractId, toMoney(row.paid)]));
  const nativeRates = new Map<number, string>();
  await Promise.all(
    activeContracts.map(async (contract) => {
      const currency = (contract.currency ?? "USD").trim().toUpperCase();
      if (currency === "USD" || currency === "CFA") return;
      const paid = paidByContract.get(contract.id) ?? toMoney(0);
      const expected = toMoney(expectedMap.get(contract.id)?.toString() ?? 0);
      // A settled native-currency contract contributes exactly zero. It does
      // not need a report-date rate and must not blank unrelated balances.
      if (paid.eq(expected)) return;
      nativeRates.set(contract.id, await recordedRentalPaymentRate(companyId, currency, asOf));
    })
  );
  return nativeRates;
}

/**
 * ERP Net Position uses the same tenant-side contract population as the ERP
 * rent-accrual writer: owned ERP shops PLUS active leases linked to this
 * company from Properties (even when the owner's unit is a warehouse).
 * The owner company's standalone landlord rentals are not ERP liabilities.
 */
export async function computeRentalOutstanding(
  companyId: number,
  toDate: string | null | undefined,
  currentCfaRate: number,
  businessToday?: string
): Promise<RentalOutstanding> {
  const empty: RentalOutstanding = { prepaidRent: 0, rentPayable: 0 };

  try {
    const ownedShops = await db
      .select(tenantRentContractColumns)
      .from(propertyContracts)
      .innerJoin(propertyUnits, eq(propertyUnits.id, propertyContracts.unitId))
      .where(ownedTenantShopContractFilter(companyId, "ERP"));

    const linkedLeases = await db
      .select(tenantRentContractColumns)
      .from(propertyContracts)
      .where(linkedTenantContractFilter(companyId));

    // A contract may be both directly owned and linked; count it only once.
    const activeContracts = mergeTenantRentalContracts(ownedShops, linkedLeases, "last");
    if (activeContracts.length === 0) return empty;

    const asOf = toDate ?? businessToday ?? getUtcTodayString();
    const contractIds = activeContracts.map((contract) => contract.id);

    // Count only months whose contractual billing date has arrived, not all
    // months in the current calendar month. This matches the Rentals view.
    const monthlyRows = await db
      .select({
        contractId: propertyMonthlyLedger.contractId,
        year: propertyMonthlyLedger.year,
        month: propertyMonthlyLedger.month,
        expectedAmount: propertyMonthlyLedger.expectedAmount,
      })
      .from(propertyMonthlyLedger)
      .where(inArray(propertyMonthlyLedger.contractId, contractIds));

    const expectedMap = expectedTenantRentByContract(activeContracts, monthlyRows, asOf);

    // Payments of linked Properties leases belong to the owning company in
    // property_payments. Filter by the selected contract IDs rather than by
    // payer company_id, and never treat SCHEDULED/VOID as cash already paid.
    const paidRows = await db
      .select({
        contractId: propertyPayments.contractId,
        paid: sql<string>`COALESCE(SUM(CAST(${propertyPayments.amount} AS numeric)), 0)`,
      })
      .from(propertyPayments)
      .where(
        and(
          inArray(propertyPayments.contractId, contractIds),
          isNotNull(propertyPayments.ledgerRowId),
          sql`${propertyPayments.postingStatus} IN ('POSTED','HISTORICAL')`,
          lte(propertyPayments.paymentDate, asOf)
        )
      )
      .groupBy(propertyPayments.contractId);
    const nativeRates = await loadNativeRentalRates(companyId, activeContracts, expectedMap, paidRows, asOf);
    return calculateErpRentalPositions(activeContracts, expectedMap, paidRows, currentCfaRate, {
      nativeRatesByContract: nativeRates,
    });
  } catch (rentalError: unknown) {
    // Missing FX for a non-zero rental balance is a data-completeness refusal,
    // not a zero balance. Let the report route return its structured rate error.
    if (isRentalRateRequiredError(rentalError)) throw rentalError;
    logger.warn("[/api/stats/net-profit] Rental section skipped (schema or data error):", {
      module: "accounting",
      action: "net_position_rental_read",
      code: "NET_POSITION_RENTAL_READ_FAILED",
      companyId,
      asOf: toDate ?? businessToday ?? getUtcTodayString(),
      error: getErrorMessage(rentalError),
    });
    return empty;
  }
}
