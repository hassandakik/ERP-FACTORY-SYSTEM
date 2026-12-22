import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useInventoryReportPreparationDraft } from "./offlinePreparationDrafts";

export function StockInSalesFilters({
  draft,
  disabled,
  setSaved,
}: {
  draft: ReturnType<typeof useInventoryReportPreparationDraft>["stockInSales"];
  disabled: boolean;
  setSaved: (value: boolean) => void;
}) {
  const [stockInSales, setStockInSales] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <PreparationScopeInput
        draft={draft}
        field="startDate"
        label={t("offline-workspace.offlinePreparationScopeSelector.stockSalesStartDate")}
        className="text-xs"
        type="date"
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="endDate"
        label={t("offline-workspace.offlinePreparationScopeSelector.stockSalesEndDate")}
        className="text-xs"
        type="date"
        disabled={disabled}
        invalidate={setSaved}
      />
      <label className="text-xs">
        {t("offline-workspace.offlinePreparationScopeSelector.stockSalesGrouping")}
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={stockInSales.grouping}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }));
          }}
        >
          <option value="daily">{t("offline-workspace.offlinePreparationScopeSelector.daily")}</option>
          <option value="monthly">{t("offline-workspace.offlinePreparationScopeSelector.monthly")}</option>
          <option value="yearly">{t("offline-workspace.offlinePreparationScopeSelector.yearly")}</option>
        </select>
      </label>
      <PreparationScopeInput
        draft={draft}
        field="locationIds"
        label={t("offline-workspace.offlinePreparationScopeSelector.stockSalesLocationIds")}
        className="text-xs"
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="stockGroupIds"
        label={t("offline-workspace.offlinePreparationScopeSelector.stockSalesStockGroupIds")}
        className="text-xs"
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="search"
        label={t("offline-workspace.offlinePreparationScopeSelector.stockSalesSearch")}
        className="text-xs"
        maxLength={100}
        disabled={disabled}
        invalidate={setSaved}
      />
    </div>
  );
}
