import { formatDate, formatDateTime } from "@/lib/format";
// Extracted from ./BarcodeReferenceResults.tsx
import { AlertTriangle, CheckCircle2, Clock, Pencil, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoRow } from "./components/InfoRow";
import { type BarcodeLookupModel } from "./BarcodeReferenceResultsLoadedOrderCard";
import type { LookupLabelPrint } from "@/pages/barcodelookup/types";
import type { BaleInfo } from "@/pages/barcodelookup/types";
import type { ReferenceLookupResult } from "@/pages/barcodelookup/types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { barcodelookupCatalog, barcodelookupText, BarcodelookupMessage } from "@/i18n/catalog/barcodelookup";

export function BarcodeReferenceSummaryCard({
  labelPrint,
  model,
  baleInfo,
  result,
}: {
  labelPrint: LookupLabelPrint | null;
  model: { model: BarcodeLookupModel }["model"];
  baleInfo: BaleInfo | null;
  result: ReferenceLookupResult;
}) {
  const { t, tNode } = useModuleTranslation(barcodelookupCatalog);
  const getReference = () =>
    baleInfo?.referenceNumber || labelPrint?.referenceNumber || model.referenceLookup.variables || "";
  const reference = getReference();
  const renderScanTime = () =>
    labelPrint?.scannedAt ? (
      <div className="ms-auto flex items-center gap-1.5 rounded-lg border border-success-soft-border bg-success-soft px-3 py-2 text-sm font-semibold text-success-soft-foreground">
        <CheckCircle2 className="h-4 w-4 text-success-soft-foreground" />
        {tNode("barcodelookup.scannedLabel", { scannedAt: formatDate(labelPrint.scannedAt) })}
      </div>
    ) : labelPrint && model.canChangeExistingRecords && !baleInfo?.archivedRecord && baleInfo?.status !== "LOST" ? (
      <div className="ms-auto">
        <Button
          size="sm"
          variant="outline"
          className="h-10 rounded-lg border-blue-400/50 bg-blue-50/80 px-4 font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-400/40 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
          disabled={model.markScanned.isPending}
          onClick={() => model.markScanned.mutate(reference)}
          data-testid="button-mark-scanned"
        >
          {model.markScanned.isPending ? t("barcodelookup.scanning") : t("barcodelookup.markScanned")}
        </Button>
      </div>
    ) : null;
  const renderLostStatus = () =>
    baleInfo && baleInfo.status !== "LOST" && !baleInfo.archivedRecord && model.canChangeExistingRecords ? (
      <button
        className="group flex items-center gap-2 rounded-md text-start transition-colors hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:text-blue-300"
        onClick={() =>
          model.setWeightEditBale({
            id: baleInfo.id,
            referenceNumber: reference,
            weightKg: baleInfo.weightKg,
          })
        }
        title={t("barcodelookup.correctWeight")}
      >
        <span className="font-mono text-xl font-extrabold tracking-tight">{model.smartNum(baleInfo.weightKg)} KG</span>
        <Pencil className="h-3.5 w-3.5 opacity-0 group-hover:opacity-60 touch:opacity-60 shrink-0" />
      </button>
    ) : (
      <span className="font-mono text-xl font-extrabold tracking-tight">
        {model.smartNum(baleInfo ? baleInfo.weightKg : (labelPrint?.approxWeightKg ?? "0"))} KG
      </span>
    );
  const renderClock = () => (
    <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 shadow-inner shadow-slate-100 dark:border-slate-600/30 dark:bg-slate-900/60 dark:shadow-none lg:grid-cols-4 lg:gap-5 lg:p-5">
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          {t("barcodelookup.referenceNumber")}
        </p>
        <p
          className="break-all font-mono text-lg font-extrabold tracking-tight text-foreground sm:text-xl"
          data-testid="text-reference-number"
        >
          {reference}
        </p>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          {t("barcodelookup.articleCode")}
        </p>
        <p className="break-all font-mono text-base font-bold text-foreground" data-testid="text-ref-article-code">
          {renderArticleCode(labelPrint, baleInfo, result)}
        </p>
        <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1" data-testid="text-ref-printed-at">
          <Clock className="h-3 w-3" />
          {formatDate(labelPrint?.printedAt) || "N/A"}
        </p>
      </div>
      <ProductNameSection baleInfo={baleInfo} result={result} labelPrint={labelPrint} />
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          {t("barcodelookup.pieces")}
        </p>
        <p className="font-mono text-xl font-bold text-foreground" data-testid="text-ref-pieces">
          {labelPrint?.pieces ?? 1}
        </p>
      </div>
      {renderWorker(baleInfo)}
    </div>
  );
  return (
    <div className="space-y-4 p-3 sm:p-5">
      {renderClock()}
      <div className="flex flex-wrap items-center gap-5 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-600/30 dark:bg-slate-900/35 sm:gap-8">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
            {baleInfo ? t("barcodelookup.actualWeight") : t("barcodelookup.approxWeight")}
          </p>
          {renderLostStatus()}
        </div>
        {renderGrade(baleInfo)}
        {renderArchiveStatus(baleInfo)}
        {renderBaleSummary(baleInfo, result)}
        {renderScanTime()}
      </div>

      {baleInfo && (
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 rounded-xl border border-indigo-100/70 bg-indigo-50/40 p-4 dark:border-indigo-300/15 dark:bg-indigo-400/5">
          {renderLocation(result, baleInfo)}
          {(baleInfo.stockEntryDate || baleInfo.finalizedAt) && (
            <InfoRow
              label={t("barcodelookup.dateProduced")}
              value={formatDate(baleInfo.stockEntryDate || baleInfo.finalizedAt) || "—"}
            />
          )}
          {baleInfo.createdAt && (
            <InfoRow label={t("barcodelookup.recordCreated")} value={formatDateTime(baleInfo.createdAt) || "—"} />
          )}
          {baleInfo.updatedAt && baleInfo.updatedAt !== baleInfo.createdAt && (
            <InfoRow label={t("barcodelookup.lastModified")} value={formatDateTime(baleInfo.updatedAt) || "—"} />
          )}
          {(baleInfo.deletedAt || baleInfo.status === "DELETED") &&
            (() => {
              const deleteEntry = result.auditHistory.find((entry) => entry.action === "delete");
              return (
                <div>
                  <p className="text-xs text-destructive flex items-center gap-1 mb-0.5">
                    <Trash2 className="h-3 w-3" /> {t("barcodelookup.deleted")}
                  </p>
                  <p className="text-sm font-medium text-destructive">
                    {formatDateTime(baleInfo.deletedAt || deleteEntry?.createdAt) || "—"}
                  </p>
                  {deleteEntry?.username && (
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {tNode("barcodelookup.by", { username: deleteEntry.username })}
                    </p>
                  )}
                </div>
              );
            })()}
        </div>
      )}
    </div>
  );
}

function ProductNameSection({
  baleInfo,
  result,
  labelPrint,
}: {
  baleInfo: BaleInfo | null;
  result: ReferenceLookupResult;
  labelPrint: LookupLabelPrint | null;
}) {
  const { t } = useModuleTranslation(barcodelookupCatalog);
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
        {t("barcodelookup.productName")}
      </p>
      <p className="font-bold leading-snug text-foreground" data-testid="text-bale-product-name">
        {baleInfo?.productName || result.product?.name || "—"}
      </p>
      <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1" data-testid="text-ref-printed-by">
        <User className="h-3 w-3" />
        {labelPrint?.printedByName || labelPrint?.printedByUserId || t("barcodelookup.noPrintedLabel")}
      </p>
    </div>
  );
}

function renderWorker(baleInfo: BaleInfo | null) {
  return (
    baleInfo?.workerName && (
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          <BarcodelookupMessage k="barcodelookup.worker" />
        </p>
        <p className="flex items-center gap-1 font-semibold" data-testid="text-bale-worker-name">
          <User className="h-3.5 w-3.5 text-muted-foreground" />
          {baleInfo.workerName}
        </p>
      </div>
    )
  );
}

function renderBaleSummary(baleInfo: BaleInfo | null, result: ReferenceLookupResult) {
  return (
    !baleInfo && (
      <div className="text-xs text-muted-foreground flex items-center gap-1">
        <AlertTriangle className="h-3.5 w-3.5 text-warning-soft-foreground" />
        {result.legacyMissingRecord ? (
          <BarcodelookupMessage k="barcodelookup.legacyDeletedBale" />
        ) : (
          <BarcodelookupMessage k="barcodelookup.noLinkedBaleRecord" />
        )}
      </div>
    )
  );
}

function renderLocation(result: ReferenceLookupResult, baleInfo: BaleInfo) {
  return (
    result.locationInfo && (
      <InfoRow
        label={
          baleInfo.status === "LOST"
            ? barcodelookupText("barcodelookup.lastKnownLocation")
            : barcodelookupText("barcodelookup.locationLabel")
        }
        value={result.locationInfo.name}
      />
    )
  );
}

function renderGrade(baleInfo: BaleInfo | null) {
  return (
    baleInfo?.grade && (
      <div>
        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-muted-foreground">
          <BarcodelookupMessage k="barcodelookup.grade" />
        </p>
        <p className="font-semibold">{baleInfo.grade}</p>
      </div>
    )
  );
}

function renderArchiveStatus(baleInfo: BaleInfo | null) {
  return (
    baleInfo?.archivedRecord && (
      <div className="text-xs text-muted-foreground flex items-center gap-1">
        <AlertTriangle className="h-3.5 w-3.5 text-warning-soft-foreground" />
        <BarcodelookupMessage k="barcodelookup.deletedRecord" />
      </div>
    )
  );
}

function renderArticleCode(
  labelPrint: LookupLabelPrint | null,
  baleInfo: BaleInfo | null,
  result: ReferenceLookupResult
) {
  return labelPrint?.articleCode || baleInfo?.articleCode || result.product?.articleCode || "—";
}
