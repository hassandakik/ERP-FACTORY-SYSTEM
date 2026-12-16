// Extracted from ./PressingMachineManagement.tsx
import { Camera, ChevronDown, ChevronUp, ScanLine, CheckCircle2, AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { type PressingScanOutcome } from "./ContinuousPressingScanner";
import { translatePressingUiText } from "@/i18n/pressingUiTranslations";
import type { Dispatch } from "react";
import type { SetStateAction } from "react";
import type { RefObject } from "react";
import type { PressingQueueSnapshot } from "@/pages/factory/pressing-scanner/usePressingOfflineSyncOutcomeFromRow";
import type { PressingScanCapture } from "@/pages/factory/bale-stock-entry/ContinuousPressingScannerTypes";

export type Assignment = {
  assignmentId: number;
  machineId: number;
  machineCode: string;
  machineName: string;
  machineActive: boolean;
  assignedAt: string;
};

export function PressingMachineScanControls({
  fullControls,
  scanMode,
  setScanMode,
  inputRef,
  t,
  barcode,
  setBarcode,
  scanOne,
  assignment,
  active,
  submitting,
  showCamera,
  setShowCamera,
  last,
  outstanding,
  setShowSync,
  showSync,
  scanner,
}: {
  fullControls: boolean;
  scanMode: "manual" | "barcode";
  setScanMode: Dispatch<SetStateAction<"manual" | "barcode">>;
  inputRef: RefObject<HTMLInputElement | null>;
  t: (key: Parameters<typeof translatePressingUiText>[0]) => string;
  barcode: string;
  setBarcode: Dispatch<SetStateAction<string>>;
  scanOne: (code: string) => Promise<void>;
  assignment: Assignment | null;
  active: boolean;
  submitting: boolean;
  showCamera: boolean;
  setShowCamera: Dispatch<SetStateAction<boolean>>;
  last: { barcode: string; outcome: PressingScanOutcome } | null;
  outstanding: number;
  setShowSync: Dispatch<SetStateAction<boolean>>;
  showSync: boolean;
  scanner: {
    snapshot: PressingQueueSnapshot;
    submit: (capture: PressingScanCapture) => Promise<PressingScanOutcome>;
    refresh: () => Promise<void>;
    retryNow: () => Promise<void>;
  };
}) {
  return (
    <>
      {renderFullControls(fullControls, scanMode, setScanMode, inputRef, t)}
      <div className="flex flex-col gap-2 sm:flex-row">
        {fullControls && (
          <>
            <div className="relative min-w-0 flex-1">
              <ScanLine className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                ref={inputRef}
                autoComplete="off"
                data-testid="input-pressing-scan"
                className="h-11 rounded-lg border-border/80 bg-background/80 ps-10 font-mono shadow-inner focus-visible:ring-blue-500/40"
                placeholder="Scan bale or priority product barcode..."
                value={barcode}
                onChange={(e) => setBarcode(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void scanOne(barcode);
                  }
                }}
                disabled={!assignment || !active || submitting}
              />
            </div>
            <Button
              data-testid="button-pressing-scan"
              className="h-11 rounded-lg bg-blue-600 px-5 font-semibold text-white shadow-sm hover:bg-blue-500 "
              disabled={!barcode.trim() || !assignment || submitting}
              onClick={() => void scanOne(barcode)}
            >
              <ScanLine className="me-2 h-4 w-4" />
              {submitting ? "Saving…" : "Scan"}
            </Button>
          </>
        )}
        <Button
          data-testid="button-pressing-camera"
          className={
            fullControls
              ? "h-11 rounded-lg border-blue-500/50 bg-blue-500/10 px-5 font-semibold text-blue-600 hover:bg-blue-500/20 dark:text-blue-200"
              : "h-12 w-full sm:w-auto"
          }
          variant={showCamera ? "destructive" : "outline"}
          onClick={() => setShowCamera((v) => !v)}
          disabled={!assignment}
        >
          <Camera className="me-2 h-4 w-4" />
          {showCamera ? "Close Camera" : "Open Camera"}
        </Button>
      </div>
      {renderLastControl(fullControls, last)}
      {fullControls && outstanding > 0 && (
        <p className="text-sm text-warning-soft-foreground" role="status">
          {outstanding} scan{outstanding === 1 ? "" : "s"} saved locally, waiting for server verification.
        </p>
      )}
      {fullControls && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setShowSync((v) => !v)}>
            {showSync ? <ChevronUp className="me-1 h-4 w-4" /> : <ChevronDown className="me-1 h-4 w-4" />}
            Scan sync {outstanding ? "(" + outstanding + " pending)" : ""}
          </Button>
          {outstanding > 0 && (
            <Button size="sm" variant="outline" onClick={() => void scanner.retryNow()}>
              <RefreshCw className="me-1 h-4 w-4" />
              Retry
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function renderFullControls(
  fullControls: boolean,
  scanMode: "manual" | "barcode",
  setScanMode: Dispatch<SetStateAction<"manual" | "barcode">>,
  inputRef: RefObject<HTMLInputElement | null>,
  t: (key: Parameters<typeof translatePressingUiText>[0]) => string
) {
  return (
    fullControls && (
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-border/70 bg-background/45 p-1">
          <Button
            type="button"
            size="sm"
            variant={scanMode === "barcode" ? "default" : "ghost"}
            className={
              "h-9 rounded-lg px-4 text-xs font-semibold " +
              (scanMode === "barcode" ? "bg-blue-600 text-white hover:bg-blue-500" : "")
            }
            onClick={() => {
              setScanMode("barcode");
              inputRef.current?.focus();
            }}
          >
            {t("barcodeScan")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant={scanMode === "manual" ? "default" : "ghost"}
            className={
              "h-9 rounded-lg px-4 text-xs font-semibold " +
              (scanMode === "manual" ? "bg-blue-600 text-white hover:bg-blue-500" : "")
            }
            onClick={() => {
              setScanMode("manual");
              inputRef.current?.focus();
            }}
          >
            Manual Entry
          </Button>
        </div>
        <span className="text-[11px] text-muted-foreground">
          {scanMode === "barcode"
            ? "Ready for USB or Bluetooth barcode scanner"
            : "Type a bale or priority product reference and press Scan"}
        </span>
      </div>
    )
  );
}

function renderLastControl(fullControls: boolean, last: { barcode: string; outcome: PressingScanOutcome } | null) {
  return (
    fullControls &&
    last && (
      <div
        className={
          "rounded-md border p-3 text-sm " +
          (last.outcome.kind === "confirmed"
            ? "border-success-soft-border bg-success-soft"
            : last.outcome.kind === "queued"
              ? "border-warning-soft-border bg-warning-soft"
              : "border-destructive-soft-border bg-destructive-soft")
        }
        role="status"
      >
        {last.outcome.kind === "confirmed" ? (
          <CheckCircle2 className="me-2 inline h-4 w-4 text-success-soft-foreground" />
        ) : (
          <AlertCircle className="me-2 inline h-4 w-4" />
        )}
        <strong>{last.barcode}</strong> — {last.outcome.message}
      </div>
    )
  );
}
