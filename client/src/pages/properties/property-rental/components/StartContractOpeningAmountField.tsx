/**
 * Agreed opening (first-period) amount for a new lease. Left blank, the
 * server prorates the opening period by calendar days.
 */
import type { Dispatch, SetStateAction } from "react";
import { NumericInput } from "@/components/ui/numeric-input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

export function StartContractOpeningAmountField<T extends { openingAmount: string }>({
  testIdPrefix,
  form,
  setForm,
}: {
  testIdPrefix: string;
  form: T;
  setForm: Dispatch<SetStateAction<T>>;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  return (
    <div>
      <Label htmlFor={`${testIdPrefix}-opening-amount`}>{t("property-rental.agreedOpeningAmount")}</Label>
      <NumericInput
        id={`${testIdPrefix}-opening-amount`}
        min="0"
        step="0.01"
        value={form.openingAmount}
        onChange={(e) => setForm((f) => ({ ...f, openingAmount: e.target.value }))}
        placeholder={t("property-rental.leaveBlankToProrate")}
        data-testid={`input-${testIdPrefix}-opening-amount`}
      />
      <p className="text-xs text-muted-foreground mt-1">{t("property-rental.forCalendarMonthLeases")}</p>
    </div>
  );
}
