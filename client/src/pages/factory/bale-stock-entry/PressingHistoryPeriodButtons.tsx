import { Button } from "@/components/ui/button";
import { today, usePressingHistoryReportState } from "./usePressingHistoryReportState";
import { CalendarDays } from "lucide-react";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function PressingHistoryPeriodButtons({
  options,
  update,
}: Pick<ReturnType<typeof usePressingHistoryReportState>, "options" | "update">) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="flex flex-wrap gap-1.5">
      <Button
        size="sm"
        variant="outline"
        className="h-8"
        onClick={() => {
          const day = options.data?.serverToday || today();
          update({ from: day, to: day, fromTime: undefined, toTime: undefined });
        }}
      >
        <CalendarDays className="me-1 h-3.5 w-3.5" />
        {t("factory-production.today")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-8"
        onClick={() => {
          const day = options.data?.serverToday || today();
          update({ from: day.slice(0, 7) + "-01", to: day, fromTime: undefined, toTime: undefined });
        }}
      >
        {t("factory-production.thisMonth")}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="h-8"
        onClick={() => update({ from: undefined, to: undefined, fromTime: undefined, toTime: undefined })}
      >
        {t("factory-production.allTime")}
      </Button>
    </div>
  );
}
