// Extracted from ./ReportsSectionPanel.tsx
import { analyticsLedgerPath } from "../analyticsLedgerPath";
import { useAppMode } from "@/contexts/AppModeContext";
import { ChevronRight, ChevronDown } from "lucide-react";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { NetProfitStatementData } from "@/pages/analyticslegacy/typesTypes";
import { activationProps } from "@/lib/keyboardActivation";

export function NetProfitPurchaseAccountsRow({
  toggleNetProfitSection,
  expandedNetProfitSections,
  netProfitData,
  formatAmount,
}: {
  toggleNetProfitSection: (section: string) => void;
  expandedNetProfitSections: Set<string>;
  netProfitData: NetProfitStatementData;
  formatAmount: { analytics: AnalyticsLegacyState }["analytics"]["formatAmount"];
}) {
  const appMode = useAppMode();
  return (
    <div>
      <div
        className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
        {...activationProps(() => toggleNetProfitSection("purchaseAccounts"))}
        data-testid="row-purchase-accounts"
      >
        <span className="flex items-center gap-2">
          {expandedNetProfitSections.has("purchaseAccounts") ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
          )}
          Purchase Accounts
          {netProfitData.leftPane.purchaseAccounts.count > 0 && (
            <span className="text-xs text-muted-foreground">({netProfitData.leftPane.purchaseAccounts.count})</span>
          )}
        </span>
        <span className="font-mono">{formatAmount(netProfitData.leftPane.purchaseAccounts.total)}</span>
      </div>
      {expandedNetProfitSections.has("purchaseAccounts") &&
        netProfitData.leftPane.purchaseAccounts.accounts.length > 0 && (
          <div className="bg-muted/30 divide-y">
            {netProfitData.leftPane.purchaseAccounts.accounts
              .filter((acc) => Number(acc.debit) !== 0 || Number(acc.credit) !== 0)
              .map((acc) => (
                <div
                  key={acc.id}
                  className="flex justify-between items-center px-6 py-2 text-sm text-muted-foreground cursor-pointer hover-elevate"
                  {...activationProps(() => window.open(analyticsLedgerPath(appMode, acc.id), "_blank"))}
                  data-testid={`row-purchase-account-${acc.id}`}
                >
                  <span className="flex items-center gap-2">
                    <ChevronRight className="h-3 w-3 rtl:-scale-x-100" />
                    {acc.name}
                  </span>
                  <span className="font-mono">
                    Dr: {formatAmount(acc.debit)} | Cr: {formatAmount(acc.credit)}
                  </span>
                </div>
              ))}
          </div>
        )}
    </div>
  );
}
