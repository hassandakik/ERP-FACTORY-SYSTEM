// Extracted from ./AccountStatementView.tsx
import { Button } from "@/components/ui/button";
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
      <div
        className="inline-flex rounded-lg border bg-muted/30 p-1 gap-1"
        role="tablist"
        aria-label="FX transaction currency"
      >
        <Button
          type="button"
          size="sm"
          role="tab"
          aria-selected={isEurTab}
          variant={isEurTab ? "default" : "ghost"}
          data-testid="button-fx-eur-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "eur" })}
        >
          EUR · Native
        </Button>
        <Button
          type="button"
          size="sm"
          role="tab"
          aria-selected={!isEurTab}
          variant={!isEurTab ? "default" : "ghost"}
          data-testid="button-fx-usd-tab"
          onClick={() => setFxTabChoice({ accountId: selectedAccount.accountId, tab: "usd" })}
        >
          USD · Historical
        </Button>
      </div>
      <span className="text-xs text-muted-foreground">
        {isEurTab ? "Real EUR conversions and payments" : "Original USD accounting journal"}
      </span>
    </div>
  );
}
