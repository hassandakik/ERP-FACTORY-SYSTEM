// Extracted from ./allocateRentalPaymentGroup.ts
import { companyHasRule } from "../company-rules/companyRuleRegistry";
import { COMPANY } from "@shared/knownCompanies";
import { type DbTransaction } from "../../db";
import { propertyContracts } from "@shared/schema";
import { HADI_UNLINK_CONTRACT_IDS } from "./hadiRentalUnlinkPolicy";
import { eq, and, sql } from "drizzle-orm";
import { getRentalPeriodDueDate, getRentalPeriodExpectedAmount, type RentalBillingTerms } from "./rentalPeriodService";
import type { RentalContractRef, RentalPaymentGroupOptions } from "./rentalPaymentPostingServiceTypes";

type AllocationPeriod = { year: number; month: number; chunk: string };

/** A payment request may have read the shared lease before an unlink acquired the contract lock. */
export async function assertSharedLeaseStillLinked(
  tx: DbTransaction,
  opts: Pick<RentalPaymentGroupOptions, "isSharedPayment" | "companyId" | "contractCompanyId" | "contract">
): Promise<void> {
  const { isSharedPayment, companyId, contractCompanyId, contract } = opts;
  if (
    isSharedPayment &&
    companyHasRule(companyId, "linked_shop_rent") &&
    contractCompanyId === COMPANY.HASSAN_PROPERTIES &&
    HADI_UNLINK_CONTRACT_IDS.some((id) => id === contract.id)
  ) {
    const [current] = await tx
      .select({ linkedCompanyId: propertyContracts.linkedCompanyId })
      .from(propertyContracts)
      .where(
        and(
          eq(propertyContracts.id, contract.id),
          eq(propertyContracts.companyId, 13),
          eq(propertyContracts.status, "ACTIVE")
        )
      );
    if (current?.linkedCompanyId !== companyId) {
      throw Object.assign(new Error("This rental has been unlinked. Refresh the Shops page before paying."), {
        status: 409,
      });
    }
  }
}

/**
 * Ensure a monthly ledger row exists for every allocated period. Periods
 * already due on the payment date get the period's expected rent; prepaid
 * periods start at zero. An existing non-zero expected amount is kept.
 */
export async function ensureAllocationLedgerRows(
  tx: DbTransaction,
  input: {
    contractCompanyId: number;
    mod: RentalPaymentGroupOptions["module"];
    contract: RentalContractRef;
    allocations: AllocationPeriod[];
    billingDay: number;
    terms: RentalBillingTerms;
    paymentDate: string;
  }
): Promise<void> {
  const { contractCompanyId, mod, contract, billingDay, terms, paymentDate } = input;
  for (const alloc of input.allocations) {
    const allocDueDate = getRentalPeriodDueDate(alloc.year, alloc.month, billingDay, contract.id, terms);
    const allocIsDue = allocDueDate <= paymentDate;
    const expectedForAlloc = allocIsDue
      ? getRentalPeriodExpectedAmount(contract.id, alloc.year, alloc.month, contract.rentalAmount, terms)
      : "0";
    await tx.execute(sql`
      INSERT INTO property_monthly_ledger (
        company_id, module, contract_id, unit_id, year, month, expected_amount, paid_amount
      ) VALUES (
        ${contractCompanyId}, ${contract.module ?? mod}, ${contract.id}, ${contract.unitId},
        ${alloc.year}, ${alloc.month}, ${expectedForAlloc}, 0
      )
      ON CONFLICT (contract_id, year, month)
      DO UPDATE SET
        expected_amount = CASE
          WHEN property_monthly_ledger.expected_amount::numeric = 0
          THEN EXCLUDED.expected_amount
          ELSE property_monthly_ledger.expected_amount
        END
    `);
  }
}
