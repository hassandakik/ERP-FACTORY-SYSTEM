// Extracted from ./AccountStatementView.tsx
import { PillTabButton, TabsList } from "@/components/ui/tabs";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { Account } from "@/pages/accounts/accountTypes";

export function AccountStatementFxCurrencyTabs({
  isEurTab,
  setFxTabChoice,
  selectedAccount,
}: {
  isEurTab: boolean;
  setFxTabChoice: Dispatch<SetStateAction<{ accountId: number; tab: "eur" | "usd" } | null>>;
  selectedAccount: Account;
}) {
  return (
    <div className="flex items-center justify-between gap-2 flex-wrap" data-testid="fx-agent-currency-tabs">
      <TabsList className="w-auto" sticky={false} aria-label="FX transaction currency">
        <PillTabButton
          selected={isEurTab}
          data-testid="button-fx-eur-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "eur" })}
        >
          EUR · Native
        </PillTabButton>
        <PillTabButton
          selected={!isEurTab}
          data-testid="button-fx-usd-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "usd" })}
        >
          USD · Historical
        </PillTabButton>
      </TabsList>
      <span className="text-xs text-muted-foreground">
        {isEurTab ? "Real EUR conversions and payments" : "Original USD accounting journal"}
      </span>
    </div>
  );
}
