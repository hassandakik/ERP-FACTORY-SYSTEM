import { ScanRemovalQuestions } from "./ScanRemovalQuestions";
import { AlertTriangle, CheckCircle2, Loader2, ScanLine, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { useFactoryLoadingDispatchScannerState, type Props } from "./useFactoryLoadingDispatchScannerState";
import { FactoryLoadingDispatchScannerCardSection } from "./FactoryLoadingDispatchScannerCardSection";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

export default function FactoryLoadingDispatchScanner(props: Props & { embedded?: boolean }) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const embedded = Boolean(props.embedded);
  const {
    active,
    activeSelection,
    allFilteredSelected,
    bulkBusy,
    bulkMode,
    canCorrect,
    corrected,
    correcting,
    correction,
    data,
    error,
    feedback,
    filterText,
    filtered,
    formatDisplayDateTime,
    inputRef,
    isError,
    isLoading,
    onKeyDown,
    pendingCount,
    refetch,
    removeBulk,
    removeScan,
    removedVisible,
    scanText,
    selectAllFiltered,
    selectedIds,
    setBulkMode,
    setCorrection,
    setFilterText,
    setRemovedVisible,
    setScanText,
    setSelectedIds,
    setVisibleCount,
    status,
    submitBarcode,
    toggleSelection,
    visibleCount,
    visibleScans,
    writable,
  } = useFactoryLoadingDispatchScannerState(props);

  return (
    <div className={embedded ? "space-y-3" : "space-y-4"} data-testid="dispatch-verification-scanner">
      <Card
        className={
          embedded
            ? "border-0 bg-transparent shadow-none"
            : "border-brand-soft-border bg-white dark:bg-[hsl(var(--factory-hue)_53%_13%)]"
        }
      >
        <CardContent className={embedded ? "space-y-3 p-0" : "space-y-4 p-4 sm:p-5"}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="flex items-center gap-2 text-sm font-bold">
                <ScanLine className="h-5 w-5 text-primary" /> {t("factory-loading.truckBarcodeVerification")}
              </h3>
              {!embedded && (
                <p className="mt-1 text-xs text-muted-foreground">{t("factory-loading.scanTheExactReference")}</p>
              )}
            </div>
            <Badge variant="outline" className={writable ? "border-success text-success-soft-foreground" : ""}>
              {status === "OPEN" ? t("factory-loading.tripOpen") : t("factory-loading.tripReadOnly")}
            </Badge>
          </div>
          {writable && (
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <ScanLine className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  ref={inputRef}
                  value={scanText}
                  onChange={(event) => setScanText(event.target.value)}
                  onKeyDown={onKeyDown}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t("factory-loading.scanBaleReferenceAnd")}
                  className="h-12 bg-white ps-10 font-mono dark:bg-[hsl(var(--factory-hue)_61%_10%)]"
                  data-testid="input-dispatch-scan"
                />
              </div>
              <MobileBarcodeScanner onScan={submitBarcode} feedback={feedback} className="h-12 w-12 shrink-0" />
              <Button
                type="button"
                size="sm"
                className="h-12 shrink-0"
                disabled={!scanText.trim()}
                onClick={() => {
                  const value = scanText;
                  setScanText("");
                  submitBarcode(value);
                  inputRef.current?.focus();
                }}
                data-testid="button-submit-dispatch-scan"
              >
                {t("factory-loading.verify")}
              </Button>
            </div>
          )}
          {!writable && <p className="text-sm text-muted-foreground">{t("factory-loading.thisTripCannotAccept")}</p>}
          {pendingCount > 0 && (
            <div className="flex items-center gap-2 text-xs text-brand-soft-foreground" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />{" "}
              {tNode("factory-loading.barcodeSBeingProcessed", { pendingCount })}
            </div>
          )}
          <ScanFeedback feedback={feedback} />
        </CardContent>
      </Card>

      <FactoryLoadingDispatchScannerCardSection
        embedded={embedded}
        active={active}
        activeSelection={activeSelection}
        allFilteredSelected={allFilteredSelected}
        bulkBusy={bulkBusy}
        canCorrect={canCorrect}
        corrected={corrected}
        correcting={correcting}
        data={data}
        error={error}
        filterText={filterText}
        filtered={filtered}
        formatDisplayDateTime={formatDisplayDateTime}
        isError={isError}
        isLoading={isLoading}
        pendingCount={pendingCount}
        refetch={refetch}
        removedVisible={removedVisible}
        selectAllFiltered={selectAllFiltered}
        selectedIds={selectedIds}
        setBulkMode={setBulkMode}
        setCorrection={setCorrection}
        setFilterText={setFilterText}
        setRemovedVisible={setRemovedVisible}
        setSelectedIds={setSelectedIds}
        setVisibleCount={setVisibleCount}
        toggleSelection={toggleSelection}
        visibleCount={visibleCount}
        visibleScans={visibleScans}
      />
      <ScanRemovalQuestions
        {...{ active, activeSelection, bulkBusy, bulkMode, canCorrect, correcting, correction, pendingCount }}
        {...{ removeBulk, removeScan, setBulkMode, setCorrection }}
      />
    </div>
  );
}

function ScanFeedback({
  feedback,
}: {
  feedback: ReturnType<typeof useFactoryLoadingDispatchScannerState>["feedback"];
}) {
  if (!feedback) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="dispatch-scan-feedback"
      className={
        "flex items-start gap-2 rounded-xl border p-3 text-sm " +
        (feedback.type === "success"
          ? "border-success-soft-border bg-success-soft text-success-soft-foreground"
          : feedback.type === "warn"
            ? "border-warning-soft-border bg-warning-soft text-warning-soft-foreground"
            : "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground")
      }
    >
      {feedback.type === "success" ? (
        <CheckCircle2 className="h-5 w-5 shrink-0" />
      ) : feedback.type === "warn" ? (
        <AlertTriangle className="h-5 w-5 shrink-0" />
      ) : (
        <XCircle className="h-5 w-5 shrink-0" />
      )}
      <div className="min-w-0">
        <p className="break-all font-mono font-semibold">{feedback.referenceNumber}</p>
        <p className="mt-1">{feedback.message}</p>
      </div>
    </div>
  );
}
