// Extracted from ./BarcodeReferenceResults.tsx
import { AlertTriangle, CheckCircle2, Clock, Pencil, Trash2, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InfoRow } from "./components/InfoRow";
import { type BarcodeLookupModel } from "./BarcodeReferenceResultsLoadedOrderCard";
import type { LookupLabelPrint } from "@/pages/barcodelookup/types";
import type { BaleInfo } from "@/pages/barcodelookup/types";
import type { ReferenceLookupResult } from "@/pages/barcodelookup/types";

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
  const reference = baleInfo?.referenceNumber || labelPrint?.referenceNumber || model.referenceLookup.variables || "";
  return (
    <div className="space-y-4 p-3 sm:p-5">
      <div className="grid grid-cols-2 gap-4 rounded-xl border border-slate-200/80 bg-slate-50/70 p-4 shadow-inner shadow-slate-100 dark:border-slate-600/30 dark:bg-slate-900/60 dark:shadow-none lg:grid-cols-4 lg:gap-5 lg:p-5">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            Reference Number
          </p>
          <p
            className="break-all font-mono text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-50 sm:text-xl"
            data-testid="text-reference-number"
          >
            {reference}
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            Article Code
          </p>
          <p
            className="break-all font-mono text-base font-bold text-slate-900 dark:text-slate-50"
            data-testid="text-ref-article-code"
          >
            {labelPrint?.articleCode || baleInfo?.articleCode || result.product?.articleCode || "—"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1" data-testid="text-ref-printed-at">
            <Clock className="h-3 w-3" />
            {model.formatDateOnly(labelPrint?.printedAt) ?? "N/A"}
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            Product Name
          </p>
          <p className="font-bold leading-snug text-slate-900 dark:text-slate-50" data-testid="text-bale-product-name">
            {baleInfo?.productName || result.product?.name || "—"}
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-1" data-testid="text-ref-printed-by">
            <User className="h-3 w-3" />
            {labelPrint?.printedByName || labelPrint?.printedByUserId || "No printed label"}
          </p>
        </div>
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            Pieces
          </p>
          <p className="font-mono text-xl font-bold text-slate-900 dark:text-slate-50" data-testid="text-ref-pieces">
            {labelPrint?.pieces ?? 1}
          </p>
        </div>
        {baleInfo?.workerName && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
              Worker
            </p>
            <p className="flex items-center gap-1 font-semibold" data-testid="text-bale-worker-name">
              <User className="h-3.5 w-3.5 text-muted-foreground" />
              {baleInfo.workerName}
            </p>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-5 rounded-xl border border-slate-200/80 bg-white p-4 dark:border-slate-600/30 dark:bg-slate-900/35 sm:gap-8">
        <div>
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
            {baleInfo ? "Actual Weight" : "Approx. Weight"}
          </p>
          {baleInfo && baleInfo.status !== "LOST" && !baleInfo.archivedRecord && model.canChangeExistingRecords ? (
            <button
              className="group flex items-center gap-2 rounded-md text-left transition-colors hover:text-blue-600 focus-visible:outline-2 focus-visible:outline-blue-500 dark:hover:text-blue-300"
              onClick={() =>
                model.setWeightEditBale({
                  id: baleInfo.id,
                  referenceNumber: reference,
                  weightKg: baleInfo.weightKg,
                })
              }
              title="Correct weight"
            >
              <span className="font-mono text-xl font-extrabold tracking-tight">
                {model.smartNum(baleInfo.weightKg)} KG
              </span>
              <Pencil className="h-3.5 w-3.5 opacity-0 group-hover:opacity-60 touch:opacity-60 shrink-0" />
            </button>
          ) : (
            <span className="font-mono text-xl font-extrabold tracking-tight">
              {model.smartNum(baleInfo ? baleInfo.weightKg : (labelPrint?.approxWeightKg ?? "0"))} KG
            </span>
          )}
        </div>
        {baleInfo?.grade && (
          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.09em] text-slate-500 dark:text-slate-400">
              Grade
            </p>
            <p className="font-semibold">{baleInfo.grade}</p>
          </div>
        )}
        {baleInfo?.archivedRecord && (
          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            Deleted record recovered from audit history for display. Recover the record before restoring stock.
          </div>
        )}
        {!baleInfo && (
          <div className="text-xs text-muted-foreground flex items-center gap-1">
            <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
            {result.legacyMissingRecord
              ? "Legacy deleted bale record is missing — use Recover Missing Bale to reconcile it."
              : "No linked bale record — showing label-print details only."}
          </div>
        )}
        {labelPrint?.scannedAt ? (
          <div className="ml-auto flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="h-4 w-4 text-green-500" />
            Scanned {model.formatDateOnly(labelPrint.scannedAt)}
          </div>
        ) : labelPrint && model.canChangeExistingRecords && !baleInfo?.archivedRecord && baleInfo?.status !== "LOST" ? (
          <div className="ml-auto">
            <Button
              size="sm"
              variant="outline"
              className="h-10 rounded-lg border-blue-400/50 bg-blue-50/80 px-4 font-semibold text-blue-700 hover:bg-blue-100 dark:border-blue-400/40 dark:bg-blue-500/15 dark:text-blue-200 dark:hover:bg-blue-500/25"
              disabled={model.markScanned.isPending}
              onClick={() => model.markScanned.mutate(reference)}
              data-testid="button-mark-scanned"
            >
              {model.markScanned.isPending ? "Scanning..." : "Mark as Scanned"}
            </Button>
          </div>
        ) : null}
      </div>

      {baleInfo && (
        <div className="flex flex-wrap items-start gap-x-8 gap-y-3 rounded-xl border border-indigo-100/70 bg-indigo-50/40 p-4 dark:border-indigo-300/15 dark:bg-indigo-400/5">
          {result.locationInfo && (
            <InfoRow
              label={baleInfo.status === "LOST" ? "Last known location" : "Location"}
              value={result.locationInfo.name}
            />
          )}
          {(baleInfo.stockEntryDate || baleInfo.finalizedAt) && (
            <InfoRow
              label="Date Produced"
              value={model.formatDateOnly(baleInfo.stockEntryDate || baleInfo.finalizedAt) || "—"}
            />
          )}
          {baleInfo.createdAt && <InfoRow label="Record Created" value={model.formatDate(baleInfo.createdAt) || "—"} />}
          {baleInfo.updatedAt && baleInfo.updatedAt !== baleInfo.createdAt && (
            <InfoRow label="Last Modified" value={model.formatDate(baleInfo.updatedAt) || "—"} />
          )}
          {(baleInfo.deletedAt || baleInfo.status === "DELETED") &&
            (() => {
              const deleteEntry = result.auditHistory.find((entry) => entry.action === "delete");
              return (
                <div>
                  <p className="text-xs text-destructive flex items-center gap-1 mb-0.5">
                    <Trash2 className="h-3 w-3" /> Deleted
                  </p>
                  <p className="text-sm font-medium text-destructive">
                    {model.formatDate(baleInfo.deletedAt || deleteEntry?.createdAt) || "—"}
                  </p>
                  {deleteEntry?.username && (
                    <p className="text-xs text-muted-foreground mt-0.5">by {deleteEntry.username}</p>
                  )}
                </div>
              );
            })()}
        </div>
      )}
    </div>
  );
}
