import { ErrorText } from "@/components/error-help/ErrorText";
import { PressingHistoryPeriodButtons } from "./PressingHistoryPeriodButtons";
import { PressingHistoryDateRange } from "./PressingHistoryDateRange";
// Extracted from ./PressingHistoryReport.tsx to keep that module under the source-size cap.
import { SlidersHorizontal } from "lucide-react";
import { Input } from "@/components/ui/input";
import { MobileFilters } from "@/components/ui/mobile-filters";
import type { PressingReportFilters } from "@shared/pressingReportContracts";
import { countText, kgText, usePressingHistoryReportState } from "./usePressingHistoryReportState";
import { SelectContent, SelectItem, SelectTrigger, SelectValue, Select } from "@/components/ui/select";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export function PressingHistoryReportPressingReportFilters({
  navigationActive = true,
  canSeeEveryone,
  filters,
  invalidDates,
  operators,
  options,
  search,
  setSearch,
  summary,
  update,
  weightOptions,
}: Pick<
  ReturnType<typeof usePressingHistoryReportState>,
  | "canSeeEveryone"
  | "filters"
  | "invalidDates"
  | "operators"
  | "options"
  | "search"
  | "setSearch"
  | "summary"
  | "update"
  | "weightOptions"
> & { navigationActive?: boolean }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const searchField = (
    <label className="space-y-1 text-xs font-medium text-muted-foreground">
      {t("factory-production.barcodeArticle")}
      <Input
        aria-label={t("factory-production.pressingBarcodeOrArticle")}
        placeholder={t("factory-production.search")}
        className="h-10 text-foreground"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          update({ search: e.target.value || undefined });
        }}
      />
    </label>
  );
  const activeFilterCount = [
    filters.from || filters.to,
    filters.userId,
    filters.weightKg !== undefined,
    filters.status !== "active",
  ].filter(Boolean).length;
  return (
    <div className="rounded-xl border bg-card p-3 shadow-sm sm:p-4" data-testid="pressing-report-filters">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <SlidersHorizontal className="h-4 w-4 text-muted-foreground" /> {t("factory-production.historyFilters")}
        </div>
        <PressingHistoryPeriodButtons options={options} update={update} />
      </div>
      <p className="mb-3 text-xs text-muted-foreground">{t("factory-production.theseFiltersApplyTo")}</p>
      <MobileFilters
        label={t("factory-production.historyFilters")}
        primary={searchField}
        activeCount={activeFilterCount}
        data-testid="pressing-report-mobile-filters"
      >
        {(layout) => (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <PressingHistoryDateRange filters={filters} update={update} navigationActive={navigationActive} />
            {canSeeEveryone && (
              <label className="space-y-1 text-xs font-medium text-muted-foreground">
                {t("factory-production.worker")}
                <Select
                  value={filters.userId || "__all__"}
                  onValueChange={(v) => update({ userId: v === "__all__" ? undefined : v || undefined })}
                >
                  <SelectTrigger
                    aria-label={t("factory-production.pressingUserFilter")}
                    className="h-10 w-full text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__all__">{t("factory-production.allUsers")}</SelectItem>
                    {operators.map((operator) => (
                      <SelectItem key={operator.userId} value={String(operator.userId)}>
                        {operator.displayName?.trim() || t("factory-production.displayNameNotSet")}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </label>
            )}
            <label className="space-y-1 text-xs font-medium text-muted-foreground">
              {t("factory-production.itemWeight")}
              <Select
                value={filters.weightKg === undefined ? "__all__" : String(filters.weightKg)}
                onValueChange={(v) => update({ weightKg: v !== "__all__" ? Number(v) : undefined })}
              >
                <SelectTrigger
                  aria-label={t("factory-production.pressingKgFilter")}
                  className="h-10 w-full text-foreground"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all__">{t("factory-production.allKg")}</SelectItem>
                  {weightOptions.map((kg) => (
                    <SelectItem key={kg} value={String(Number(kg))}>
                      {kgText(kg)} KG
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
            {layout === "inline" && searchField}
            {canSeeEveryone && (
              <label className="space-y-1 text-xs font-medium text-muted-foreground">
                {t("factory-production.status")}
                <Select
                  value={filters.status}
                  onValueChange={(v) => update({ status: v as PressingReportFilters["status"] })}
                >
                  <SelectTrigger
                    aria-label={t("factory-production.pressingConfirmationStatus")}
                    className="h-10 w-full text-foreground"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="active">{t("factory-production.confirmed")}</SelectItem>
                    <SelectItem value="voided">{t("factory-production.voided")}</SelectItem>
                    <SelectItem value="all">{t("factory-production.all")}</SelectItem>
                  </SelectContent>
                </Select>
              </label>
            )}
          </div>
        )}
      </MobileFilters>
      {invalidDates && (
        <ErrorText role="alert" className="mt-2 text-sm text-destructive">
          {t("factory-production.fromDateTimeCannot")}
        </ErrorText>
      )}
      {filters.status !== "active" && (
        <p className="mt-2 text-xs text-muted-foreground">{t("factory-production.kpiTotalsCountConfirmed")}</p>
      )}
      {Number(summary?.voidedBales || 0) > 0 && (
        <p className="mt-2 text-xs text-muted-foreground">
          {tNode("factory-production.voidedScansExcludedFrom", { countText: countText(summary?.voidedBales) })}
        </p>
      )}
    </div>
  );
}
