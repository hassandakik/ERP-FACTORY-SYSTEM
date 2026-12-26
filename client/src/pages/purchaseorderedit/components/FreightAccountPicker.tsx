import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { purchaseordereditCatalog } from "@/i18n/catalog/purchaseorderedit";

/** Freight posting account choice; codes and account types remain internal. */
export function FreightAccountPicker({
  value,
  onValueChange,
  accounts,
}: {
  value: string;
  onValueChange: (value: string) => void;
  accounts: Array<{ id: number; name: string }>;
}) {
  const { t } = useModuleTranslation(purchaseordereditCatalog);
  return (
    <UnifiedAccountPicker
      options={accounts.map((account) => ({ value: String(account.id), name: account.name }))}
      value={value}
      onChange={onValueChange}
      placeholder={t("purchaseorderedit.selectAccount")}
      testId="button-freight-account"
    />
  );
}
