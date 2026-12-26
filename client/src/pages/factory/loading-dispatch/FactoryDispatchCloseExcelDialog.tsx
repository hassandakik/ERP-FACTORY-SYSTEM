import { ErrorHelpButton } from "@/components/error-help/ErrorHelpButton";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useCanExportExcel } from "@/components/export/RowsExportMenu";
import { useCompany } from "@/contexts/CompanyContext";
import { fetchContinuousJson } from "@/lib/continuousListClient";
import { downloadBlob } from "@/lib/downloadBlob";
import { exportFileName } from "@/lib/exportFile";
import { loadExcelExportModule } from "@/lib/loadExcelExportModule";
import { buildDispatchCloseManifestSpec, type DispatchClosureTarget } from "./dispatchCloseManifestWorkbook";
import type { Report } from "./useFactoryLoadingDispatchReportStateTypes";

const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export function FactoryDispatchCloseExcelDialog({
  target,
  dismiss,
}: {
  target: DispatchClosureTarget;
  dismiss: () => void;
}) {
  const { selectedCompany } = useCompany();
  const permission = useCanExportExcel("factory.customer_orders");
  return selectedCompany?.id === target.companyId && permission.allowed ? (
    <DispatchManifestDownload key={`${target.companyId}:${target.closureId}`} target={target} dismiss={dismiss} />
  ) : null;
}

function DispatchManifestDownload({ target, dismiss }: { target: DispatchClosureTarget; dismiss: () => void }) {
  const request = useRef<AbortController | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => () => request.current?.abort(), []);

  async function download() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setDownloading(true);
    setError("");
    try {
      const url =
        `/api/factory/customer-orders/${target.orderId}/loading-dispatches/${target.dispatchId}/reports/manifest` +
        `?closureId=${encodeURIComponent(target.closureId)}`;
      const report = await fetchContinuousJson<Report>(url, {
        signal: controller.signal,
        fallbackError: "Could not load the saved dispatch manifest",
      });
      const spec = buildDispatchCloseManifestSpec(report, target);
      const { buildUniversalExcelWorkbook } = await loadExcelExportModule(
        () => import("@shared/universal-excel/engine")
      );
      const { workbook } = buildUniversalExcelWorkbook(spec);
      const bytes = await workbook.xlsx.writeBuffer();
      if (controller.signal.aborted) return;
      const filename = exportFileName(`dispatch ${target.dispatchId} closure ${target.revision} bales`, "xlsx");
      downloadBlob(new Blob([new Uint8Array(bytes)], { type: XLSX_MIME }), filename);
      dismiss();
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure instanceof Error ? failure.message : "Could not download the dispatch Excel.");
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setDownloading(false);
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) {
          request.current?.abort();
          dismiss();
        }
      }}
    >
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Download dispatch Excel?</DialogTitle>
          <DialogDescription>
            The file includes verified barcodes, item names, quantities and weight totals. It contains no prices or
            costs and isn’t sent to anyone automatically.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
            <ErrorHelpButton />
          </p>
        )}
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              request.current?.abort();
              dismiss();
            }}
          >
            Skip
          </Button>
          <Button type="button" disabled={downloading} onClick={() => void download()}>
            {downloading ? "Preparing Excel…" : "Download Excel"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
