// Extracted from ./FactoryInvoiceLoadingScan.tsx
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { FactoryMobileActionBar } from "@/components/ui/factory-mobile";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ActionsTableHead } from "./ActionsTableHead";
import { ScanLine, CheckCircle, XCircle, Trash2, AlertTriangle, Truck } from "lucide-react";
import { StatusBadge } from "./factoryinvoiceloadingscan/components/StatusBadge";
import { ReportExportMenu } from "@/components/export/ReportExportMenu";
import { useToast } from "@/hooks/use-toast";
import type { SessionSummary } from "@/pages/factory/factoryinvoiceloadingscan/types";
import type { CurrentSessionBale } from "@/pages/factory/factoryinvoiceloadingscan/types";
import type { useFactoryInvoiceLoadingScanState } from "./useFactoryInvoiceLoadingScanState";
import type { CameraScanFeedback } from "@/components/useMobileBarcodeScannerState";
import type { LoadingSummaryResponse } from "@/pages/factory/factoryinvoiceloadingscan/types";
import { downloadFactoryPdf } from "./downloadFactoryPdf";

const SCAN_SUBMIT = {
  type: "submit",
  size: "default",
  className: "h-12 px-5",
  "data-testid": "button-scan-submit",
  "aria-label": "Scan",
} as const;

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
  const { toast } = useToast();
  return (
    <Card className="border-blue-200 dark:border-blue-800">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <CardTitle className="text-sm font-medium">Active Session #{currentSession.id}</CardTitle>
            <StatusBadge status={currentSession.status} />
          </div>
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
          <div className="flex items-center gap-2 p-3 rounded-md bg-amber-50 dark:bg-amber-950 border border-amber-200 dark:border-amber-800">
            <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <p className="text-sm text-amber-800 dark:text-amber-200">
              This load has reached {currentBales.length} bales. You can continue scanning if this truck is taking more.
            </p>
          </div>
        )}

        {scanFlash && (
          <div
            className={`flex items-center gap-2 p-3 rounded-md font-medium text-sm transition-all ${
              scanFlash === "success"
                ? "bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200 border border-green-300 dark:border-green-700"
                : "bg-red-100 dark:bg-red-900 text-red-800 dark:text-red-200 border border-red-300 dark:border-red-700"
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
            placeholder="Scan bale barcode / reference number…"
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
            <strong className="text-foreground">{currentBales.length}</strong> scanned this session
          </span>
          <span>·</span>
          <span>
            <strong
              className={
                summary.totals.remaining === 0
                  ? "text-green-600 dark:text-green-400"
                  : "text-amber-600 dark:text-amber-400"
              }
            >
              {summary.totals.remaining}
            </strong>{" "}
            remaining overall
          </span>
          <span className="pointer-coarse:hidden">·</span>
          <span className="pointer-coarse:hidden">
            Press <kbd className="text-xs border rounded-sm px-1">Enter</kbd> to submit
          </span>
        </div>

        {currentBales.length > 0 && (
          <div className="table-responsive rounded-md border">
            <Table mobileLayout="cards">
              <TableHeader className="sticky top-0 z-30 bg-background">
                <TableRow>
                  <TableHead className="w-8">#</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Article</TableHead>
                  <TableHead>Product</TableHead>
                  <TableHead className="text-right">Weight (kg)</TableHead>
                  <ActionsTableHead className="text-right w-8" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...currentBales].reverse().map((b, i) => (
                  <TableRow key={b.id} data-testid={`row-scanned-bale-${b.baleId}`}>
                    <TableCell className="text-muted-foreground text-xs">{currentBales.length - i}</TableCell>
                    <TableCell className="font-mono text-sm">{b.baleReference}</TableCell>
                    <TableCell className="text-xs">{b.articleCode || "—"}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">{b.productName || "—"}</TableCell>
                    <TableCell className="text-right text-sm font-mono">
                      {parseFloat(b.weightKg || "0").toFixed(3)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() =>
                          activeSessionId &&
                          removeBaleFromSessionMutation.mutate({ sessionId: activeSessionId, baleId: b.baleId })
                        }
                        disabled={removeBaleFromSessionMutation.isPending}
                        data-testid={`button-remove-bale-${b.baleId}`}
                        title="Remove from session"
                      >
                        <Trash2 className="h-4 w-4 text-muted-foreground" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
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
              <CheckCircle className="h-4 w-4 mr-1" />
              Complete Loading
            </Button>
            <Button variant="outline" onClick={() => setCancelDialogOpen(true)} data-testid="button-cancel-session">
              <XCircle className="h-4 w-4 mr-1" />
              Cancel Session
            </Button>
          </FactoryMobileActionBar>
          <ReportExportMenu
            size="sm"
            className="ml-auto"
            data-testid="button-export-session"
            options={[
              {
                id: "excel",
                kind: "excel",
                label: "Export Excel (Session)",
                onSelect: exportSessionExcel,
                testId: "button-export-session-excel",
              },
              {
                id: "pdf",
                kind: "pdf",
                label: "Export PDF (Session)",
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
