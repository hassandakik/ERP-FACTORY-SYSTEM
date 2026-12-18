import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useDetailPreparationDraft, usePreparationReadiness } from "./offlinePreparationDrafts";

export function StockQueryPagePreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["stockQueryPage"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [stockQueryPage, setStockQueryPage] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={stockQueryPage.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setStockQueryPage((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactStockQueryPage")}
      </label>
      {stockQueryPage.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="page"
            label={t("offline-workspace.offlinePreparationScopeSelector.stockQueryPage")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="search"
            label={t("offline-workspace.offlinePreparationScopeSelector.stockQuerySearch")}
            className="text-xs"
            maxLength={100}
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("stockQueryPage") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.exactStockQueryPageReady")}
        </p>
      ) : null}
    </>
  );
}

export function OffloadSearchPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["offloadSearch"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [offloadSearch, setOffloadSearch] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={offloadSearch.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setOffloadSearch((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactOffloadSearch")}
      </label>
      {offloadSearch.enabled ? (
        <PreparationScopeInput
          draft={draft}
          field="query"
          label={t("offline-workspace.offlinePreparationScopeSelector.offloadSearch")}
          className="block max-w-xs text-xs"
          minLength={2}
          maxLength={100}
          disabled={disabled}
          invalidate={setSaved}
        />
      ) : null}
      {singleCaptureReady.includes("offloadSearch") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.exactOffloadSearchReady")}
        </p>
      ) : null}
    </>
  );
}

export function LocationMovementsPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["locationMovements"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [locationMovements, setLocationMovements] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={locationMovements.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setLocationMovements((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactLocationStockMovementsMonth")}
      </label>
      {locationMovements.enabled && (
        <div className="grid gap-2 sm:grid-cols-4">
          <PreparationScopeInput
            draft={draft}
            field="locationId"
            label={t("offline-workspace.offlinePreparationScopeSelector.movementLocationId")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="stockItemId"
            label={t("offline-workspace.offlinePreparationScopeSelector.movementStockItemId")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="year"
            label={t("offline-workspace.offlinePreparationScopeSelector.movementYear")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="month"
            label={t("offline-workspace.offlinePreparationScopeSelector.movementMonth")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("locationStockMovements") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.locationStockMovementsReady")}
        </p>
      ) : null}
    </>
  );
}

export function LedgerMonthlyPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["ledgerMonthly"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [ledgerMonthly, setLedgerMonthly] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={ledgerMonthly.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setLedgerMonthly((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactAccountMonthlySummary")}
      </label>
      {ledgerMonthly.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="accountId"
            label={t("offline-workspace.offlinePreparationScopeSelector.monthlySummaryAccountId")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="year"
            label={t("offline-workspace.offlinePreparationScopeSelector.calendarYear")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("ledgerMonthly") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.accountMonthlySummaryReady")}
        </p>
      ) : null}
    </>
  );
}

export function LedgerPeriodPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["ledgerPeriod"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [ledgerPeriod, setLedgerPeriod] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={ledgerPeriod.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setLedgerPeriod((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactAccountPeriodSummary")}
      </label>
      {ledgerPeriod.enabled && (
        <div className="grid gap-2 sm:grid-cols-3">
          <PreparationScopeInput
            draft={draft}
            field="accountId"
            label={t("offline-workspace.offlinePreparationScopeSelector.periodSummaryAccountId")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="year"
            label={t("offline-workspace.offlinePreparationScopeSelector.year")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="month"
            label={t("offline-workspace.offlinePreparationScopeSelector.month")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("ledgerPeriod") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.accountPeriodSummaryReady")}
        </p>
      ) : null}
    </>
  );
}

export function PosDaybookPreparationFields({
  draft,
  disabled,
  singleCaptureReady,
  setSaved,
}: {
  draft: ReturnType<typeof useDetailPreparationDraft>["posDaybook"];
  disabled: boolean;
  singleCaptureReady: string[];
  setSaved: (value: boolean) => void;
}) {
  const [posDaybook, setPosDaybook] = draft;
  const { t } = useModuleTranslation(offlineWorkspaceCatalog);
  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={posDaybook.enabled}
          disabled={disabled}
          onChange={(event) => {
            setSaved(false);
            setPosDaybook((value) => ({ ...value, enabled: event.target.checked }));
          }}
        />
        {t("offline-workspace.offlinePreparationScopeSelector.saveExactPosDaybookDay")}
      </label>
      {posDaybook.enabled && (
        <div className="grid gap-2 sm:grid-cols-2">
          <PreparationScopeInput
            draft={draft}
            field="locationId"
            label={t("offline-workspace.offlinePreparationScopeSelector.permittedPosLocationId")}
            className="text-xs"
            inputMode="numeric"
            disabled={disabled}
            invalidate={setSaved}
          />
          <PreparationScopeInput
            draft={draft}
            field="date"
            label={t("offline-workspace.offlinePreparationScopeSelector.posDaybookDate")}
            className="text-xs"
            type="date"
            disabled={disabled}
            invalidate={setSaved}
          />
        </div>
      )}
      {singleCaptureReady.includes("posDaybook") ? (
        <p className="text-xs text-muted-foreground">
          {t("offline-workspace.offlinePreparationScopeSelector.posDaybookReady")}
        </p>
      ) : null}
    </>
  );
}

export function DetailPreparationFields({
  model,
  disabled,
  readiness,
  setSaved,
}: {
  model: ReturnType<typeof useDetailPreparationDraft>;
  disabled: boolean;
  readiness: ReturnType<typeof usePreparationReadiness>;
  setSaved: (value: boolean) => void;
}) {
  return (
    <>
      <StockQueryPagePreparationFields
        draft={model.stockQueryPage}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <OffloadSearchPreparationFields
        draft={model.offloadSearch}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <LocationMovementsPreparationFields
        draft={model.locationMovements}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <LedgerMonthlyPreparationFields
        draft={model.ledgerMonthly}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <LedgerPeriodPreparationFields
        draft={model.ledgerPeriod}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
      <PosDaybookPreparationFields
        draft={model.posDaybook}
        disabled={disabled}
        singleCaptureReady={readiness.singleCaptureReady}
        setSaved={setSaved}
      />
    </>
  );
}
