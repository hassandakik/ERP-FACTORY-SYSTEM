// Extracted from ./ScannedBalesPanel.tsx to keep that module under the source-size cap.
import { Download, Package, ScanLine, ShieldOff, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import type { FactoryContainerLoadingScanModel } from "./useFactoryContainerLoadingScanModel";
import { BaleGroupCard, type BaleScanAudit } from "./BaleGroupCard";

const IMPORT_INPUT = { type: "file", accept: ".xlsx", className: "hidden" } as const;
const placeholderLabel = (text: string) => ({ placeholder: text, "aria-label": text });

export type { BaleScanAudit } from "./BaleGroupCard";

export function ScanControls({ model }: { model: FactoryContainerLoadingScanModel }) {
  if (!model.orderId) return null;

  return (
    <div
      className="mb-4 rounded-2xl border border-blue-100/80 bg-blue-50/40 p-3 dark:border-blue-500/20 dark:bg-[hsl(var(--factory-hue)_63%_12%)]/70 sm:p-4"
      data-testid="container-loading-scan-controls"
    >
      <div className="mb-3 flex min-w-0 flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm font-semibold">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-blue-200/70 bg-blue-100 text-blue-600 dark:border-blue-400/20 dark:bg-blue-500/15 dark:text-sky-400">
              <ScanLine className="h-4 w-4 text-primary" />
            </span>
            {model.tr("scanBale")}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{model.tr("scanBaleHint")}</p>
        </div>

        <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 sm:flex sm:w-auto sm:items-center">
          {model.canChangeExistingRecords && (
            <Button
              type="button"
              size="sm"
              variant={model.ignoreProforma ? "default" : "outline"}
              onClick={model.toggleIgnoreProforma}
              aria-pressed={model.ignoreProforma}
              className={
                model.ignoreProforma
                  ? "min-w-0 bg-amber-500 px-2 text-white hover:bg-amber-600 sm:px-3"
                  : "min-w-0 px-2 text-muted-foreground sm:px-3"
              }
              title={model.ignoreProforma ? model.tr("ignoreProformaOnTitle") : model.tr("ignoreProformaOffTitle")}
              data-testid="button-ignore-proforma"
            >
              <ShieldOff className="h-3.5 w-3.5 shrink-0 sm:me-1.5" />
              <span className="hidden truncate min-[360px]:inline">
                {model.ignoreProforma ? model.tr("ignoreOn") : model.tr("ignoreProforma")}
              </span>
            </Button>
          )}

          {model.canChangeExistingRecords && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => model.importFileRef.current?.click()}
              className="min-w-0 px-2 sm:px-3"
              data-testid="button-import-excel"
            >
              <Upload className="h-3.5 w-3.5 shrink-0 sm:me-1.5" />
              <span className="truncate">{model.tr("importExcel")}</span>
            </Button>
          )}

          <Button
            size="sm"
            variant="ghost"
            onClick={() => model.downloadTemplate("ref")}
            className="px-2"
            data-testid="button-template-ref"
            title={model.tr("downloadRefTemplate")}
            aria-label={model.tr("downloadRefTemplate")}
          >
            <Download className="h-3.5 w-3.5" />
          </Button>
        </div>

        {model.canChangeExistingRecords && (
          <input
            ref={model.importFileRef}
            {...IMPORT_INPUT}
            onChange={model.handleImportFile}
            aria-label={model.tr("importExcel")}
            data-testid="input-import-file"
          />
        )}
      </div>

      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <ScanLine className="pointer-events-none absolute start-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={model.scannerRef}
            value={model.scanCode}
            onChange={(e) => model.setScanCode(e.target.value)}
            onKeyDown={model.handleScan}
            {...placeholderLabel(model.tr("scanPlaceholder"))}
            disabled={
              !model.canChangeExistingRecords ||
              !model.orderId ||
              !model.orderDetail ||
              !model.selectedLocationId ||
              model.addBaleMutation.isPending
            }
            title={model.changeDisabledReason ?? undefined}
            className={`h-14 min-w-0 rounded-xl border-blue-200/80 bg-white ps-12 font-mono text-base shadow-sm transition-all focus-visible:border-blue-500 focus-visible:ring-2 focus-visible:ring-blue-500/30 dark:border-blue-500/25 dark:bg-[hsl(var(--factory-hue)_56%_11%)] sm:text-lg ${model.scanInputClass}`}
            autoFocus
            data-testid="input-scan-code"
          />
        </div>
        <MobileBarcodeScanner
          onScan={model.submitScannedCode}
          feedback={model.cameraScanFeedback}
          disabled={
            !model.canChangeExistingRecords ||
            !model.orderId ||
            !model.orderDetail ||
            !model.selectedLocationId ||
            model.addBaleMutation.isPending
          }
          className="h-14 w-14 shrink-0"
        />
      </div>
      {model.canChangeExistingRecords && (model.pendingBypassOverloadRef || model.pendingBypassBaleRef) && (
        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-warning p-3">
          <span className="font-mono text-sm font-semibold">
            {model.pendingBypassOverloadRef || model.pendingBypassBaleRef}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={model.addBaleMutation.isPending}
            data-testid="button-confirm-loading-bypass"
            onClick={() => {
              if (model.pendingBypassOverloadRef) {
                model.submitScannedCode(model.pendingBypassOverloadRef, "overload");
              } else if (model.pendingBypassBaleRef) {
                model.submitScannedCode(model.pendingBypassBaleRef, "not_in_proforma");
              }
            }}
          >
            {model.tr(model.pendingBypassOverloadRef ? "confirmOverload" : "confirmUnrequested")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            data-testid="button-cancel-loading-bypass"
            onClick={() => {
              model.setPendingBypassBaleRef(null);
              model.setPendingBypassOverloadRef(null);
              model.scannerRef.current?.focus();
            }}
          >
            {model.tr("cancel")}
          </Button>
        </div>
      )}
    </div>
  );
}

export function BaleGroups({
  model,
  scanAuditByBaleId,
}: {
  model: FactoryContainerLoadingScanModel;
  scanAuditByBaleId: Map<number, BaleScanAudit>;
}) {
  if (model.orderedGroups.length === 0) {
    return (
      <div
        className="relative flex min-h-[280px] flex-col items-center justify-center overflow-hidden rounded-[22px] border border-dashed border-blue-200 bg-blue-50/80 px-4 py-12 text-center text-muted-foreground dark:border-blue-500/35 dark:bg-[hsl(var(--factory-hue)_69%_16%)]  "
        data-testid="text-no-bales"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-1/2 top-1/2 h-44 w-44 -translate-x-1/2 -translate-y-[70%] rounded-full bg-blue-400/10 blur-3xl dark:bg-blue-500/20"
        />
        <div className="relative mb-4 flex h-20 w-20 items-center justify-center rounded-[22px] border border-blue-300/60 bg-white/90 shadow-[0_16px_38px_-20px_hsl(var(--factory-hue)_83%_53%_/_0.6)] dark:border-blue-400/40 dark:bg-blue-500/15">
          <span
            aria-hidden="true"
            className="absolute -start-2 -top-2 h-4 w-4 rounded-ss-lg border-s-[3px] border-t-[3px] border-sky-500"
          />
          <span
            aria-hidden="true"
            className="absolute -end-2 -top-2 h-4 w-4 rounded-se-lg border-e-[3px] border-t-[3px] border-sky-500"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-2 -start-2 h-4 w-4 rounded-es-lg border-b-[3px] border-s-[3px] border-sky-500"
          />
          <span
            aria-hidden="true"
            className="absolute -bottom-2 -end-2 h-4 w-4 rounded-ee-lg border-b-[3px] border-e-[3px] border-sky-500"
          />
          <Package className="h-10 w-10 text-blue-500 dark:text-sky-300" />
        </div>
        <p className="relative text-base font-semibold text-foreground">{model.tr("noBalesScanned")}</p>
        <p className="relative mt-1 max-w-sm text-sm">
          {!model.orderId ? model.tr("setupFirstHint") : model.tr("scannedAppearHint")}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {model.orderedGroups.map((group) => (
        <BaleGroupCard
          key={group.articleCode}
          group={group}
          detailed={model.viewMode === "detailed"}
          scanAuditByBaleId={scanAuditByBaleId}
          canChange={Boolean(model.canChangeExistingRecords)}
          removePending={model.removeBaleMutation.isPending}
          tr={model.tr}
          onToggle={model.toggleGroup}
          onRemove={model.setBaleToDelete}
        />
      ))}
    </div>
  );
}
