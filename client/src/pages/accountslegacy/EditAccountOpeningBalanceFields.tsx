// Extracted from ./EditAccountDialog.tsx
import { FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { NumericInput } from "@/components/ui/numeric-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AccountsLegacyModel } from "./useAccountsLegacyModel";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function EditAccountOpeningBalanceFields({
  editForm,
}: {
  editForm: { model: AccountsLegacyModel }["model"]["editForm"];
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="grid grid-cols-2 gap-4">
      <FormField
        control={editForm.control}
        name="openingBalance"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("accounts.openingBalance")}</FormLabel>
            <FormControl>
              <NumericInput step="0.01" {...field} value={field.value ?? "0"} data-testid="input-alter-balance" />
            </FormControl>
            <FormMessage />
          </FormItem>
        )}
      />
      <FormField
        control={editForm.control}
        name="openingBalanceSide"
        render={({ field }) => (
          <FormItem>
            <FormLabel>{t("accounts.balanceSide")}</FormLabel>
            <Select onValueChange={field.onChange} value={field.value || "Dr"}>
              <FormControl>
                <SelectTrigger data-testid="select-alter-balance-side">
                  <SelectValue placeholder="Dr/Cr" />
                </SelectTrigger>
              </FormControl>
              <SelectContent>
                <SelectItem value="Dr">{t("accounts.drDebit")}</SelectItem>
                <SelectItem value="Cr">{t("accounts.crCredit")}</SelectItem>
              </SelectContent>
            </Select>
            <FormMessage />
          </FormItem>
        )}
      />
    </div>
  );
}
