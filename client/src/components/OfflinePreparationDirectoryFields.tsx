import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useDirectoryPreparationDraft, usePreparationReadiness } from "./offlinePreparationDrafts";

export function SingleCapturePreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDirectoryPreparationDraft>["singleCapture"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [singleCapture, setSingleCapture] = draft;
  const { t, tNode } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      {(
        [
          ["containers", t("offline-workspace.directory.containers")],
          ["accounts", t("offline-workspace.directory.accounts")],
          ["parties", t("offline-workspace.directory.parties")],
          ["posCustomers", t("offline-workspace.directory.posCustomers")],
        ] as const
      ).map(([key, label]) => (
        <label className="flex items-center gap-2 text-sm" key={key}>
          <input
            type="checkbox"
            checked={singleCapture[key]}
            disabled={disabled}
            onChange={(event) => {
              setSaved(false);
              setSingleCapture((value) => ({ ...value, [key]: event.target.checked }));
            }}
          />
          {tNode("offline-workspace.offlinePreparationScopeSelector.save", { label })}
          {singleCaptureReady.includes(key) ? (
            <span className="text-xs text-muted-foreground">
              {t("offline-workspace.offlinePreparationScopeSelector.ready")}
            </span>
          ) : null}
        </label>
      ))}
      <PreparationScopeInput
        draft={draft}
        field="priceListLocationId"
        label={t("offline-workspace.offlinePreparationScopeSelector.priceListLocationIdBlankMeans")}
        className="block text-xs font-medium max-w-xs"
        inputMode="numeric"
        disabled={disabled}
        invalidate={setSaved}
      />
      {singleCaptureReady.includes("priceList") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.priceListReady")}
        </p>
      ) : null}
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={singleCapture.combinedInventory}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setSingleCapture((value) => ({ ...value, combinedInventory: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveCompleteCombinedInventory")}
        {singleCaptureReady.includes("combinedInventory") ? (
          <span className="text-xs text-muted-foreground">
            {t("offline-workspace.offlinePreparationScopeSelector.ready")}
          </span>
        ) : null}
      </label>
    </>
  );
}

export function NetReportsPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDirectoryPreparationDraft>["singleCapture"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <PreparationScopeInput
        draft={draft}
        field="netPositionToDate"
        label={t("offline-workspace.offlinePreparationScopeSelector.netPositionAsOfDateBlank")}
        className="block text-xs font-medium max-w-xs"
        type="date"
        disabled={disabled}
        invalidate={setSaved}
      />
      {singleCaptureReady.includes("netPosition") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.netPositionReady")}
        </p>
      ) : null}
      <div className="grid gap-2 sm:grid-cols-2">
        <PreparationScopeInput
          draft={draft}
          field="netProfitStartDate"
          label={t("offline-workspace.offlinePreparationScopeSelector.netProfitStartDateLeaveBoth")}
          className="block text-xs font-medium"
          type="date"
          disabled={disabled}
          invalidate={setSaved}
        />
        <PreparationScopeInput
          draft={draft}
          field="netProfitEndDate"
          label={t("offline-workspace.offlinePreparationScopeSelector.netProfitEndDate")}
          className="block text-xs font-medium"
          type="date"
          disabled={disabled}
          invalidate={setSaved}
        />
      </div>
      {singleCaptureReady.includes("netProfit") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.netProfitAndAnalyticsStatementReady")}
        </p>
      ) : null}
    </>
  );
}

export function DirectoryPreparationFields({
  model,
  disabled,
  readiness,
  setSaved,
}: {
  model: ReturnType<typeof useDirectoryPreparationDraft>;
  disabled: boolean;
  readiness: ReturnType<typeof usePreparationReadiness>;
  setSaved: (value: boolean) => void;
}) {
  return (
    <>
      <SingleCapturePreparationFields
        draft={model.singleCapture}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <NetReportsPreparationFields
        draft={model.singleCapture}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
    </>
  );
}
