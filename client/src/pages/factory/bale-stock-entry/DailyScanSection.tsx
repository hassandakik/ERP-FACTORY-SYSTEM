// Extracted from ./DailyScan.tsx to keep that module under the source-size cap.
import { CalendarDays, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatNumber } from "@/lib/format";
import { addDays } from "./DailyScanTypes";
import { useDailyScanState } from "./useDailyScanState";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function DailyScanSection({
  handleExport,
  isLoading,
  isToday,
  scanned,
  scannedKg,
  selectedDate,
  setSelectedDate,
  today,
  totalBales,
  totalKg,
}: Pick<
  ReturnType<typeof useDailyScanState>,
  | "handleExport"
  | "isLoading"
  | "isToday"
  | "scanned"
  | "scannedKg"
  | "selectedDate"
  | "setSelectedDate"
  | "today"
  | "totalBales"
  | "totalKg"
>) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <Button
        variant="outline"
        size="icon"
        onClick={() => setSelectedDate(addDays(selectedDate, -1))}
        aria-label={t("factory-production.previousDay")}
        data-testid="button-daily-scan-prev-day"
      >
        <ChevronLeft className="h-4 w-4 rtl:-scale-x-100" />
      </Button>

      <DailyScanDateInput selectedDate={selectedDate} setSelectedDate={setSelectedDate} today={today} />

      <Button
        variant="outline"
        size="icon"
        onClick={() => setSelectedDate(addDays(selectedDate, 1))}
        aria-label={t("factory-production.nextDay")}
        disabled={isToday}
        data-testid="button-daily-scan-next-day"
      >
        <ChevronRight className="h-4 w-4 rtl:-scale-x-100" />
      </Button>

      {!isToday && (
        <Button variant="ghost" size="sm" onClick={() => setSelectedDate(today)} data-testid="button-daily-scan-today">
          {t("factory-production.backToToday")}
        </Button>
      )}

      <div className="ms-auto flex flex-wrap items-center gap-3 max-md:ms-0 max-md:w-full max-md:justify-between">
        {!isLoading && totalBales > 0 && (
          <span className="text-sm text-muted-foreground" data-testid="text-daily-scan-summary">
            {tNode("factory-production.verifiedKg", {
              count: scanned.length,
              totalBales,
              scannedKg: formatNumber(scannedKg),
              totalKg: formatNumber(totalKg),
            })}
          </span>
        )}
        <ExportButton handleExport={handleExport} />
      </div>
    </div>
  );
}

function DailyScanDateInput({
  selectedDate,
  setSelectedDate,
  today,
}: Pick<ReturnType<typeof useDailyScanState>, "selectedDate" | "setSelectedDate" | "today">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex min-h-11 items-center gap-1.5 rounded-lg border bg-card px-3 max-sm:flex-1 sm:min-h-9">
      <CalendarDays className="h-4 w-4 text-muted-foreground" />
      <input
        type="date"
        value={selectedDate}
        max={today}
        aria-label={t("factory-production.productionDate2")}
        onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
        className="bg-transparent min-w-0 text-sm font-medium outline-hidden max-sm:flex-1 max-sm:text-base dark:[color-scheme:dark]"
        data-testid="input-daily-scan-date"
      />
    </div>
  );
}

function ExportButton({ handleExport }: { handleExport: () => Promise<void> }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <Button variant="outline" size="sm" onClick={voidAsync(handleExport)} data-testid="button-daily-scan-export">
      <Download className="h-4 w-4 me-1" />
      {t("factory-production.export")}
    </Button>
  );
}
