import { ErrorText } from "@/components/error-help/ErrorText";
import type { RefetchOptions, QueryObserverResult } from "@tanstack/react-query";
import type {
  ScanHistoryResponse,
  DispatchScan,
} from "@/pages/factory/loading-dispatch/useFactoryLoadingDispatchScannerStateHelpers";
// Extracted from ./FactoryLoadingDispatchScanner.tsx to keep that module under the source-size cap.
import { formatNumber } from "@/lib/format";
import { History, Loader2, Package, Trash2, Weight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PAGE_CHUNK, fmtCount, useFactoryLoadingDispatchScannerState } from "./useFactoryLoadingDispatchScannerState";
import { SearchField } from "@/components/ui/search-field";
import { FactoryLoadingDispatchScannerCardSectionContent } from "./FactoryLoadingDispatchScannerCardSectionContent";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";
export function FactoryLoadingDispatchScannerCardSection({
  embedded = false,
  active,
  activeSelection,
  allFilteredSelected,
  bulkBusy,
  canCorrect,
  corrected,
  correcting,
  data,
  error,
  filterText,
  filtered,
  formatDisplayDateTime,
  isError,
  isLoading,
  pendingCount,
  refetch,
  removedVisible,
  selectAllFiltered,
  selectedIds,
  setBulkMode,
  setCorrection,
  setFilterText,
  setRemovedVisible,
  setSelectedIds,
  setVisibleCount,
  toggleSelection,
  visibleCount,
  visibleScans,
}: Pick<
  ReturnType<typeof useFactoryLoadingDispatchScannerState>,
  | "active"
  | "activeSelection"
  | "allFilteredSelected"
  | "bulkBusy"
  | "canCorrect"
  | "corrected"
  | "correcting"
  | "data"
  | "error"
  | "filterText"
  | "filtered"
  | "formatDisplayDateTime"
  | "isError"
  | "isLoading"
  | "pendingCount"
  | "refetch"
  | "removedVisible"
  | "selectAllFiltered"
  | "selectedIds"
  | "setBulkMode"
  | "setCorrection"
  | "setFilterText"
  | "setRemovedVisible"
  | "setSelectedIds"
  | "setVisibleCount"
  | "toggleSelection"
  | "visibleCount"
  | "visibleScans"
> & { embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const renderButton = () => (
    <div className="flex flex-wrap items-center gap-2" data-testid="dispatch-bulk-scan-controls">
      <Button
        size="sm"
        variant="outline"
        disabled={filtered.length === 0 || correcting || bulkBusy}
        onClick={() => selectAllFiltered(!allFilteredSelected)}
        data-testid="button-select-filtered-dispatch-scans"
      >
        {selectionLabel(allFilteredSelected)} ({filtered.length})
      </Button>
      <span className="text-xs text-muted-foreground">
        {tNode("factory-loading.selected", { count: activeSelection.length })}
      </span>
      {renderSelectionAction(activeSelection, setSelectedIds)}
      <Button
        size="sm"
        variant="destructive"
        disabled={renderSelectionState(activeSelection, correcting, bulkBusy, pendingCount)}
        onClick={() => {
          setBulkMode("selected");
        }}
        data-testid="button-delete-selected-dispatch-scans"
      >
        <Trash2 className="me-1.5 h-4 w-4" />{" "}
        {tNode("factory-loading.deleteSelected", { count: activeSelection.length })}
      </Button>
      <Button
        size="sm"
        variant="outline"
        className="border-destructive-soft-border text-destructive-soft-foreground hover:bg-destructive-soft"
        disabled={active.length === 0 || correcting || bulkBusy || pendingCount > 0}
        onClick={() => {
          setBulkMode("all");
        }}
        data-testid="button-delete-all-dispatch-scans"
      >
        <Trash2 className="me-1.5 h-4 w-4" /> {tNode("factory-loading.deleteAll", { count: active.length })}
      </Button>
    </div>
  );
  return (
    <Card className={containerClass(embedded)}>
      <CardContent className={layoutClass(embedded)}>
        <VerifiedTruckBalesSection data={data} active={active} refetch={refetch} />
        {(active.length > 0 || Boolean(filterText)) && (
          <SearchField
            wrapperClassName="max-w-sm"
            className="h-9"
            placeholder={t("factory-loading.searchReferenceArticleProduct")}
            value={filterText}
            onValueChange={(v) => {
              setFilterText(v);
              setVisibleCount(PAGE_CHUNK);
            }}
            data-testid="input-search-dispatch-scans"
          />
        )}
        {canCorrect && active.length > 0 && renderButton()}
        {renderLoading(isLoading)}
        {renderError(isError, error)}
        {!isLoading && !isError && filtered.length === 0 && (
          <div className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
            <Package className="mx-auto mb-2 h-6 w-6" />
            {filterScans(filterText)}
          </div>
        )}
        {visibleScans.length > 0 && (
          <FactoryLoadingDispatchScannerCardSectionContent
            embedded={embedded}
            allFilteredSelected={allFilteredSelected}
            bulkBusy={bulkBusy}
            canCorrect={canCorrect}
            correcting={correcting}
            filtered={filtered}
            formatDisplayDateTime={formatDisplayDateTime}
            selectAllFiltered={selectAllFiltered}
            selectedIds={selectedIds}
            setCorrection={setCorrection}
            toggleSelection={toggleSelection}
            visibleScans={visibleScans}
          />
        )}
        {filtered.length > visibleCount && (
          <Button size="sm" variant="outline" onClick={() => setVisibleCount((count) => count + PAGE_CHUNK)}>
            {tNode("factory-loading.showNextScansRemaining", {
              min: Math.min(PAGE_CHUNK, filtered.length - visibleCount),
              value: filtered.length - visibleCount,
            })}
          </Button>
        )}
        {corrected.length > 0 && (
          <div className="rounded-xl border dark:border-slate-700">
            <button
              type="button"
              className="flex w-full items-center justify-between p-3 text-start text-sm font-medium"
              onClick={() => setRemovedVisible((value) => !value)}
              data-testid="button-dispatch-correction-history"
            >
              <span className="flex items-center gap-2">
                <History className="h-4 w-4" />{" "}
                {tNode("factory-loading.correctionHistory", { count: corrected.length })}
              </span>
              <span className="text-xs text-muted-foreground">
                {removedVisible ? t("factory-loading.hide") : t("factory-loading.show")}
              </span>
            </button>
            {removedVisible && (
              <div className="max-h-[420px] space-y-2 overflow-y-auto border-t p-3 dark:border-slate-700 max-sm:max-h-none max-sm:overflow-visible">
                {corrected.map((scan) => (
                  <div
                    key={String(scan.id)}
                    className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted p-2.5 text-xs dark:bg-[hsl(var(--factory-hue)_58%_10%)]"
                  >
                    <div>
                      <p className="font-mono font-semibold">{scan.baleReference}</p>
                      <p className="text-muted-foreground">
                        {tNode("factory-loading.originallyScannedBy", {
                          scannedByUsername: scan.scannedByUsername,
                          scannedAt: formatDisplayDateTime(scan.scannedAt),
                        })}
                      </p>
                    </div>
                    <div>
                      <p className="font-medium text-destructive-soft-foreground">
                        {tNode("factory-loading.corrected", {
                          removedAt: scan.removedAt && formatDisplayDateTime(scan.removedAt),
                        })}
                      </p>
                      <p className="text-muted-foreground">{scan.removalReason || t("factory-loading.noReason")}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function renderError(isError: boolean, error: Error | null) {
  return (
    isError && (
      <ErrorText className="rounded-lg border border-destructive-soft-border bg-destructive-soft p-3 text-sm text-destructive-soft-foreground">
        {error instanceof Error ? error.message : <FactoryLoadingMessage k="factory-loading.unableToFetchScans" />}
      </ErrorText>
    )
  );
}

function renderSelectionState(activeSelection: string[], correcting: boolean, bulkBusy: boolean, pendingCount: number) {
  return activeSelection.length === 0 || correcting || bulkBusy || pendingCount > 0;
}

function renderLoading(isLoading: boolean) {
  return (
    isLoading && (
      <div className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> <FactoryLoadingMessage k="factory-loading.loadingVerifiedBales" />
      </div>
    )
  );
}

function renderSelectionAction(
  activeSelection: string[],
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>
) {
  return (
    activeSelection.length > 0 && (
      <Button size="sm" variant="ghost" onClick={() => setSelectedIds(new Set())}>
        <FactoryLoadingMessage k="factory-loading.clearSelection" />
      </Button>
    )
  );
}

function containerClass(embedded: boolean) {
  return embedded
    ? "border-0 bg-transparent shadow-none"
    : "border-border bg-white dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_53%_13%)]";
}

function filterScans(filterText: string) {
  return filterText
    ? factoryLoadingText("factory-loading.noScansMatchYour")
    : factoryLoadingText("factory-loading.noVerifiedBalesYet");
}

function selectionLabel(allFilteredSelected: boolean) {
  return allFilteredSelected
    ? factoryLoadingText("factory-loading.deselectFiltered")
    : factoryLoadingText("factory-loading.selectAllFiltered");
}

function layoutClass(embedded: boolean) {
  return embedded ? "space-y-3 p-0" : "space-y-3 p-4 sm:p-5";
}

function VerifiedTruckBalesSection({
  data,
  active,
  refetch,
}: {
  data: ScanHistoryResponse | undefined;
  active: DispatchScan[];
  refetch: (options?: RefetchOptions | undefined) => Promise<QueryObserverResult<ScanHistoryResponse, Error>>;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h3 className="text-sm font-bold">{t("factory-loading.verifiedTruckBales")}</h3>
        <p className="text-xs text-muted-foreground">{t("factory-loading.serverConfirmedScansNewest")}</p>
      </div>
      <div className="flex items-center gap-2">
        <Badge variant="secondary" data-testid="badge-dispatch-scanned-count">
          {tNode("factory-loading.bales", { fmtCount: fmtCount(data?.activeCount ?? active.length) })}
        </Badge>
        <Badge variant="outline">
          <Weight className="me-1 h-3 w-3" />{" "}
          {tNode("factory-loading.kg2", { activeWeightKg: formatNumber(data?.activeWeightKg ?? 0) })}
        </Badge>
        <Button size="sm" variant="outline" onClick={() => void refetch()}>
          {t("factory-loading.refresh")}
        </Button>
      </div>
    </div>
  );
}
