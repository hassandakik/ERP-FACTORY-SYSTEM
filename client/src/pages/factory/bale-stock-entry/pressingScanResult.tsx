import { formatScanClock } from "@/lib/format/dates";
import { PRESSING_TIME_ZONE } from "@shared/pressingTimeZone";
import { factoryLocalDateFromInstant } from "@shared/factoryLocalDate";
import type { useContinuousPressingScannerState } from "./useContinuousPressingScannerState";
import { factoryProductionText, FactoryProductionMessage } from "@/i18n/catalog/factory-production";
type ScannerState = ReturnType<typeof useContinuousPressingScannerState>;
function capturedTime(iso: string): string {
  const date = new Date(iso);
  if (!Number.isFinite(date.getTime())) return "—";
  return formatScanClock(date, PRESSING_TIME_ZONE);
}
function capturedDate(iso: string): string {
  return factoryLocalDateFromInstant(iso) ?? "—";
}

function scanOutcomeLabel(last: NonNullable<ScannerState["last"]>) {
  switch (last.outcome) {
    case "duplicate":
      return factoryProductionText("factory-production.alreadyScanned");
    case "confirmed":
      return factoryProductionText("factory-production.scanConfirmed");
    case "queued":
      return factoryProductionText("factory-production.waitingForServer");
    case "processing":
      return factoryProductionText("factory-production.checking");
    case "rejected":
      return factoryProductionText("factory-production.scanRejected2");
    default:
      return factoryProductionText("factory-production.scanPreview");
  }
}
function renderScanMessage(last: NonNullable<ScannerState["last"]>) {
  return (
    <>
      {" "}
      {last.outcome === "duplicate" && last.scannedBy && (
        <p className="text-base font-semibold" data-testid="pressing-duplicate-user">
          <FactoryProductionMessage k="factory-production.scannedBy2" params={{ scannedBy: last.scannedBy }} />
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
          <span
            className="font-mono text-sm"
            title={factoryProductionText("factory-production.timeIn", {
              PRESSING_TIME_ZONE: String(PRESSING_TIME_ZONE),
            })}
          >
            {last.confirmedAt ? capturedTime(last.confirmedAt) : capturedTime(last.at)}
          </span>
        </div>
        <p className="text-base font-bold" data-testid="pressing-camera-scan-status">
          {scanOutcomeLabel(last)}{" "}
        </p>
        {renderScanMessage(last)}{" "}
        {last.confirmedAt && (
          <p className="text-xs">
            <FactoryProductionMessage
              k="factory-production.serverConfirmed"
              params={{
                capturedDate: capturedDate(last.confirmedAt),
                capturedTime: capturedTime(last.confirmedAt),
                value: " (" + PRESSING_TIME_ZONE + ")",
                value2: last.weightKg
                  ? ` ${factoryProductionText("factory-production.kg4", { weightKg: String(last.weightKg) })}`
                  : "",
                value3: last.confirmationId
                  ? ` ${factoryProductionText("factory-production.record2", { confirmationId: String(last.confirmationId) })}`
                  : "",
              }}
            />
          </p>
        )}
        {last.intervalSeconds !== null && (
          <p className="text-xs">
            <FactoryProductionMessage
              k="factory-production.timeSincePreviousRead"
              params={{ intervalSeconds: last.intervalSeconds }}
            />
          </p>
        )}
      </div>
    )
  );
}
