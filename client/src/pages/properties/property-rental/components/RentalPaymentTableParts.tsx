import { TableTotals } from "@/components/ui/table-totals";
import { propertiesCatalog } from "@/i18n/catalog/properties";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { sumRowsByCurrency } from "@/lib/sumRows";
import { useRentalDisplayMoney } from "../rentalDisplayCurrency";
import type { Payment } from "../types";

export function RentalPaymentTableHead({ dateLabel }: { dateLabel: string }) {
  const { t } = useModuleTranslation(propertiesCatalog);
  return (
    <thead>
      <tr className="text-muted-foreground">
        <th className="text-start px-2 py-1">{dateLabel}</th>
        <th className="text-start px-2 py-1">{t("properties.for")}</th>
        <th className="text-end px-2 py-1">{t("properties.amount")}</th>
        <th className="text-start px-2 py-1">{t("properties.notes")}</th>
      </tr>
    </thead>
  );
}

/** Total of the listed payments; one figure per currency when they differ. */
export function RentalPaymentTotals({ payments }: { payments: readonly Payment[] }) {
  const formatMoney = useRentalDisplayMoney();
  const totals = sumRowsByCurrency(
    payments,
    (payment) => payment.amount,
    (payment) => payment.currency ?? ""
  );
  const text = totals.map(({ currency, total }) => formatMoney(total, currency || undefined)).join(" · ");
  return <TableTotals labelSpan={2} totals={[text]} trailing={1} cellClassName="px-2 py-1" />;
}
