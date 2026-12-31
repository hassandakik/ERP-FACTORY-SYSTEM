import type { UseFormReturn } from "react-hook-form";
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsSystemCatalog } from "@/i18n/catalog/settings-system";
import type { CompanyFormValues } from "./useCompaniesTabData";

/** The partner the reports name beside prices and profits, in English and French and in Arabic. */
export function PartnerNameFields({ companyForm }: { companyForm: UseFormReturn<CompanyFormValues> }) {
  const { t } = useModuleTranslation(settingsSystemCatalog);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField
        control={companyForm.control}
        name="partnerName"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("settings-system.partnerNameLabel")}</FormLabel>
            <FormControl>
              <Input {...field} value={field.value ?? ""} maxLength={40} data-testid="input-partner-name" />
            </FormControl>
            <FormDescription className="text-xs">{t("settings-system.partnerNameHint")}</FormDescription>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={companyForm.control}
        name="partnerNameAr"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("settings-system.partnerNameArLabel")}</FormLabel>
            <FormControl>
              <Input
                {...field}
                value={field.value ?? ""}
                dir="rtl"
                maxLength={40}
                data-testid="input-partner-name-ar"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
