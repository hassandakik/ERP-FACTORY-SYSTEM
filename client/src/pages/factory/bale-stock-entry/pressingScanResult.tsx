import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { factoryLocalDateFromInstant } from "@shared/factoryLocalDate";
import type { useContinuousPressingScannerState } from "./useContinuousPressingScannerState";
type ScannerState = ReturnType<typeof useContinuousPressingScannerState>;
function capturedTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleTimeString("en-GB", {
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: PRESSING_TIME_ZONE,
  });
}
function capturedDate(iso: string): string {
  return factoryLocalDateFromInstant(iso) ?? "—";
}

function scanOutcomeLabel(last: NonNullable<ScannerState["last"]>) {
  switch (last.outcome) {
    case "duplicate":
      return "ALREADY SCANNED";
    case "confirmed":
      return "SCAN CONFIRMED";
    case "queued":
      return "WAITING FOR SERVER";
    case "processing":
      return "CHECKING…";
    case "rejected":
      return "SCAN REJECTED";
    default:
      return "SCAN PREVIEW";
  }
}
function renderScanMessage(last: NonNullable<ScannerState["last"]>) {
  return (
    <>
      {" "}
      {last.outcome === "duplicate" && last.scannedBy && (
        <p className="text-base font-semibold" data-testid="pressing-duplicate-user">
          Scanned by: {last.scannedBy}
        </p>
      )}
      {last.outcome !== "duplicate" && <p className="text-sm">{last.message}</p>}
      {last.outcome === "duplicate" && !last.scannedBy && <p className="text-sm">{last.message}</p>}
    </>
  );
}
export function renderLastScan(state: ScannerState) {
  const { badgeColor, last } = state;
  return (
    last && (
      <div role="status" aria-live="polite" className={`rounded-lg border p-3 ${badgeColor}`}>
        <div className="flex flex-wrap justify-between gap-1">
          <strong className="break-all">{last.barcode}</strong>
          <span className="font-mono text-sm" title={"Time in " + PRESSING_TIME_ZONE}>
            {last.confirmedAt ? capturedTime(last.confirmedAt) : capturedTime(last.at)}
          </span>
        </div>
        <p className="text-base font-bold" data-testid="pressing-camera-scan-status">
          {scanOutcomeLabel(last)}{" "}
        </p>
        {renderScanMessage(last)}{" "}
        {last.confirmedAt && (
          <p className="text-xs">
            Server confirmed: {capturedDate(last.confirmedAt)} {capturedTime(last.confirmedAt)}
            {" (" + PRESSING_TIME_ZONE + ")"}
            {last.weightKg ? " · " + last.weightKg + " KG" : ""}
            {last.confirmationId ? " · Record #" + last.confirmationId : ""}
          </p>
        )}
        {last.intervalSeconds !== null && (
          <p className="text-xs">Time since previous read: {last.intervalSeconds} seconds</p>
        )}
      </div>
    )
  );
}
