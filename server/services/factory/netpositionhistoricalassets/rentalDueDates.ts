import { getRentalBillingDay, getRentalPeriodDueDate, rentalBillingTerms } from "../../rental/rentalPeriodService";
import { type HistoricalRow } from "../shared/netPositionRowHistoryReader";
import { defined } from "@shared/defined";

type RentalTermsContract = Parameters<typeof rentalBillingTerms>[0] & { id: number; startDate: string | Date };

/**
 * Contract-id keyed rental due-date lookup that applies each contract's own
 * billing terms (billing policy, opening proration and agreed opening amount).
 */
export function rentalDueDateLookup(contracts: readonly RentalTermsContract[]) {
  const billingTerms = new Map(contracts.map((contract) => [contract.id, rentalBillingTerms(contract)]));
  const billingDays = new Map(
    contracts.map((contract) => [
      contract.id,
      getRentalBillingDay(contract.startDate, contract.id, billingTerms.get(contract.id)),
    ])
  );
  return (contractId: number, year: number, month: number): string => {
    const terms = billingTerms.get(contractId);
    return getRentalPeriodDueDate(
      year,
      month,
      defined(billingDays.get(contractId), `billing day for contract ${contractId}`),
      contractId,
      terms
    );
  };
}

/** Recorded property_contracts history row → the contract fields rent billing needs. */
export function historicalRentContract(r: HistoricalRow) {
  const id = Number(r.id);
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error("HISTORICAL_RENT_CONTRACT_ID_INVALID");
  return {
    id,
    startDate: String(r.start_date).slice(0, 10),
    billingPolicy: typeof r.billing_policy === "string" ? r.billing_policy : null,
    openingProration: typeof r.opening_proration === "string" ? r.opening_proration : null,
    openingAmount: r.opening_amount as string | number | null | undefined,
  };
}
