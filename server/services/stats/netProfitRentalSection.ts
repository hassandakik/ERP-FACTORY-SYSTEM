import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { maliPositionQuery, withBookedRent, type BookedPosition } from "../rental/maliBookedPosition";
import { and, eq, inArray, isNotNull, notInArray, lte, or, sql } from "drizzle-orm";

import { propertyContracts, propertyMonthlyLedger, propertyPayments, propertyUnits } from "@shared/schema";
import { db } from "../../db";
import {
  calculateErpRentalPositions,
  expectedTenantRentByContract,
  type RentalOutstanding,
} from "../rental/erpRentalPositionMath";
import { linkedTenantContractFilter, ownedTenantShopContractFilter } from "../rental/tenantRentalContractPolicy";
import { getErrorMessage } from "../../lib/httpHandlers";
import { logger } from "../../lib/logger";
import { isRentalRateRequiredError, recordedRentalPaymentRate } from "../rental/rentalPaymentRate";
import { toMoney } from "../../lib/money";
import { getUtcTodayString } from "../rental/rentalPeriodService";

export type { RentalOutstanding } from "../rental/erpRentalPositionMath";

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
 * Report-date FX rates for every unsettled native-currency (non-USD)
 * contract, keyed by contract id.
 */
async function loadNativeRentalRates(
  companyId: number,
  activeContracts: readonly { id: number; currency: string | null }[],
  expectedMap: ReturnType<typeof expectedTenantRentByContract>,
  paidRows: readonly { contractId: number | null; paid: string }[],
  asOf: string,
  currentCfaRate: number
): Promise<Map<number, string>> {
  const paidByContract = new Map(paidRows.map((row) => [row.contractId, toMoney(row.paid)]));
  const ratesByCurrency = new Map<string, Promise<string>>();
  const nativeRates = new Map<number, string>();
  await Promise.all(
    activeContracts.map(async (contract) => {
      const currency = (contract.currency ?? "USD").trim().toUpperCase();
      if (currency === "USD" || (currency === "CFA" && currentCfaRate > 0)) return;
      const paid = paidByContract.get(contract.id) ?? toMoney(0);
      const expected = toMoney(expectedMap.get(contract.id)?.toString() ?? 0);
      // A settled native-currency contract contributes exactly zero. It does
      // not need a report-date rate and must not blank unrelated balances.
      if (paid.eq(expected)) return;
      let rate = ratesByCurrency.get(currency);
      if (!rate) {
        rate = recordedRentalPaymentRate(companyId, currency, asOf);
        ratesByCurrency.set(currency, rate);
      }
      nativeRates.set(contract.id, await rate);
    })
  );
  return nativeRates;
}

async function readBookedRent(companyId: number, asOf: string): Promise<BookedPosition | undefined> {
  if (!companyHasRule(companyId, "mali_booked_rent")) return undefined;
  return (await db.execute<BookedPosition>(maliPositionQuery(asOf))).rows[0];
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
    // A lease can match both policies. Selecting from contracts once counts it once.
    // The left join also keeps linked tenant leases without a matching unit.
    const activeContracts = await db
      .select(tenantRentContractColumns)
      .from(propertyContracts)
      .leftJoin(propertyUnits, eq(propertyUnits.id, propertyContracts.unitId))
      .where(or(ownedTenantShopContractFilter(companyId, "ERP"), linkedTenantContractFilter(companyId)));

    const asOf = toDate ?? businessToday ?? getUtcTodayString();
    const booked = await readBookedRent(companyId, asOf);
    if (activeContracts.length === 0) return withBookedRent(empty, booked);
    const contractIds = activeContracts.map((contract) => contract.id);

    // Count only months whose contractual billing date has arrived, not all
    // months in the current calendar month. This matches the Rentals view.
    const monthlyQuery = db
      .select({
        contractId: propertyMonthlyLedger.contractId,
        year: propertyMonthlyLedger.year,
        month: propertyMonthlyLedger.month,
        expectedAmount: propertyMonthlyLedger.expectedAmount,
      })
      .from(propertyMonthlyLedger)
      .where(
        and(
          inArray(propertyMonthlyLedger.contractId, contractIds),
          booked?.months?.length ? notInArray(propertyMonthlyLedger.id, booked.months) : undefined
        )
      );

    // Payments of linked Properties leases belong to the owning company in
    // property_payments. Filter by the selected contract IDs rather than by
    // payer company_id, and never treat SCHEDULED/VOID as cash already paid.
    const paymentsQuery = db
      .select({
        contractId: propertyPayments.contractId,
        paid: sql<string>`COALESCE(SUM(CAST(${propertyPayments.amount} AS numeric)), 0)`,
      })
      .from(propertyPayments)
      .where(
        and(
          inArray(propertyPayments.contractId, contractIds),
          isNotNull(propertyPayments.ledgerRowId),
          booked?.payments?.length ? notInArray(propertyPayments.id, booked.payments) : undefined,
          sql`${propertyPayments.postingStatus} IN ('POSTED','HISTORICAL')`,
          lte(propertyPayments.paymentDate, asOf)
        )
      )
      .groupBy(propertyPayments.contractId);
    const [monthlyRows, paidRows] = await Promise.all([monthlyQuery, paymentsQuery]);
    const expectedMap = expectedTenantRentByContract(activeContracts, monthlyRows, asOf);
    const nativeRates = await loadNativeRentalRates(
      companyId,
      activeContracts,
      expectedMap,
      paidRows,
      asOf,
      currentCfaRate
    );
    return withBookedRent(
      calculateErpRentalPositions(activeContracts, expectedMap, paidRows, currentCfaRate, {
        nativeRatesByContract: nativeRates,
      }),
      booked
    );
  } catch (rentalError: unknown) {
    // Missing FX for a non-zero rental balance is a data-completeness refusal,
    // not a zero balance. Let the report route return its structured rate error.
    if (companyHasRule(companyId, "mali_booked_rent") || isRentalRateRequiredError(rentalError)) throw rentalError;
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
