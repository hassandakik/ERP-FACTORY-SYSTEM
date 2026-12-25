// Extracted from ./AccountStatementView.tsx
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Account } from "@/pages/accounts/accountTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { accountsCatalog } from "@/i18n/catalog/accounts";

export function AccountStatementFxCurrencyTabs({
  isEurTab,
  setFxTabChoice,
  selectedAccount,
}: {
  isEurTab: boolean;
  setFxTabChoice: Dispatch<SetStateAction<{ accountId: number; tab: "eur" | "usd" } | null>>;
  selectedAccount: Account;
}) {
  const { t } = useModuleTranslation(accountsCatalog);
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap" data-testid="fx-agent-currency-tabs">
      <TabsList className="w-auto" sticky={false} aria-label={t("accounts.fxTransaction")}>
        <PillTabButton
          selected={isEurTab}
          data-testid="button-fx-eur-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "eur" })}
        >
          {t("accounts.eurNative")}
        </PillTabButton>
        <PillTabButton
          selected={!isEurTab}
          data-testid="button-fx-usd-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "usd" })}
        >
          {t("accounts.usdHistorical")}
        </PillTabButton>
      </TabsList>
      <span className="text-xs text-muted-foreground">
        {isEurTab ? t("accounts.realEurConversions") : t("accounts.originalUsd")}
      </span>
    </div>
  );
}
