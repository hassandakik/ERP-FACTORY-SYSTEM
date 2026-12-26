import { Calendar } from "lucide-react";
import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { settingsExportsCatalog } from "@/i18n/catalog/settings-exports";

/** First day of the export. */
function FromDateField({ fromDate, setFromDate }: { fromDate: string; setFromDate: (d: string) => void }) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="daily-export-from" className="text-xs text-muted-foreground">
        {t("settings-exports.fromDate")}
      </Label>
      <div className="relative">
        <Calendar className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="date"
          value={fromDate}
          onChange={(e) => setFromDate(e.target.value)}
          className="ps-9"
          id="daily-export-from"
          data-testid="input-daily-from"
        />
      </div>
    </div>
  );
}

/** The optional date range of a company backup export. */
export function ExportDateRangeFields({
  fromDate,
  setFromDate,
  toDate,
  setToDate,
}: {
  fromDate: string;
  setFromDate: (d: string) => void;
  toDate: string;
  setToDate: (d: string) => void;
}) {
  const { t } = useModuleTranslation(settingsExportsCatalog);
  return (
    <div className="rounded-lg border bg-background p-3 sm:p-4">
      <div className="mb-3">
        <p className="text-sm font-medium">{t("settings-exports.dateRange2")}</p>
        <p className="text-xs text-muted-foreground">{t("settings-exports.leaveBothFieldsBlank")}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <BrowseRangeNavigation
          from={fromDate}
          to={toDate}
          onChange={(from, to) => {
            setFromDate(from);
            setToDate(to);
          }}
          scopeKey="daily-export"
          className="sm:col-span-2"
        >
          <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
            <FromDateField fromDate={fromDate} setFromDate={setFromDate} />
            <div className="space-y-1.5">
              <Label htmlFor="daily-export-to" className="text-xs text-muted-foreground">
                {t("settings-exports.toDate")}
              </Label>
              <div className="relative">
                <Calendar className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="ps-9"
                  id="daily-export-to"
                  data-testid="input-daily-to"
                />
              </div>
            </div>
          </div>
        </BrowseRangeNavigation>
      </div>
      {(fromDate || toDate) && (
        <button
          type="button"
          className="mt-3 text-xs font-medium text-primary hover:underline"
          onClick={() => {
            setFromDate("");
            setToDate("");
          }}
        >
          {t("settings-exports.clearDatesAndUse")}
        </button>
      )}
    </div>
  );
}
