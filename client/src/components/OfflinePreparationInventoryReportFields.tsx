import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useInventoryReportPreparationDraft, usePreparationReadiness } from "./offlinePreparationDrafts";

export function OpeningStockPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useInventoryReportPreparationDraft>["openingStock"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [openingStock, setOpeningStock] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={openingStock.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setOpeningStock((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveOpeningStockSummaryAndGrouped")}
      </label>
      {openingStock.enabled ? (
        <PreparationScopeInput
          draft={draft}
          field="locationIds"
          label={t("offline-workspace.offlinePreparationScopeSelector.openingStockLocationIds")}
          className="block max-w-xs text-xs font-medium"
          disabled={disabled}
          placeholder={t("offline-workspace.offlinePreparationScopeSelector.blankMeansAllPermittedLocations")}
          invalidate={setSaved}
        />
      ) : null}
      {singleCaptureReady.includes("openingStock") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.openingStockReady")}
        </p>
      ) : null}
    </>
  );
}

export function TransferHistoryPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useInventoryReportPreparationDraft>["transferHistory"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [transferHistory, setTransferHistory] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={transferHistory.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setTransferHistory((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactStockTransferHistory")}
      </label>
      {transferHistory.enabled ? (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="startDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.transferHistoryStartDate")}
            className="text-xs"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.transferHistoryEndDate")}
            className="text-xs"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      ) : null}
      {singleCaptureReady.includes("transferHistory") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.stockTransferHistoryReady")}
        </p>
      ) : null}
    </>
  );
}

export function StockInSalesPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useInventoryReportPreparationDraft>["stockInSales"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [stockInSales, setStockInSales] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockInSales.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockInSales((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactStockSalesSummary")}
      </label>
      {stockInSales.enabled && <StockInSalesFilters draft={draft} disabled={disabled} setSaved={setSaved} />}
      {singleCaptureReady.includes("stockInSales") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.stockSalesReady")}
        </p>
      ) : null}
    </>
  );
}

export function ItemMarketPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useInventoryReportPreparationDraft>["itemMarket"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [itemMarket, setItemMarket] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={itemMarket.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setItemMarket((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactActiveCompanyItemMarket")}
      </label>
      {itemMarket.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="startDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.itemMarketStartDate")}
            className="text-xs"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.itemMarketEndDate")}
            className="text-xs"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="stockGroupNames"
            label={t("offline-workspace.offlinePreparationScopeSelector.itemMarketStockGroupNames")}
            className="text-xs"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="search"
            label={t("offline-workspace.offlinePreparationScopeSelector.itemMarketSearch")}
            className="text-xs"
            maxLength={100}
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("itemMarket") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.itemMarketReady")}
        </p>
      ) : null}
    </>
  );
}

export function InventoryReportPreparationFields({
  model,
  disabled,
  readiness,
  setSaved,
}: {
  model: ReturnType<typeof useInventoryReportPreparationDraft>;
  disabled: boolean;
  readiness: ReturnType<typeof usePreparationReadiness>;
  setSaved: (value: boolean) => void;
}) {
  return (
    <>
      <OpeningStockPreparationFields
        draft={model.openingStock}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <TransferHistoryPreparationFields
        draft={model.transferHistory}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <StockInSalesPreparationFields
        draft={model.stockInSales}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <ItemMarketPreparationFields
        draft={model.itemMarket}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
    </>
  );
}

function StockInSalesFilters({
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
