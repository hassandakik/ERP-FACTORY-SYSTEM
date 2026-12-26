import { useId, type ReactNode } from "react";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Label } from "@/components/ui/label";
import type { CashAccount } from "../types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { propertyRentalCatalog } from "@/i18n/catalog/property-rental";

/** Cash and bank options retain their existing IDs and eligibility rules. */
export function AccountSearchSelect({
  accounts,
  label,
  value,
  onChange,
  placeholder,
  testId,
}: {
  accounts: CashAccount[];
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  testId?: string;
}) {
  const { t } = useModuleTranslation(propertyRentalCatalog);
  const id = useId();
  return (
    <>
      <Label htmlFor={id}>{label}</Label>
      <UnifiedAccountPicker
        id={id}
        options={accounts.map((account) => ({ value: String(account.id), name: account.name }))}
        value={value}
        onChange={onChange}
        placeholder={placeholder ?? t("property-rental.selectAccount")}
        testId={testId}
      />
    </>
  );
}
