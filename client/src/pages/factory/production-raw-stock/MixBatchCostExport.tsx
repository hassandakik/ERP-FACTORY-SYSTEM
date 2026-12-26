import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { BrowseDateNavigation } from "@/components/ui/browse-date-navigation";
import { Button } from "@/components/ui/button";
import { voidAsync } from "@/lib/voidAsync";
import { Loader2, FileSpreadsheet } from "lucide-react";
import { type Dispatch, type SetStateAction } from "react";
import { type MixBatchRow } from "@/pages/factory/production-raw-stock/MixBatchListTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryRawCatalog } from "@/i18n/catalog/factory-raw";

export function MixBatchCostExport({
  exportPeriod,
  setExportPeriod,
  exportMonth,
  setExportMonth,
  handleExportExcel,
  isLoading,
  isExportingExcel,
  mixBatches,
}: {
  exportPeriod: "month" | "all-time";
  setExportPeriod: Dispatch<SetStateAction<"month" | "all-time">>;
  exportMonth: string;
  setExportMonth: Dispatch<SetStateAction<string>>;
  handleExportExcel: () => Promise<void>;
  isLoading: boolean;
  isExportingExcel: boolean;
  mixBatches: MixBatchRow[];
}) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <div className="flex w-full flex-col gap-1.5 sm:w-auto">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Select value={exportPeriod} onValueChange={(v) => setExportPeriod(v as "month" | "all-time")}>
          <SelectTrigger
            aria-label={t("factory-raw.excelCostReportPeriod")}
            className="h-10 min-w-0 rounded-xl text-sm font-semibold shadow-sm"
            data-testid="select-mix-batch-export-period"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="month">{t("factory-raw.selectedMonth")}</SelectItem>
            <SelectItem value="all-time">{t("factory-raw.allTime")}</SelectItem>
          </SelectContent>
        </Select>
        {exportPeriod === "month" && (
          <BrowseDateNavigation
            value={exportMonth}
            onChange={setExportMonth}
            scopeKey="mix-batch-export"
            unit="month"
            primary={false}
          >
            <input
              type="month"
              value={exportMonth}
              onChange={(event) => setExportMonth(event.target.value)}
              aria-label={t("factory-raw.excelDashboardMonth")}
              className="h-10 min-w-0 rounded-xl border border-input bg-background px-3 text-sm font-semibold shadow-sm sm:w-40"
              data-testid="input-mix-batch-export-month"
            />
          </BrowseDateNavigation>
        )}
        <Button
          variant="outline"
          size="sm"
          onClick={voidAsync(handleExportExcel)}
          disabled={
            isLoading || isExportingExcel || mixBatches.length === 0 || (exportPeriod === "month" && !exportMonth)
          }
          className="h-10 gap-2 rounded-xl border-success-soft-border bg-success-soft font-bold text-success-soft-foreground shadow-sm hover:bg-success-soft"
          data-testid="button-export-mix-batch-cost-excel"
        >
          {isExportingExcel ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileSpreadsheet className="h-4 w-4" />}
          {t("factory-raw.exportCostExcel")}
        </Button>
      </div>
      <AllTimeDashboardAllSection exportPeriod={exportPeriod} />
    </div>
  );
}

function AllTimeDashboardAllSection({ exportPeriod }: { exportPeriod: "month" | "all-time" }) {
  const { t } = useModuleTranslation(factoryRawCatalog);
  return (
    <span className="text-[11px] text-muted-foreground">
      {exportPeriod === "all-time" ? t("factory-raw.allTimeDashboardAll") : t("factory-raw.selectedMonthDashboardFull")}
    </span>
  );
}
