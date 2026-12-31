import { formatDate } from "@/lib/format";
import { propertyRentalText } from "@/i18n/catalog/property-rental";
import type { Unit } from "./types";

/** When the next rent is due, and how far the rent is paid once any of it is. */
export function paymentCoverageFields(unit: Unit) {
  const nextDue = unit.nextPaymentDueDate === undefined ? unit.nextBillingDate : unit.nextPaymentDueDate;
  return [
    { label: propertyRentalText("property-rental.nextPaymentDue"), value: nextDue ? formatDate(nextDue) : "—" },
    ...(unit.paidThrough
      ? [{ label: propertyRentalText("property-rental.paidThrough"), value: formatDate(unit.paidThrough) }]
      : []),
  ];
}
