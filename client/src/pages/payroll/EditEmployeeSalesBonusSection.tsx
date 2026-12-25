import { BadgeDollarSign } from "lucide-react";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SectionTitle } from "./EditEmployeeSectionTitle";
import type { EditEmployeeDialogProps } from "./EditEmployeeDetailsFields";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { payrollCatalog } from "@/i18n/catalog/payroll";

type SalesBonusProps = Pick<
  EditEmployeeDialogProps,
  "editEmployeeForm" | "otherCompanies" | "selectedCompany" | "pctLocations"
>;

/** Whose sales the bonus reads. Changing it clears the location, which belongs to one company. */
function SalesCompanyField({
  editEmployeeForm,
  otherCompanies,
  selectedCompany,
}: Omit<SalesBonusProps, "pctLocations">) {
  const { t } = useModuleTranslation(payrollCatalog);
  if (otherCompanies.length === 0) {
    return (
      <div className="flex h-10 items-center rounded-md border bg-muted/30 px-3 text-sm text-muted-foreground">
        {selectedCompany?.name || t("payroll.thisCompany")}
      </div>
    );
  }
  return (
    <FormField
      control={editEmployeeForm.control}
      name="salesBonusPctSourceCompanyId"
      render={({ field: sourceCompanyField }) => (
        <Select
          value={sourceCompanyField.value || "__current__"}
          onValueChange={(value) => {
            sourceCompanyField.onChange(value === "__current__" ? "" : value);
            editEmployeeForm.setValue("salesBonusPctLocationId", "");
          }}
        >
          <SelectTrigger
            className="h-10"
            aria-label={t("payroll.company")}
            data-testid="select-edit-bonus-pct-source-company"
          >
            <SelectValue placeholder={selectedCompany?.name || t("payroll.thisCompany")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__current__">{selectedCompany?.name || t("payroll.thisCompany")}</SelectItem>
            {otherCompanies.map((company) => (
              <SelectItem key={company.id} value={String(company.id)}>
                {company.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    />
  );
}

/** Optional percentage of one location's sales. */
export function EditEmployeeSalesBonusSection({
  editEmployeeForm,
  otherCompanies,
  selectedCompany,
  pctLocations,
}: SalesBonusProps) {
  const { t } = useModuleTranslation(payrollCatalog);
  return (
    <section className="rounded-xl border bg-card p-5 shadow-xs">
      <SectionTitle
        icon={BadgeDollarSign}
        title={t("payroll.salesBonus")}
        description={t("payroll.optionalPercentage")}
      />

      <div className="mt-5">
        <FormField
          control={editEmployeeForm.control}
          name="salesBonusPct"
          render={({ field }) => (
            <FormItem>
              <FormLabel>{t("payroll.salesBonusLabel")}</FormLabel>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-[180px_1fr_1fr]">
                <FormControl>
                  <NumericInput
                    min="0"
                    step="0.0001"
                    placeholder="e.g. 0.2"
                    {...field}
                    value={field.value || ""}
                    className="h-10"
                    data-testid="input-edit-sales-bonus-pct"
                  />
                </FormControl>

                <SalesCompanyField
                  editEmployeeForm={editEmployeeForm}
                  otherCompanies={otherCompanies}
                  selectedCompany={selectedCompany}
                />

                <FormField
                  control={editEmployeeForm.control}
                  name="salesBonusPctLocationId"
                  render={({ field: locationField }) => (
                    <Select value={locationField.value || ""} onValueChange={locationField.onChange}>
                      <SelectTrigger
                        className="h-10"
                        aria-label={t("payroll.location")}
                        data-testid="select-edit-bonus-pct-location"
                      >
                        <SelectValue placeholder={t("payroll.selectLocation")} />
                      </SelectTrigger>
                      <SelectContent>
                        {pctLocations.map((location) => (
                          <SelectItem key={location.id} value={String(location.id)}>
                            {location.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </div>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </section>
  );
}
