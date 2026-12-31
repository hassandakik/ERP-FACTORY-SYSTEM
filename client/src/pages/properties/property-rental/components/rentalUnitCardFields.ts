/** The fields of a rental unit's phone card that need a rule of their own. */
import { propertyRentalText } from "@/i18n/catalog/property-rental";
import { guaranteePaid } from "../paidStatus";
import type { useRentalDisplayMoney } from "../rentalDisplayCurrency";
import type { Unit } from "../types";

/** Rent paid ahead. */
export const prepaidCreditField = (
  fmtMoneyCurrency: (amount: string | number | null | undefined, currency?: string | null) => string,
  credit: number,
  currency: string | undefined
) => ({
  label: propertyRentalText("property-rental.prepaidCredit"),
  value: fmtMoneyCurrency(Math.max(credit, 0), currency),
  numeric: true,
});

/** The next unpaid period, or the next billing day when coverage was not read. */
export const nextPaymentDue = (unit: Unit) =>
  unit.nextPaymentDueDate === undefined ? unit.nextBillingDate : unit.nextPaymentDueDate;

export const scheduledField = (label: string, unit: Unit, money: ReturnType<typeof useRentalDisplayMoney>) => ({
  label,
  value: (unit.scheduledAmount ?? 0) > 0 ? money(unit.scheduledAmount, unit.contract?.currency) : "—",
  numeric: true,
});

/** Guarantee held or paid. */
export const guaranteeField = (
  landlordView: boolean,
  contract: NonNullable<Unit["contract"]>,
  guarantee: string | number | undefined,
  fmtMoneyCurrency: (amount: string | number | null | undefined, currency?: string | null) => string,
  currency: string | undefined
) => ({
  label: landlordView
    ? propertyRentalText("property-rental.guaranteeHeld2")
    : propertyRentalText("property-rental.guarantee"),
  value:
    !landlordView && guaranteePaid(contract) && Number(guarantee) === Number(contract.guaranteeAmount)
      ? `Paid · ${fmtMoneyCurrency(guarantee, currency)}`
      : guarantee != null
        ? fmtMoneyCurrency(guarantee, currency)
        : "—",
  numeric: true,
});
