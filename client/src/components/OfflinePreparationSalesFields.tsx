import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useSalesPreparationDraft, usePreparationReadiness } from "./offlinePreparationDrafts";

export function SupplierProfitPreparationFields({
  draft,
  disabled,
}: {
  draft: ReturnType<typeof useSalesPreparationDraft>["supplierProfit"];
  disabled: boolean;
}) {
  const [supplierProfit, setSupplierProfit] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={supplierProfit.enabled}
          disabled={disabled}
          onChange={(event) => setSupplierProfit((value) => ({ ...value, enabled: event.target.checked }))}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactSupplierProfit")}
      </label>
      {supplierProfit.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <PreparationScopeInput
            draft={draft}
            field="supplierId"
            label={t("offline-workspace.offlinePreparationScopeSelector.supplierId")}
            className="text-xs"
            inputMode="numeric"
          />
          <PreparationScopeInput
            draft={draft}
            field="groupId"
            label={t("offline-workspace.offlinePreparationScopeSelector.groupIdOptional")}
            className="text-xs"
            inputMode="numeric"
          />
          <label className="text-xs">
            {t("offline-workspace.offlinePreparationScopeSelector.grouping")}
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              value={supplierProfit.grouping}
              onChange={(event) =>
                setSupplierProfit((value) => ({ ...value, grouping: event.target.value as typeof value.grouping }))
              }
            >
              <option value="daily">{t("offline-workspace.offlinePreparationScopeSelector.daily")}</option>
              <option value="monthly">{t("offline-workspace.offlinePreparationScopeSelector.monthly")}</option>
              <option value="yearly">{t("offline-workspace.offlinePreparationScopeSelector.yearly")}</option>
            </select>
          </label>
          <PreparationScopeInput
            draft={draft}
            field="startDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.supplierProfitStartDate")}
            className="text-xs"
            type="date"
          />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.supplierProfitEndDate")}
            className="text-xs"
            type="date"
          />
        </div>
      )}
    </>
  );
}

export function SalesComparisonPreparationFields({
  draft,
  disabled,
}: {
  draft: ReturnType<typeof useSalesPreparationDraft>["salesComparison"];
  disabled: boolean;
}) {
  const [salesComparison, setSalesComparison] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesComparison.enabled}
          disabled={disabled}
          onChange={(event) => setSalesComparison((value) => ({ ...value, enabled: event.target.checked }))}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactSalesComparison")}
      </label>
      {salesComparison.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <PreparationScopeInput
            draft={draft}
            field="companyCodes"
            label={t("offline-workspace.offlinePreparationScopeSelector.companyCodesCommaSeparated")}
            className="text-xs"
          />
          <PreparationScopeInput
            draft={draft}
            field="startDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.comparisonStartDate")}
            className="text-xs"
            type="date"
          />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.comparisonEndDate")}
            className="text-xs"
            type="date"
          />
        </div>
      )}
    </>
  );
}

export function SalesSummaryPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useSalesPreparationDraft>["salesSummary"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [salesSummary, setSalesSummary] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesSummary.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesSummary((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactSalesSummary")}
      </label>
      {salesSummary.enabled && <SalesSummaryFilters draft={draft} disabled={disabled} setSaved={setSaved} />}
      {singleCaptureReady.includes("salesSummary") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.salesSummaryReady")}
        </p>
      ) : null}
    </>
  );
}

export function SalesPreparationFields({
  model,
  disabled,
  readiness,
  setSaved,
}: {
  model: ReturnType<typeof useSalesPreparationDraft>;
  disabled: boolean;
  readiness: ReturnType<typeof usePreparationReadiness>;
  setSaved: (value: boolean) => void;
}) {
  return (
    <>
      <SupplierProfitPreparationFields draft={model.supplierProfit} disabled={disabled} />
      <SalesComparisonPreparationFields draft={model.salesComparison} disabled={disabled} />
      <SalesSummaryPreparationFields
        draft={model.salesSummary}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
    </>
  );
}

function SalesSummaryFilters({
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
