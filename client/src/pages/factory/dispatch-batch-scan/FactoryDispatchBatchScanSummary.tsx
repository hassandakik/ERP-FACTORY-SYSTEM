// Extracted from ./FactoryDispatchBatchScan.tsx
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle, AlertTriangle, Package, Scale, DollarSign } from "lucide-react";
import {
  FactoryDispatchBatchScanSection,
  FactoryDispatchBatchScannedBales,
  fmt,
} from "./useFactoryDispatchBatchScanState";
import type { AuditScan } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import type { useFactoryDispatchBatchScanState } from "./useFactoryDispatchBatchScanState";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";

export function FactoryDispatchBatchScanSummary({
  rideScans,
  totalWeight,
  batch,
  totalAmount,
  canScan,
  handleScanKey,
  scanInput,
  scanMutation,
  scanRef,
  setScanInput,
  flash,
  flashColors,
  flashMsg,
  isDispatched,
  isCancelled,
  setRemoveScanId,
  proformaProgress,
  batchData,
}: {
  rideScans: AuditScan[];
  totalWeight: number;
  batch: {
    id: number;
    batchNumber: string;
    batchDate: string;
    status: string;
    currency: string;
    priceMode: string;
    destination: string | null;
    proformaId: number | null;
  };
  totalAmount: number;
  canScan: boolean;
  handleScanKey: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  scanInput: string;
  scanMutation: ReturnType<typeof useFactoryDispatchBatchScanState>["scanMutation"];
  scanRef: RefObject<HTMLInputElement | null>;
  setScanInput: Dispatch<SetStateAction<string>>;
  flash: "success" | "error" | "warn" | null;
  flashColors: { success: string; error: string; warn: string };
  flashMsg: string;
  isDispatched: boolean;
  isCancelled: boolean;
  setRemoveScanId: Dispatch<SetStateAction<number | null>>;
  proformaProgress: {
    articleCode: string;
    productName: string;
    proformaQty: number;
    scannedQty: number;
    remaining: number;
    isOver: boolean;
  }[];
  batchData: BatchDetail;
}) {
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-3">
            <Card>
              <CardContent className="pt-3 pb-3">
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
                  <Package className="w-3.5 h-3.5" /> Bales Scanned
                </div>
                <p className="text-2xl font-bold" data-testid="text-scan-bale-count">
                  {rideScans.length}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-3 pb-3">
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
                  <Scale className="w-3.5 h-3.5" /> Total Weight (kg)
                </div>
                <p className="text-2xl font-bold" data-testid="text-scan-weight">
                  {fmt(totalWeight)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-3 pb-3">
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
                  <DollarSign className="w-3.5 h-3.5" /> Est. Value
                </div>
                <p className="wrap-break-word text-2xl font-bold" data-testid="text-scan-value">
                  {batch.currency} {fmt(totalAmount)}
                </p>
              </CardContent>
            </Card>
          </div>

          {canScan && (
            <FactoryDispatchBatchScanSection
              handleScanKey={handleScanKey}
              scanInput={scanInput}
              scanMutation={scanMutation}
              scanRef={scanRef}
              setScanInput={setScanInput}
            />
          )}

          {flash && (
            <div
              className={`flex items-start gap-2 border rounded-md px-3 py-2.5 text-sm font-medium transition-all ${flashColors[flash]}`}
              data-testid={`scan-feedback-${flash}`}
            >
              {flash === "success" ? (
                <CheckCircle className="w-4 h-4 mt-0.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              )}
              <span className="min-w-0 wrap-break-word">{flashMsg}</span>
            </div>
          )}

          {isDispatched && (
            <div className="flex items-start gap-2 rounded-md border border-warning-soft-border bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground sm:items-center">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              This ride is DISPATCHED. Scanning is locked. An admin can reopen it from the batch detail page.
            </div>
          )}

          {isCancelled && (
            <div className="flex items-center gap-2 rounded-md border border-destructive-soft-border bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              This ride is CANCELLED.
            </div>
          )}
        </div>

        <FactoryDispatchBatchScannedBales canScan={canScan} rideScans={rideScans} setRemoveScanId={setRemoveScanId} />
      </div>

      {proformaProgress.length > 0 && (
        <div
          className="flex max-h-[min(40dvh,22rem)] w-full shrink-0 flex-col overflow-hidden border-t lg:max-h-none lg:w-56 lg:border-s lg:border-t-0"
          data-testid="dispatch-scan-proforma-progress"
        >
          <div className="px-3 py-2 border-b">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">Proforma</p>
            <p className="mt-0.5 wrap-break-word text-xs text-muted-foreground">{batchData.proforma?.name}</p>
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
            {proformaProgress.map((p) => (
              <div
                key={p.articleCode}
                className={`rounded-md p-2 text-xs border ${
                  p.isOver
                    ? "border-warning-soft-border bg-warning-soft"
                    : p.remaining === 0
                      ? "border-success-soft-border bg-success-soft"
                      : "border-border bg-muted/30"
                }`}
                data-testid={`sidebar-progress-${p.articleCode}`}
              >
                <p className="break-all font-mono font-semibold">{p.articleCode}</p>
                <p className="truncate text-xs text-muted-foreground">{p.productName}</p>
                <div className="flex justify-between mt-1">
                  <span className="text-muted-foreground">Target</span>
                  <span>{p.proformaQty}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Scanned</span>
                  <span
                    className={
                      p.isOver
                        ? "text-warning-soft-foreground font-semibold"
                        : p.remaining === 0
                          ? "text-success-soft-foreground font-semibold"
                          : "font-semibold"
                    }
                  >
                    {p.scannedQty}
                  </span>
                </div>
                {p.isOver && (
                  <p className="text-warning-soft-foreground mt-0.5 flex items-center gap-0.5">
                    <AlertTriangle className="w-3 h-3" /> +{p.scannedQty - p.proformaQty} over
                  </p>
                )}
                {p.remaining > 0 && <p className="text-muted-foreground mt-0.5">{p.remaining} remaining</p>}
                {p.remaining === 0 && !p.isOver && (
                  <p className="text-success-soft-foreground mt-0.5 flex items-center gap-0.5">
                    <CheckCircle className="w-3 h-3" /> Done
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
