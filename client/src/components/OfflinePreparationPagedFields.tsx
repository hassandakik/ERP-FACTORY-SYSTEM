import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { usePagedPreparationDraft, usePreparationReadiness } from "./offlinePreparationDrafts";

export function ScopePreparationFields({
  draft,
  disabled,
  setSaved,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["scope"];
  disabled: boolean;
  setSaved: (value: boolean) => void;
}) {
  const [scope, setScope] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={scope.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setScope((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveDaybookForAnExactDate")}
      </label>
    </>
  );
}

export function InventoryPreparationFields({
  draft,
  disabled,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["inventory"];
  disabled: boolean;
}) {
  const [inventory, setInventory] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={inventory.enabled}
          disabled={disabled}
          onChange={(event) => setInventory((value) => ({ ...value, enabled: event.target.checked }))}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveCompleteInventoryPages")}
      </label>
      {inventory.enabled && (
        <PreparationScopeInput
          draft={draft}
          field="locationId"
          label={t("offline-workspace.offlinePreparationScopeSelector.locationIdBlankMeansAllPermitted")}
          className="text-xs font-medium block max-w-xs"
          inputMode="numeric"
          disabled={disabled}
        />
      )}
    </>
  );
}

export function StockItemsPreparationFields({
  draft,
  disabled,
  stockItemsReady,
  setSaved,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["stockItems"];
  disabled: boolean;
  stockItemsReady: string | null;
  setSaved: (value: boolean) => void;
}) {
  const [stockItems, setStockItems] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockItems.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockItems((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveCompleteStockItemsPages")}
      </label>
      {stockItems.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="search"
            label={t("offline-workspace.offlinePreparationScopeSelector.searchBlankMeansAllItems")}
            className="text-xs font-medium"
            maxLength={100}
            disabled={disabled}
          />
          <label className="text-xs font-medium">
            {t("offline-workspace.offlinePreparationScopeSelector.status")}
            <select
              className="block h-10 w-full rounded-md border bg-background px-3"
              value={stockItems.active}
              disabled={disabled}
              onChange={(event) =>
                setStockItems((value) => ({ ...value, active: event.target.value as typeof value.active }))
              }
            >
              <option value="all">{t("offline-workspace.offlinePreparationScopeSelector.activeAndInactive")}</option>
              <option value="true">{t("offline-workspace.offlinePreparationScopeSelector.activeOnly")}</option>
              <option value="false">{t("offline-workspace.offlinePreparationScopeSelector.inactiveOnly")}</option>
            </select>
          </label>
        </div>
      )}
      {stockItems.enabled && (
        <p className="text-xs text-muted-foreground">{stockItemsReady ?? t("offline-workspace.stockItemsScopeNot")}</p>
      )}
    </>
  );
}

export function SalesDetailPreparationFields({
  draft,
  disabled,
  salesDetailReady,
  setSaved,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["salesDetail"];
  disabled: boolean;
  salesDetailReady: string | null;
  setSaved: (value: boolean) => void;
}) {
  const [salesDetail, setSalesDetail] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={salesDetail.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSalesDetail((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveCompleteSalesDetailPages")}
      </label>
      {salesDetail.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationStartDate draft={draft} disabled={disabled} />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.endDate")}
            className="text-xs font-medium"
            type="date"
            disabled={disabled}
          />
          <PreparationScopeInput
            draft={draft}
            field="locationIds"
            label={t("offline-workspace.offlinePreparationScopeSelector.locationIdsCommaSeparatedBlankMeans")}
            className="text-xs font-medium"
            disabled={disabled}
          />
          <PreparationScopeInput
            draft={draft}
            field="stockGroupIds"
            label={t("offline-workspace.offlinePreparationScopeSelector.stockGroupIdsCommaSeparated")}
            className="text-xs font-medium"
            disabled={disabled}
          />
          <PreparationScopeInput
            draft={draft}
            field="search"
            label={t("offline-workspace.offlinePreparationScopeSelector.search")}
            className="text-xs font-medium"
            maxLength={100}
            disabled={disabled}
          />
        </div>
      )}
      {salesDetail.enabled && (
        <p className="text-xs text-muted-foreground">
          {salesDetailReady ?? t("offline-workspace.salesDetailScopeNot")}
        </p>
      )}
    </>
  );
}

function PreparationStartDate({
  draft,
  disabled,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["salesDetail"];
  disabled: boolean;
}) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <PreparationScopeInput
      draft={draft}
      field="startDate"
      label={t("offline-workspace.offlinePreparationScopeSelector.startDate")}
      className="text-xs font-medium"
      type="date"
      disabled={disabled}
    />
  );
}

export function DaybookTailPreparationFields({
  draft,
  disabled,
  daybookReady,
  setSaved,
}: {
  draft: ReturnType<typeof usePagedPreparationDraft>["scope"];
  disabled: boolean;
  daybookReady: string | null;
  setSaved: (value: boolean) => void;
}) {
  const [scope] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      {scope.enabled && (
        <p className="text-xs text-muted-foreground">
          {daybookReady ?? t("offline-workspace.daybookScopeNotPrepared")}
        </p>
      )}
      {scope.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="startDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.startDate")}
            className="text-xs font-medium"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="endDate"
            label={t("offline-workspace.offlinePreparationScopeSelector.endDate")}
            className="text-xs font-medium"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
    </>
  );
}

export function PagedPreparationFields({
  model,
  disabled,
  readiness,
  setSaved,
}: {
  model: ReturnType<typeof usePagedPreparationDraft>;
  disabled: boolean;
  readiness: ReturnType<typeof usePreparationReadiness>;
  setSaved: (value: boolean) => void;
}) {
  return (
    <>
      <ScopePreparationFields draft={model.scope} disabled={disabled} setSaved={setSaved} />
      <InventoryPreparationFields draft={model.inventory} disabled={disabled} />
      <StockItemsPreparationFields
        draft={model.stockItems}
        disabled={disabled}
        stockItemsReady={readiness.stockItemsReady}
        setSaved={setSaved}
      />
      <SalesDetailPreparationFields
        draft={model.salesDetail}
        disabled={disabled}
        salesDetailReady={readiness.salesDetailReady}
        setSaved={setSaved}
      />
    </>
  );
}
