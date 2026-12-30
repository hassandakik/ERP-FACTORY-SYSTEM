import { ChevronRight } from "lucide-react";
import { SURFACE_CLASS } from "@/components/pageLook";
import { LoadingState } from "@/components/ui/page-state";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { dashboardCatalog } from "@/i18n/catalog/dashboard";
import { cn } from "@/lib/utils";
import type { ProfitData } from "../types";
import type { useDashboard } from "../useDashboard";
import { DashboardFinancePanelContent } from "./DashboardFinancePanelContent";

/** The parts of the net position, one list for each side of the sum. */
export function DashboardFinancePanel({ dashboard }: { dashboard: ReturnType<typeof useDashboard> }) {
  const { t } = useModuleTranslation(dashboardCatalog);
  const { appMode, formatAmount, isFactoryMode, isLoading, isError, modePrefix, profitData, setLocation } = dashboard;
  const isProperties = appMode === "properties";
  const path = modePrefix === "" || isProperties ? "net-position-details" : "net-position";
  return (
    <section className={cn("p-5 sm:p-7", SURFACE_CLASS)}>
      <div className="mb-6 flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{t("dashboard.netPositionBreakdown")}</h3>
        <button
          type="button"
          onClick={() => setLocation(`${isProperties ? "/properties" : modePrefix}/${path}`)}
          className="flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          data-testid="button-net-position-detail"
        >
          {t("dashboard.fullBreakdown")}
          <ChevronRight className="h-3.5 w-3.5 rtl:-scale-x-100" />
        </button>
      </div>
      <CurrencyNotes currency={profitData?.currency} />
      {isLoading ? (
        <LoadingState className="h-[200px] min-h-0" />
      ) : isError || !profitData ? (
        <p className="py-8 text-center text-sm text-muted-foreground" role="status">
          {t("dashboard.netPositionUnavailable")}
        </p>
      ) : (
        <DashboardFinancePanelContent
          formatAmount={formatAmount}
          isFactoryMode={isFactoryMode}
          profitData={profitData}
        />
      )}
    </section>
  );
}

function CurrencyNotes({ currency }: { currency: ProfitData["currency"] }) {
  const { t, tNode } = useModuleTranslation(dashboardCatalog);
  if (!currency) return null;
  const balances = Object.entries(currency.nativeDebitByCurrency);
  return (
    <>
      {currency.totalsProvisional && (
        <div
          className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning-soft-foreground"
          role="status"
          data-testid="net-position-currency-warning"
        >
          {tNode("dashboard.netPositionProvisional", {
            count: Number(currency.unresolvedLegacyEntryCount),
            unresolvedLegacyEntryCount: currency.unresolvedLegacyEntryCount,
          })}
        </div>
      )}
      {balances.length > 0 && (
        <div className="mb-6 rounded-xl bg-muted/40 px-4 py-3" data-testid="net-position-currency-summary">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold">{t("dashboard.nativeCurrency")}</span>
            <span className="text-muted-foreground">{currency.rateConvention}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums">
            {balances.map(([code, amount]) => (
              <span key={code}>
                {code} {amount}
              </span>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
