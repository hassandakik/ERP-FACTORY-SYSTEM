// Extracted from ./FactoryInvoiceLoadingScan.tsx
import type { DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";

import { ScanLine, CheckCircle, XCircle, Trash2, AlertTriangle, Truck } from "lucide-react";
import { StatusBadge } from "./components/StatusBadge";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import type { SessionSummary } from "@/pages/factory/factoryinvoiceloadingscan/types";
import type { CurrentSessionBale } from "@/pages/factory/factoryinvoiceloadingscan/types";
import type { useFactoryInvoiceLoadingScanState } from "./useFactoryInvoiceLoadingScanState";
import type { CameraScanFeedback } from "@/components/useMobileBarcodeScannerState";
import type { LoadingSummaryResponse } from "@/pages/factory/factoryinvoiceloadingscan/types";
import { downloadFactoryPdf } from "../shared/downloadFactoryPdf";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog, factoryLoadingText, FactoryLoadingMessage } from "@/i18n/catalog/factory-loading";

const SCAN_SUBMIT = {
  type: "submit",
  size: "default",
  className: "h-12 px-5",
  "data-testid": "button-scan-submit",
  get "aria-label"() {
    return factoryLoadingText("factory-loading.scan");
  },
} as const;

const REFERENCE_TO_WEIGHT_KG_COLUMNS: DataTableColumn<CurrentSessionBale>[] = [
  {
    id: "reference",
    header: <FactoryLoadingMessage k="factory-loading.reference" />,
    className: "font-mono text-sm",
    cell: (b) => b.baleReference,
  },
  {
    id: "article",
    header: <FactoryLoadingMessage k="factory-loading.article" />,
    className: "text-xs",
    cell: (b) => b.articleCode || "—",
  },
  {
    id: "product",
    header: <FactoryLoadingMessage k="factory-loading.product" />,
    className: "text-xs text-muted-foreground",
    cell: (b) => b.productName || "—",
  },
  {
    id: "weightKg",
    header: <FactoryLoadingMessage k="factory-loading.weightKg" />,
    numeric: true,
    className: "text-sm font-mono",
    cell: (b) => parseFloat(b.weightKg || "0").toFixed(3),
  },
];

export function FactoryInvoiceLoadingActiveSession({
  currentSession,
  show50Warning,
  currentBales,
  scanFlash,
  scanMessage,
  handleScan,
  scanRef,
  scanInput,
  setScanInput,
  scanBaleMutation,
  cameraScanFeedback,
  activeSessionId,
  summary,
  removeBaleFromSessionMutation,
  setCompleteDialogOpen,
  completeSessionMutation,
  setCancelDialogOpen,
  exportSessionExcel,
}: {
  currentSession: SessionSummary;
  show50Warning: boolean;
  currentBales: CurrentSessionBale[];
  scanFlash: "error" | "success" | null;
  scanMessage: string;
  handleScan: (e: React.FormEvent) => void;
  scanRef: React.RefObject<HTMLInputElement | null>;
  scanInput: string;
  setScanInput: React.Dispatch<React.SetStateAction<string>>;
  scanBaleMutation: ReturnType<typeof useFactoryInvoiceLoadingScanState>["scanBaleMutation"];
  cameraScanFeedback: CameraScanFeedback | null;
  activeSessionId: number;
  summary: LoadingSummaryResponse;
  removeBaleFromSessionMutation: ReturnType<typeof useFactoryInvoiceLoadingScanState>["removeBaleFromSessionMutation"];
  setCompleteDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  completeSessionMutation: ReturnType<typeof useFactoryInvoiceLoadingScanState>["completeSessionMutation"];
  setCancelDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
  exportSessionExcel: () => Promise<void>;
}) {
  const { t, tNode } = useModuleTranslation(factoryLoadingCatalog);
  const { toast } = useToast();
  return (
    <Card className="border-blue-200 dark:border-blue-800">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <ActiveSessionSection currentSession={currentSession} />
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {currentSession.truckNo && (
              <span className="flex items-center gap-1">
                <Truck className="h-3 w-3" />
                {currentSession.truckNo}
              </span>
            )}
            {currentSession.driverName && <span>{currentSession.driverName}</span>}
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {show50Warning && (
          <div className="flex items-center gap-2 p-3 rounded-md bg-warning-soft border border-warning-soft-border">
            <AlertTriangle className="h-4 w-4 text-warning-soft-foreground shrink-0" />
            <p className="text-sm text-warning-soft-foreground">
              {tNode("factory-loading.thisLoadHasReached", { count: currentBales.length })}
            </p>
          </div>
        )}

        {scanFlash && (
          <div
            className={`flex items-center gap-2 p-3 rounded-md font-medium text-sm transition-all ${
              scanFlash === "success"
                ? "bg-success-soft text-success-soft-foreground border border-success-soft-border"
                : "bg-destructive-soft text-destructive-soft-foreground border border-destructive-soft-border"
            }`}
            data-testid="text-scan-feedback"
          >
            {scanFlash === "success" ? (
              <CheckCircle className="h-4 w-4 shrink-0" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0" />
            )}
            {scanMessage}
          </div>
        )}

        <form onSubmit={handleScan} className="flex gap-2">
          <Input
            ref={scanRef}
            value={scanInput}
            onChange={(e) => setScanInput(e.target.value)}
            placeholder={t("factory-loading.scanBaleBarcodeReference")}
            className="font-mono text-base h-12 text-lg"
            autoComplete="off"
            autoFocus
            disabled={scanBaleMutation.isPending}
            data-testid="input-scanner"
          />
          <MobileBarcodeScanner
            onScan={(code) => scanBaleMutation.mutate(code)}
            feedback={cameraScanFeedback}
            disabled={!activeSessionId || scanBaleMutation.isPending}
            className="h-12 w-12 shrink-0"
          />
          <Button {...SCAN_SUBMIT} disabled={!scanInput.trim() || scanBaleMutation.isPending}>
            <ScanLine className="h-5 w-5" />
          </Button>
        </form>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>
            {tNode("factory-loading.scannedThisSession", {
              count: <strong className="text-foreground">{currentBales.length}</strong>,
            })}
          </span>
          <span>·</span>
          <span>
            {tNode("factory-loading.remainingOverall", {
              remaining: (
                <strong
                  className={
                    summary.totals.remaining === 0 ? "text-success-soft-foreground" : "text-warning-soft-foreground"
                  }
                >
                  {summary.totals.remaining}
                </strong>
              ),
            })}
          </span>
          <span className="pointer-coarse:hidden">·</span>
          <EnterToSubmitHint />
        </div>

        {currentBales.length > 0 && (
          <div className="table-responsive rounded-md border">
            <DataTable
              columns={[
                {
                  id: "number",
                  header: "#",
                  headerClassName: "w-8",
                  className: "text-muted-foreground text-xs",
                  phone: "hidden",
                  cell: (_b, i) => currentBales.length - i,
                },
                ...REFERENCE_TO_WEIGHT_KG_COLUMNS,
                {
                  id: "actions",
                  header: "",
                  label: t("factory-loading.actions"),
                  align: "end",
                  headerClassName: "w-8",
                  phone: "actions",
                  cell: (b) => (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        activeSessionId &&
                        removeBaleFromSessionMutation.mutate({ sessionId: activeSessionId, baleId: b.baleId })
                      }
                      disabled={removeBaleFromSessionMutation.isPending}
                      data-testid={`button-remove-bale-${b.baleId}`}
                      title={t("factory-loading.removeFromSession")}
                    >
                      <Trash2 className="h-4 w-4 text-muted-foreground" />
                    </Button>
                  ),
                },
              ]}
              rows={[...currentBales].reverse()}
              rowKey={(b) => b.id}
              rowProps={(b) => ({ "data-testid": `row-scanned-bale-${b.baleId}` })}
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {/* Phones pin Complete / Cancel above the home indicator while scanning; on sm+ the
                  bar dissolves (`sm:contents`) and the buttons sit in this row as before. */}
          <FactoryMobileActionBar className="sm:contents" data-testid="invoice-loading-mobile-actions">
            <Button
              onClick={() => setCompleteDialogOpen(true)}
              disabled={currentBales.length === 0 || completeSessionMutation.isPending}
              data-testid="button-complete-session"
            >
              <CheckCircle className="h-4 w-4 me-1" />
              {t("factory-loading.completeLoading")}
            </Button>
            <Button variant="outline" onClick={() => setCancelDialogOpen(true)} data-testid="button-cancel-session">
              <XCircle className="h-4 w-4 me-1" />
              {t("factory-loading.cancelSession")}
            </Button>
          </FactoryMobileActionBar>
          <ReportExportMenu
            size="sm"
            className="ms-auto"
            data-testid="button-export-session"
            options={[
              {
                id: "excel",
                kind: "excel",
                label: t("factory-loading.exportExcelSession"),
                onSelect: exportSessionExcel,
                testId: "button-export-session-excel",
              },
              {
                id: "pdf",
                kind: "pdf",
                label: t("factory-loading.exportPdfSession"),
                onSelect: () =>
                  downloadFactoryPdf(
                    `/api/factory/invoice-loading-sessions/${activeSessionId}/export/pdf`,
                    `loading session ${activeSessionId}`,
                    toast
                  ),
                testId: "button-export-session-pdf",
              },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

function ActiveSessionSection({ currentSession }: { currentSession: SessionSummary }) {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <div className="flex items-center gap-2">
      <CardTitle className="text-sm font-medium">
        {tNode("factory-loading.activeSession", { id: currentSession.id })}
      </CardTitle>
      <StatusBadge status={currentSession.status} />
    </div>
  );
}

function EnterToSubmitHint() {
  const { tNode } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <span className="pointer-coarse:hidden">
      {tNode("factory-loading.pressToSubmit", {
        enter: <kbd className="text-xs border rounded-sm px-1">Enter</kbd>,
      })}
    </span>
  );
}
