// Extracted from ./CompaniesTabCompaniesTab.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { useCompaniesTabState } from "./useCompaniesTabState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";

export function CompanyTypeField({
  companyForm,
}: {
  companyForm: ReturnType<typeof useCompaniesTabState>["companyForm"];
}) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <FormField
      control={companyForm.control}
      name="companyType"
      render={({ field }) => (
        <FormItem>
          <FormLabel>{t("settings-system.companyType")}</FormLabel>
          <Select
            onValueChange={(value) => {
              field.onChange(value);
              if (value === "properties") companyForm.setValue("parentCompanyId", undefined);
            }}
            value={field.value || "erp"}
          >
            <FormControl>
              <SelectTrigger data-testid="select-company-type">
                <SelectValue placeholder={t("settings-system.selectType")} />
              </SelectTrigger>
            </FormControl>
            <SelectContent>
              <SelectItem value="erp">{t("settings-system.normalErp")}</SelectItem>
              <SelectItem value="retail">{t("settings-system.retailVariantInventory")}</SelectItem>
              <SelectItem value="factory">{t("settings-system.factoryProduction")}</SelectItem>
              <SelectItem value="properties">{t("settings-system.properties")}</SelectItem>
              <SelectItem value="supplier_partner">{t("settings-system.supplierPartner")}</SelectItem>
            </SelectContent>
          </Select>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
