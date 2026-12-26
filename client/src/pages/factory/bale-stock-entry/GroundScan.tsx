import { ScanLine, Trash2, AlertCircle, Package, Loader2, Upload, ServerCrash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { ExportButton } from "@/components/export/ReportExportMenu";
import { formatNumber } from "@/lib/formatNumber";
import { GroundScanTable } from "../groundscan/components/GroundScanTable";
import { GroundScanSection } from "./useGroundScanState";
import { useGroundScanModel } from "./GroundScanModel";
import { voidAsync } from "@/lib/voidAsync";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryProductionCatalog } from "@/i18n/catalog/factory-production";

export default function GroundScan() {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  const gs = useGroundScanModel();

  const renderAlertDialogDescription = () => (
    <div className="ground-scan-actions flex items-center gap-2 shrink-0">
      <MobileBarcodeScanner onScan={(code) => void gs.handleScan(code)} disabled={gs.scanning} />
      <Button
        onClick={() => void gs.handleScan()}
        disabled={gs.scanning || !gs.scanInput.trim()}
        className="ground-scan-submit"
        data-testid="button-ground-scan-confirm"
      >
        {gs.scanning ? <Loader2 className="me-1.5 h-4 w-4 animate-spin" /> : <ScanLine className="me-1.5 h-4 w-4" />}
        {gs.scanning ? t("factory-production.lookingUp") : t("factory-production.scan")}
      </Button>
      <ExportButton
        kind="excel"
        variant="outline"
        busy={gs.exporting}
        onClick={voidAsync(gs.exportExcel)}
        disabled={gs.scannedBales.length === 0 || gs.exporting}
        className="ground-scan-export"
        data-testid="button-ground-scan-export"
      />
      {gs.scannedBales.length > 0 && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" data-testid="button-ground-scan-clear">
              <Trash2 className="h-4 w-4 me-1.5" />
              {t("factory-production.clear")}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <ClearAllScansAlertDialogHeader gs={gs} />
            <AlertDialogFooter>
              <AlertDialogCancel>{t("factory-production.cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={() => gs.clearMutation.mutate()}>
                {t("factory-production.clearAll")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
  return (
    <div className="ground-scan-refresh flex flex-col gap-4 p-4">
      {/* ── Migration banner ── */}
      {gs.hasMigrationData && (
        <div className="flex items-start gap-3 rounded-md border border-warning-soft-border bg-warning-soft px-4 py-3">
          <ServerCrash className="h-5 w-5 text-warning-soft-foreground shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-warning-soft-foreground">
              {tNode("factory-production.youHaveLocallyStored", { count: gs.localBales.length })}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">{t("factory-production.uploadThemSoThe")}</p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              onClick={voidAsync(gs.handleMigrateUpload)}
              disabled={gs.uploading}
              data-testid="button-ground-scan-upload-local"
            >
              {gs.uploading ? <Loader2 className="h-4 w-4 animate-spin me-1" /> : <Upload className="h-4 w-4 me-1" />}
              {gs.uploading ? t("factory-production.uploading") : t("factory-production.uploadNow")}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={gs.handleMigrateDiscard}
              data-testid="button-ground-scan-discard-local"
            >
              {t("factory-production.discard")}
            </Button>
          </div>
        </div>
      )}

      {/* ── Location selector ── */}
      <GroundScanSection
        selectedLocationId={gs.selectedLocationId}
        setSelectedLocationId={(locationId) => {
          gs.setScanError("");
          gs.setScanInput("");
          gs.setSelectedLocationId(locationId);
        }}
        stockLocations={gs.stockLocations}
        busy={gs.scanning || gs.uploading || gs.exporting || gs.clearMutation.isPending || gs.removeMutation.isPending}
      />

      {/* ── Scan bar ── */}
      <div className="ground-scan-toolbar flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1 flex flex-col gap-2">
          <div className="relative">
            <ScanLine className="absolute start-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              ref={gs.scanRef}
              value={gs.scanInput}
              onChange={(e) => {
                gs.setScanInput(e.target.value);
                gs.setScanError("");
              }}
              onKeyDown={voidAsync((e) => e.key === "Enter" && gs.handleScan())}
              placeholder={t("factory-production.scanRefCodeBarcode")}
              className="ground-scan-input ps-9"
              disabled={gs.scanning}
              data-testid="input-ground-scan"
              autoComplete="off"
            />
          </div>
          {gs.scanError && (
            <div className="flex items-center gap-2 text-destructive text-sm" data-testid="text-ground-scan-error">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {gs.scanError}
            </div>
          )}
        </div>
        {renderAlertDialogDescription()}
      </div>

      {/* ── Stats ── */}
      <div className="ground-scan-summary flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-4 text-sm text-muted-foreground">
          <span data-testid="text-ground-scan-count">
            {tNode("factory-production.balesScanned", {
              count: gs.scannedBales.length,
              count2: <span className="font-semibold text-foreground">{gs.scannedBales.length}</span>,
            })}
          </span>
          <span data-testid="text-ground-scan-weight">
            {tNode("factory-production.totalWeight2", {
              span: (
                <span className="font-semibold text-foreground">
                  {tNode("factory-production.kg3", { totalWeight: formatNumber(gs.totalWeight, 2) })}
                </span>
              ),
            })}
          </span>
          {gs.isLoading && <span className="text-xs text-muted-foreground">{t("factory-production.syncing")}</span>}
        </div>
      </div>

      {/* ── Table ── */}
      {gs.scannedBales.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-3">
          <Package className="h-10 w-10 opacity-30" />
          <p className="text-sm">{t("factory-production.scanABaleTo")}</p>
        </div>
      ) : (
        <GroundScanTable
          scannedBales={gs.scannedBales}
          onRemove={gs.removeScan}
          removeDisabled={gs.removeMutation.isPending}
        />
      )}
    </div>
  );
}

function ClearAllScansAlertDialogHeader({ gs }: { gs: ReturnType<typeof useGroundScanModel> }) {
  const { t, tNode } = useModuleTranslation(factoryProductionCatalog);
  return (
    <AlertDialogHeader>
      <AlertDialogTitle>{t("factory-production.clearAllScans")}</AlertDialogTitle>
      <AlertDialogDescription>
        {tNode("factory-production.thisWillRemoveAll", { count: gs.scannedBales.length })}
      </AlertDialogDescription>
    </AlertDialogHeader>
  );
}
