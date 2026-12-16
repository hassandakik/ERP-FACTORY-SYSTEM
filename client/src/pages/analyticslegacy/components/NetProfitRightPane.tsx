// Extracted from ./ReportsSectionPanel.tsx
import { analyticsLedgerPath } from "../analyticsLedgerPath";
import { ChevronRight, ChevronDown } from "lucide-react";
import type { AnalyticsLegacyState } from "../useAnalyticsLegacy";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { NetProfitStatementData } from "@/pages/analyticslegacy/typesTypes";
import type { AppMode } from "@/lib/factoryApi";
import { activationProps } from "@/lib/keyboardActivation";

export function NetProfitRightPane({
  setActiveSection,
  formatAmount,
  netProfitData,
  appMode,
  navigate,
  toggleNetProfitSection,
  expandedNetProfitSections,
}: {
  setActiveSection: Dispatch<SetStateAction<string>>;
  formatAmount: { analytics: AnalyticsLegacyState }["analytics"]["formatAmount"];
  netProfitData: NetProfitStatementData;
  appMode: AppMode;
  navigate: { analytics: AnalyticsLegacyState }["analytics"]["navigate"];
  toggleNetProfitSection: (section: string) => void;
  expandedNetProfitSections: Set<string>;
}) {
  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="bg-muted/50 p-3 border-b">
        <span className="font-semibold">Particulars</span>
      </div>
      <div className="divide-y">
        {/* Sales Accounts */}
        <div
          className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
          {...activationProps(() => setActiveSection("sales"))}
          data-testid="row-sales-accounts"
        >
          <span className="flex items-center gap-2">
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
            Sales Accounts
          </span>
          <span className="font-mono">{formatAmount(netProfitData.rightPane?.salesAccounts?.total || 0)}</span>
        </div>

        {/* Closing Stock */}
        <div
          className={`flex justify-between items-center p-3 ${appMode !== "factory" ? "cursor-pointer hover-elevate" : ""}`}
          {...activationProps(() => appMode !== "factory" && navigate("/closing-stock-summary"))}
          data-testid="row-closing-stock"
        >
          <span className="flex items-center gap-2">
            <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
            Closing Stock
          </span>
          <span className="font-mono">{formatAmount(netProfitData.rightPane?.closingStock?.value || 0)}</span>
        </div>

        {/* Empty spacer rows to match left pane */}
        <div className="h-10 bg-muted/10"></div>
        <div className="h-10 bg-muted/10"></div>

        {/* Total */}
        <div className="flex justify-between items-center p-3 bg-primary/10 font-semibold border-t-2">
          <span>Total</span>
          <span className="font-mono">{formatAmount(netProfitData.rightPane?.total || 0)}</span>
        </div>

        {/* Separator */}
        <div className="h-4 bg-muted/30"></div>

        {/* Indirect Incomes */}
        <div>
          {(() => {
            const nonZeroIndirectInc = (netProfitData.rightPane?.indirectIncomes?.accounts || []).filter(
              (a) => Number(a.debit) !== 0 || Number(a.credit) !== 0
            );
            return (
              <>
                <div
                  className="flex justify-between items-center p-3 cursor-pointer hover-elevate"
                  {...activationProps(() => toggleNetProfitSection("indirectIncomes"))}
                  data-testid="row-indirect-incomes"
                >
                  <span className="flex items-center gap-2">
                    {expandedNetProfitSections.has("indirectIncomes") ? (
                      <ChevronDown className="h-4 w-4" />
                    ) : (
                      <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
                    )}
                    Indirect Incomes
                    {nonZeroIndirectInc.length > 0 && (
                      <span className="text-xs text-muted-foreground">({nonZeroIndirectInc.length})</span>
                    )}
                  </span>
                  <span className="font-mono">
                    {formatAmount(netProfitData.rightPane?.indirectIncomes?.total || 0)}
                  </span>
                </div>
                {expandedNetProfitSections.has("indirectIncomes") && nonZeroIndirectInc.length > 0 && (
                  <div className="bg-muted/30 divide-y">
                    {nonZeroIndirectInc.map((acc) => (
                      <div
                        key={acc.id}
                        className="flex justify-between items-center px-6 py-2 text-sm text-muted-foreground cursor-pointer hover-elevate"
                        {...activationProps(() => window.open(analyticsLedgerPath(appMode, acc.id), "_blank"))}
                        data-testid={`row-indirect-income-${acc.id}`}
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
              </>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
