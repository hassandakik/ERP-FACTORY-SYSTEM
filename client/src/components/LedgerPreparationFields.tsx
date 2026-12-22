import { PreparationScopeInput } from "./PreparationScopeInput";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { offlineWorkspaceCatalog } from "@/i18n/catalog/offline-workspace";
import type { useDetailPreparationDraft } from "./offlinePreparationDrafts";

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
