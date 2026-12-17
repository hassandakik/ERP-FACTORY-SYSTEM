import { ScanLine, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Input } from "@/components/ui/input";
import { formatDisplay } from "./DailyScanTypes";
import { useDailyScanState } from "./useDailyScanState";
import { DailyScanSection } from "./DailyScanSection";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/page-state";
import { DailyScanContent } from "./DailyScanContent";
import { DailyScanFeedback } from "./DailyScanFeedback";
import { voidAsync } from "@/lib/voidAsync";

export default function DailyScan() {
  const {
    refetch,
    isError,
    dayBalesData,
    allDone,
    handleExport,
    handleScan,
    isLoading,
    isToday,
    lastScan,
    removeMutation,
    removeScan,
    scanInput,
    scanRef,
    scanned,
    scannedKg,
    scannedRefMap,
    scanning,
    selectedDate,
    setLastScan,
    setScanInput,
    setSelectedDate,
    setShowScanned,
    showScanned,
    today,
    totalBales,
    totalKg,
    unscanned,
  } = useDailyScanState();

  return (
    <div className="daily-scan-modern space-y-4 pt-4 relative">
      {/* ── Date navigation ── */}
      <DailyScanSection
        handleExport={handleExport}
        isLoading={isLoading}
        isToday={isToday}
        scanned={scanned}
        scannedKg={scannedKg}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
        today={today}
        totalBales={totalBales}
        totalKg={totalKg}
      />

      {/* ── Scan input ── */}
      <div className="daily-scan-scanner flex gap-2">
        <Input
          ref={scanRef}
          value={scanInput}
          onChange={(e) => setScanInput(e.target.value)}
          onKeyDown={voidAsync((e) => e.key === "Enter" && handleScan())}
          placeholder="Scan bale ref code / barcode…"
          className="daily-scan-input font-mono"
          data-testid="input-daily-scan-ref"
          disabled={scanning}
        />
        <MobileBarcodeScanner onScan={(code) => void handleScan(code)} disabled={scanning} />
        <Button
          className="daily-scan-submit"
          onClick={() => void handleScan()}
          disabled={scanning || !scanInput.trim()}
          data-testid="button-daily-scan-submit"
        >
          {scanning ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              <ScanLine className="h-4 w-4 me-1" />
              Scan
            </>
          )}
        </Button>
      </div>

      {/* ── Body ── */}
      {isLoading ? (
        <LoadingState />
      ) : isError && !dayBalesData ? (
        <ErrorState onAction={() => void refetch()} actionLabel="Try again" />
      ) : totalBales === 0 ? (
        <EmptyState title={`No bales produced on ${formatDisplay(selectedDate)}`} />
      ) : (
        <DailyScanContent
          allDone={allDone}
          removePending={removeMutation.isPending}
          removeScan={removeScan}
          scanned={scanned}
          scannedKg={scannedKg}
          scannedRefMap={scannedRefMap}
          selectedDate={selectedDate}
          setShowScanned={setShowScanned}
          showScanned={showScanned}
          totalBales={totalBales}
          unscanned={unscanned}
        />
      )}

      {/* ── Scan feedback panel (bottom-right) ── */}
      {lastScan && <DailyScanFeedback lastScan={lastScan} onDismiss={() => setLastScan(null)} />}
    </div>
  );
}
