import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
// Extracted from ./FactoryNetPositionDetails.tsx
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { RefreshCw, CalendarDays } from "lucide-react";
import { formatDateLabel } from "./utils";
import { useFactoryNetPositionDetailsState } from "./useFactoryNetPositionDetailsState";
import { labelled } from "../shared/factoryA11yProps";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryBooksCatalog } from "@/i18n/catalog/factory-books";

export function FactoryNetPositionDetailsContent({
  companyToday,
  displayAsOf,
  isFetching,
  isToday,
  queryClient,
  refetch,
  setAsOf,
}: Pick<
  ReturnType<typeof useFactoryNetPositionDetailsState>,
  "companyToday" | "displayAsOf" | "isFetching" | "isToday" | "queryClient" | "refetch" | "setAsOf"
>) {
  const { t } = useModuleTranslation(factoryBooksCatalog);
  return (
    <div className="flex items-start justify-between gap-4 flex-wrap">
      <div>
        <PageHeader
          title={t("factory-books.factoryNetPosition")}
          subtitle={
            isToday
              ? t("factory-books.currentFactoryFinancialStandin")
              : t("factory-books.historicalSnapshotAsOf", { displayAsOf: String(formatDateLabel(displayAsOf)) })
          }
        />
      </div>
      <div className="flex items-center gap-2 flex-wrap">
        <BrowseDateNavigation
          value={displayAsOf}
          max={companyToday}
          scopeKey="factory-net-position"
          previousTestId="button-date-prev"
          nextTestId="button-date-next"
          onChange={(date) => setAsOf(date >= companyToday ? "" : date)}
          className="border px-1 py-0.5"
        >
          <div className="flex items-center gap-1.5 px-1">
            <CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />
            <input
              type="date"
              value={displayAsOf}
              max={companyToday}
              onChange={(e) => e.target.value && setAsOf(e.target.value >= companyToday ? "" : e.target.value)}
              className="text-sm bg-transparent border-none outline-hidden cursor-pointer w-[120px]"
              {...labelled(t("factory-books.asOfDate"), "input-as-of-date")}
            />
          </div>
        </BrowseDateNavigation>
        {!isToday && (
          <Button variant="outline" size="sm" onClick={() => setAsOf("")} data-testid="button-date-today">
            {t("factory-books.today")}
          </Button>
        )}
        <Button
          variant="outline"
          size="default"
          onClick={() => {
            // The payroll breakdown must refresh with its parent total.
            void queryClient.invalidateQueries({ queryKey: ["/api/factory/net-position/payroll-breakdown"] });
            void refetch();
          }}
          disabled={isFetching}
          data-testid="button-refresh"
        >
          <RefreshCw className={`h-4 w-4 me-2 ${isFetching ? "animate-spin" : ""}`} />
          {t("factory-books.refresh")}
        </Button>
      </div>
    </div>
  );
}
