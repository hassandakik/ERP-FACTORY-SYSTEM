import { formatDate } from "@/lib/format";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog, propertyRentalText } from "@/i18n/catalog/property-rental";
import { rentalPeriodRange } from "../rentalPeriodRange";

interface Coverage {
  paidThrough?: string | null;
  nextPaymentDueDate?: string | null;
}

/** The lease's "paid through" and "next payment due" dates; nothing when the server did not send them. */
export function RentalPaymentCoverage({ contract }: { contract: Coverage }) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  if (contract.nextPaymentDueDate === undefined) return null;
  return (
    <div
      className="flex flex-wrap gap-x-8 gap-y-2 rounded-md border bg-muted/30 px-3 py-2 text-sm"
      data-testid="rental-payment-coverage"
    >
      <div>
        <div className="text-xs text-muted-foreground">{t("property-rental.paidThrough")}</div>
        <div className="font-semibold text-success-soft-foreground">
          {contract.paidThrough ? formatDate(contract.paidThrough) : "—"}
        </div>
      </div>
      <div>
        <div className="text-xs text-muted-foreground">{t("property-rental.nextPaymentDue")}</div>
        <div className="font-semibold">
          {contract.nextPaymentDueDate ? formatDate(contract.nextPaymentDueDate) : "—"}
        </div>
      </div>
    </div>
  );
}

/** The dates a rental month really covers, under its name. */
export function RentalPeriodDates({ row }: { row: Parameters<typeof rentalPeriodRange>[0] }) {
  const range = rentalPeriodRange(row);
  return range ? <div className="text-xs text-muted-foreground">{range}</div> : null;
}

/** The same two dates as card fields; a unit without them shows its next billing date. */
export function coverageFields(unit: Coverage & { nextBillingDate?: string | null }) {
  const due = unit.nextPaymentDueDate === undefined ? unit.nextBillingDate : unit.nextPaymentDueDate;
  const next = { label: propertyRentalText("property-rental.nextPaymentDue"), value: due ? formatDate(due) : "—" };
  if (!unit.paidThrough) return [next];
  return [next, { label: propertyRentalText("property-rental.paidThrough"), value: formatDate(unit.paidThrough) }];
}
