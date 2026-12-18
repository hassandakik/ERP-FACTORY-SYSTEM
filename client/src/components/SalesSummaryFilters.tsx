import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useSalesPreparationDraft } from "./offlinePreparationDrafts";

export function SalesSummaryFilters({
  draft,
  disabled,
  setSaved,
}: {
  draft: ReturnType<typeof useSalesPreparationDraft>["salesSummary"];
  disabled: boolean;
  setSaved: (value: boolean) => void;
}) {
  const [salesSummary, setSalesSummary] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      <SalesSummaryTimeFilters draft={draft} disabled={disabled} setSaved={setSaved} />
      <label className="text-xs">
        {t("offline-workspace.offlinePreparationScopeSelector.salesSummaryProfitFilter")}
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={salesSummary.profitFilter}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({
              ...value,
              profitFilter: event.target.value as typeof value.profitFilter,
            }));
          }}
        >
          <option value="all">{t("offline-workspace.offlinePreparationScopeSelector.all")}</option>
          <option value="positive">{t("offline-workspace.offlinePreparationScopeSelector.positiveProfit")}</option>
          <option value="negative">{t("offline-workspace.offlinePreparationScopeSelector.negativeProfit")}</option>
        </select>
      </label>
      <PreparationScopeInput
        draft={draft}
        field="search"
        label={t("offline-workspace.offlinePreparationScopeSelector.salesSummarySearch")}
        className="text-xs"
        maxLength={100}
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="locationIds"
        label={t("offline-workspace.offlinePreparationScopeSelector.salesSummaryLocationIds")}
        className="text-xs"
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="stockGroupIds"
        label={t("offline-workspace.offlinePreparationScopeSelector.salesSummaryStockGroupIds")}
        className="text-xs"
        disabled={disabled}
        invalidate={setSaved}
      />
      <label className="flex items-center gap-2 text-xs">
        <input
          type="checkbox"
          checked={salesSummary.mergeView}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, mergeView: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.mergeCashAndCreditSales")}
      </label>
    </div>
  );
}

function SalesSummaryTimeFilters({
  draft,
  disabled,
  setSaved,
}: {
  draft: ReturnType<typeof useSalesPreparationDraft>["salesSummary"];
  disabled: boolean;
  setSaved: (value: boolean) => void;
}) {
  const [salesSummary, setSalesSummary] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <PreparationScopeInput
        draft={draft}
        field="startDate"
        label={t("offline-workspace.offlinePreparationScopeSelector.salesSummaryStartDate")}
        className="text-xs"
        type="date"
        disabled={disabled}
        invalidate={setSaved}
      />
      <PreparationScopeInput
        draft={draft}
        field="endDate"
        label={t("offline-workspace.offlinePreparationScopeSelector.salesSummaryEndDate")}
        className="text-xs"
        type="date"
        disabled={disabled}
        invalidate={setSaved}
      />
      <label className="text-xs">
        {t("offline-workspace.offlinePreparationScopeSelector.salesSummaryGrouping")}
        <select
          className="block h-10 w-full rounded-md border bg-background px-3"
          value={salesSummary.grouping}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }));
          }}
        >
          <option value="daily">{t("offline-workspace.offlinePreparationScopeSelector.daily")}</option>
          <option value="monthly">{t("offline-workspace.offlinePreparationScopeSelector.monthly")}</option>
          <option value="yearly">{t("offline-workspace.offlinePreparationScopeSelector.yearly")}</option>
        </select>
      </label>
    </>
  );
}
