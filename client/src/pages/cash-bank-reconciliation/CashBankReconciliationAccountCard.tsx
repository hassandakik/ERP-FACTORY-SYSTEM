// Extracted from ./CashBankReconciliation.tsx
import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { UnifiedAccountPicker } from "@/components/accounts/UnifiedAccountPicker";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import type { UseQueryResult } from "@tanstack/react-query";
import type { Account } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Preview } from "@/pages/cash-bank-reconciliation/CashBankReconciliationTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { cashBankReconciliationCatalog } from "@/i18n/catalog/cash-bank-reconciliation";

export function CashBankReconciliationAccountCard({
  accounts,
  account,
  setAccount,
  setStatementId,
  setSelectedLine,
  setPreview,
}: {
  accounts: UseQueryResult<Account[], Error>;
  account: string;
  setAccount: Dispatch<SetStateAction<string>>;
  setStatementId: Dispatch<SetStateAction<number | null>>;
  setSelectedLine: Dispatch<SetStateAction<number | null>>;
  setPreview: Dispatch<SetStateAction<Preview | null>>;
}) {
  const { t } = useModuleTranslation(cashBankReconciliationCatalog);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("cash-bank-reconciliation.n1ChooseCashBank")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        <Label htmlFor="cash-bank-account">{t("cash-bank-reconciliation.account")}</Label>
        <UnifiedAccountPicker
          id="cash-bank-account"
          options={(accounts.data ?? []).map((a) => ({
            value: a.accountKind + ":" + a.accountId,
            name: a.name,
          }))}
          value={account || ""}
          onChange={(value) => {
            setAccount(value);
            setStatementId(null);
            setSelectedLine(null);
            setPreview(null);
          }}
          placeholder={t("cash-bank-reconciliation.chooseExisting")}
          ariaLabel="Cash or bank account"
          className="h-10 w-full"
          allowClear
        />
        {accounts.isError && (
          <p className="text-sm text-destructive">
            {(accounts.error as Error).message} <ErrorHelpButton />
          </p>
        )}
      </CardContent>
    </Card>
  );
}
