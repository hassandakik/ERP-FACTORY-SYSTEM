import { BrowseRangeNavigation } from "@/components/ui/browse-date-navigation";
import { Input } from "@/components/ui/input";
import { usePressingHistoryReportState } from "./usePressingHistoryReportState";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

type RangeProps = Pick<ReturnType<typeof usePressingHistoryReportState>, "filters" | "update">;

function EndOfRangeInputs({ filters, update }: RangeProps) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <div className="min-w-0 space-y-1">
      <div className="text-xs font-medium text-muted-foreground">
        {t("factory-production.to3")} <span className="font-normal">{t("factory-production.beirutTime")}</span>
      </div>
      <div className="flex min-w-0 gap-1.5">
        <Input
          type="date"
          aria-label={t("factory-production.toDate")}
          className="h-10 min-w-0 flex-[3] text-foreground"
          value={filters.to || ""}
          onChange={(e) =>
            update({ to: e.target.value || undefined, ...(e.target.value ? {} : { toTime: undefined }) })
          }
        />
        <Input
          type="time"
          step={60}
          aria-label={t("factory-production.toTimeBeirut")}
          title={t("factory-production.toHourAndMinute")}
          className="h-10 min-w-0 flex-[2] px-1.5 text-foreground"
          value={filters.toTime || ""}
          disabled={!filters.to}
          onChange={(e) => update({ toTime: e.target.value || undefined })}
        />
      </div>
    </div>
  );
}

export function PressingHistoryDateRange({
  filters,
  update,
  navigationActive,
}: RangeProps & { navigationActive: boolean }) {
  const { t } = useModuleTranslation(factoryProductionCatalog);
  return (
    <BrowseRangeNavigation
      from={filters.from || ""}
      to={filters.to || ""}
      onChange={(from, to) =>
        update({
          from: from || undefined,
          to: to || undefined,
          ...(from ? {} : { fromTime: undefined }),
          ...(to ? {} : { toTime: undefined }),
        })
      }
      scopeKey="pressing-history"
      active={navigationActive}
      className="sm:col-span-2"
      primary={false}
    >
      <div className="grid min-w-0 grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="min-w-0 space-y-1">
          <div className="text-xs font-medium text-muted-foreground">
            {t("factory-production.from")} <span className="font-normal">{t("factory-production.beirutTime")}</span>
          </div>
          <div className="flex min-w-0 gap-1.5">
            <Input
              type="date"
              aria-label={t("factory-production.fromDate")}
              className="h-10 min-w-0 flex-[3] text-foreground"
              value={filters.from || ""}
              onChange={(e) =>
                update({
                  from: e.target.value || undefined,
                  ...(e.target.value ? {} : { fromTime: undefined }),
                })
              }
            />
            <Input
              type="time"
              step={60}
              aria-label={t("factory-production.fromTimeBeirut")}
              title={t("factory-production.fromHourAndMinute")}
              className="h-10 min-w-0 flex-[2] px-1.5 text-foreground"
              value={filters.fromTime || ""}
              disabled={!filters.from}
              onChange={(e) => update({ fromTime: e.target.value || undefined })}
            />
          </div>
        </div>
        <EndOfRangeInputs filters={filters} update={update} />
      </div>
    </BrowseRangeNavigation>
  );
}
