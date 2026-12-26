// Extracted from ./FactoryDispatchBatchScan.tsx
import { formatNumber } from "@/lib/format";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle, AlertTriangle, Package, Scale, DollarSign } from "lucide-react";
import { FactoryDispatchBatchScanSection } from "./useFactoryDispatchBatchScanState";
import { FactoryDispatchBatchScannedBales } from "./FactoryDispatchBatchScannedBales";
import {
  FactoryDispatchBatchScanProformaSidebar,
  type DispatchRideProformaProgress,
} from "./FactoryDispatchBatchScanProformaSidebar";
import type { AuditScan } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import type { useFactoryDispatchBatchScanState } from "./useFactoryDispatchBatchScanState";
import type { RefObject } from "react";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { BatchDetail } from "@/pages/factory/dispatch-batch-scan/useFactoryDispatchBatchScanStateTypes";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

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
  proformaProgress: DispatchRideProformaProgress[];
  batchData: BatchDetail;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden lg:flex-row">
      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="space-y-3 p-3 sm:p-4">
          <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-3">
            <Card>
              <BalesScannedSection rideScans={rideScans} />
            </Card>
            <Card>
              <CardContent className="pt-3 pb-3">
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
                  <Scale className="w-3.5 h-3.5" /> {t("factory-loading.totalWeightKg")}
                </div>
                <p className="text-2xl font-bold" data-testid="text-scan-weight">
                  {formatNumber(totalWeight)}
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardContent className="pt-3 pb-3">
                <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
                  <DollarSign className="w-3.5 h-3.5" /> {t("factory-loading.estValue")}
                </div>
                <p className="wrap-break-word text-2xl font-bold" data-testid="text-scan-value">
                  {batch.currency} {formatNumber(totalAmount)}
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
              {t("factory-loading.thisRideIsDispatched")}
            </div>
          )}

          {isCancelled && (
            <div className="flex items-center gap-2 rounded-md border border-destructive-soft-border bg-destructive-soft px-3 py-2 text-sm text-destructive-soft-foreground">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {t("factory-loading.thisRideIsCancelled")}
            </div>
          )}
        </div>

        <FactoryDispatchBatchScannedBales canScan={canScan} rideScans={rideScans} setRemoveScanId={setRemoveScanId} />
      </div>

      <FactoryDispatchBatchScanProformaSidebar
        proformaProgress={proformaProgress}
        proformaName={batchData.proforma?.name}
      />
    </div>
  );
}

function BalesScannedSection({ rideScans }: { rideScans: AuditScan[] }) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <CardContent className="pt-3 pb-3">
      <div className="flex items-center gap-1.5 text-muted-foreground text-xs mb-1">
        <Package className="w-3.5 h-3.5" /> {t("factory-loading.balesScanned")}
      </div>
      <p className="text-2xl font-bold" data-testid="text-scan-bale-count">
        {rideScans.length}
      </p>
    </CardContent>
  );
}
