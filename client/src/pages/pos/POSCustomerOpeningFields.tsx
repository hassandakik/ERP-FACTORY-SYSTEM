import type { usePOSCustomersState } from "./usePOSCustomersState";
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { posCatalog } from "@/i18n/catalog/pos";

type FormControlType = ReturnType<typeof usePOSCustomersState>["form"]["control"];

export function POSCustomerOpeningFields({ control }: { control: FormControlType }) {
  const { t } = useModuleTranslation(posCatalog);

  return (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={control}
        name="openingBalance"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("pos.pOSCustomerOpeningFields.openingBalance")}</FormLabel>
            <FormControl>
              <NumericInput
                {...field}
                value={field.value || "0"}
                step="0.01"
                placeholder="0.00"
                data-testid="input-opening-balance"
              />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name="openingBalanceSide"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("pos.pOSCustomerOpeningFields.balanceSide")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value || "Dr"}>
              <FormControl>
                <SelectTrigger data-testid="select-balance-side">
                  <SelectValue placeholder={t("pos.pOSCustomerOpeningFields.selectSide")} />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="Dr">{t("pos.pOSCustomerOpeningFields.drDebit")}</SelectItem>
                <SelectItem value="Cr">{t("pos.pOSCustomerOpeningFields.crCredit")}</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
