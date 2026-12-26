import { formatDatePattern } from "@/lib/format/dates";
import { paymentDayKey } from "./rentalReportingPresentation";
import type { RentalModule } from "./rentalModulePolicy";
import { propertiesText } from "@/i18n/catalog/properties";

/** Render the recorded calendar date without interpreting it in the browser's timezone. */
export function rentalPaymentDateLabel(rawDate: string): string {
  const day = paymentDayKey(rawDate);
  if (!day) return rawDate || "—";
  return formatDatePattern(day, "dd MMM yyyy");
}

/** A single presentation policy; server authorization is authoritative. */
export function mayOfferRentalPaymentDelete(
  sourceModule: string | undefined,
  readOnly: boolean | undefined,
  pageModule: "PROPERTIES" | "ERP" | "FACTORY"
): boolean {
  return !readOnly && (pageModule !== "PROPERTIES" || sourceModule === "PROPERTIES");
}

/** Explicitly describe server-side retirement without assuming a transfer exists. */
export function rentalPaymentDeletionImpact(module: RentalModule): string {
  if (module === "PROPERTIES") {
    return propertiesText("properties.itsAssociatedAccountingEntries");
  }
  return propertiesText("properties.itsAssociatedAccountingEntries2");
}
