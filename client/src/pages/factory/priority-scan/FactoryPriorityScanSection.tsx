import type { SessionScan } from "@/pages/factory/priority-scan/priorityScanHistory";
// Extracted from ./FactoryPriorityScan.tsx to keep that module under the source-size cap.
import { AlertCircle, CheckCircle2, Info, ScanLine } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { MobileBarcodeScanner } from "@/components/MobileBarcodeScanner";
import { Input } from "@/components/ui/input";
import { getPriorityScanLetter, getPriorityScanLetterInk } from "@shared/priorityScanColors";
import { useFactoryPriorityScanState } from "./useFactoryPriorityScanState";
import { SectionHeading } from "@/components/ui/section-heading";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factoryLoadingCatalog } from "@/i18n/catalog/factory-loading";

const placeholderLabel = (text: string) => ({ placeholder: text, "aria-label": text });

export function FactoryPriorityScanSection({
  activeQueue,
  currentPriorityBale,
  feedback,
  handleScan,
  inputRef,
  recordChanges,
  scanInput,
  scanning,
  setScanInput,
  tr,
}: Pick<
  ReturnType<typeof useFactoryPriorityScanState>,
  | "activeQueue"
  | "currentPriorityBale"
  | "feedback"
  | "handleScan"
  | "inputRef"
  | "recordChanges"
  | "scanInput"
  | "scanning"
  | "setScanInput"
  | "tr"
>) {
  const renderMobileBarcodeScanner = () => (
    <div className="relative mt-5 flex gap-2">
      <div className="relative min-w-0 flex-1">
        <ScanLine className="pointer-events-none absolute start-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-brand-soft-foreground/70" />
        <Input
          ref={inputRef}
          value={scanInput}
          onChange={(event) => setScanInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void handleScan();
            }
          }}
          {...placeholderLabel(tr("scanPlaceholder"))}
          autoComplete="off"
          className="h-12 rounded-xl border-brand-soft-border bg-white ps-11 font-mono text-base text-foreground shadow-inner shadow-brand/60 focus-visible:ring-brand dark:bg-[hsl(var(--factory-hue)_75%_11%)] dark:text-white dark:placeholder:text-muted-foreground"
          disabled={scanning || !recordChanges.allowed}
          title={recordChanges.reason ?? undefined}
          data-testid="input-priority-scan"
        />
      </div>
      <MobileBarcodeScanner
        onScan={(code) => void handleScan(code)}
        feedback={feedback}
        disabled={scanning || !recordChanges.allowed}
        className="h-12 w-12 shrink-0 rounded-xl border-brand-soft-border"
      />
      <Button
        type="button"
        className="h-12 shrink-0 px-4 sm:px-6"
        onClick={() => void handleScan()}
        disabled={scanning || !scanInput.trim() || !recordChanges.allowed}
        title={recordChanges.reason ?? undefined}
        data-testid="button-priority-scan"
      >
        <ScanLine className="me-2 h-4 w-4" />
        {scanning ? tr("checking") : tr("scan")}
      </Button>
    </div>
  );
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(290px,0.9fr)]">
      <section className="relative overflow-hidden rounded-2xl border border-brand-soft-border bg-white p-4 shadow-md shadow-brand/5 dark:bg-[hsl(var(--factory-hue)_65%_19%)] sm:p-5">
        <div className="pointer-events-none absolute -end-20 -top-24 h-56 w-56 rounded-full bg-brand/10 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-brand-soft-border bg-brand-soft text-brand-soft-foreground">
              <ScanLine className="h-6 w-6" />
            </span>
            <div>
              <SectionHeading>{tr("priorityScan")}</SectionHeading>
              <p className="mt-1 text-sm text-muted-foreground">{tr("scanDescription")}</p>
            </div>
          </div>
          <Badge variant="info" className="rounded-full border px-3 py-1 shadow-none">
            {tr(activeQueue.length === 1 ? "activePriority" : "activePriorities", { count: activeQueue.length })}
          </Badge>
        </div>
        {renderMobileBarcodeScanner()}

        <div className="relative mt-4 flex gap-2 rounded-xl border border-brand-soft-border bg-brand-soft/50 p-3 text-xs leading-relaxed text-muted-foreground">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-brand-soft-foreground" />
          <div className="space-y-1">
            <p>{tr("routeHint")}</p>
            <p>{tr("manualExceptionHint")}</p>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={[
              "relative mt-4 flex items-start gap-3 rounded-xl border px-4 py-3 shadow-sm",
              feedback.type === "success"
                ? "border-success-soft-border bg-success-soft text-success-soft-foreground"
                : feedback.type === "warn"
                  ? "border-warning-soft-border bg-warning-soft text-warning-soft-foreground"
                  : "border-destructive-soft-border bg-destructive-soft text-destructive-soft-foreground",
            ].join(" ")}
            data-testid="priority-scan-feedback"
          >
            {feedback.type === "success" ? (
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            ) : (
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            )}
            <div className="min-w-0">
              <div className="font-mono font-bold">{feedback.referenceNumber}</div>
              <div className="text-sm">{feedback.message}</div>
            </div>
          </div>
        )}
      </section>

      {/* Preserve the authoritative full HEX-color flash and its M–W letter. */}
      <section
        className={[
          "relative flex min-h-[230px] flex-col overflow-hidden rounded-2xl border shadow-md transition-colors duration-150",
          currentPriorityBale
            ? "border-border shadow-ink/15 dark:border-white/20 dark:shadow-black/25"
            : "border-border bg-white dark:bg-[hsl(var(--factory-hue)_54%_18%)] ",
        ].join(" ")}
        style={
          currentPriorityBale
            ? {
                backgroundColor: currentPriorityBale.color,
                color: getPriorityScanLetterInk(currentPriorityBale.color),
              }
            : undefined
        }
        aria-label={
          currentPriorityBale ? tr("priorityColor", { color: currentPriorityBale.color }) : tr("currentPriority")
        }
        data-testid="current-priority-color"
      >
        {currentPriorityBale ? (
          <div
            className="flex h-full min-h-[230px] flex-col items-center justify-center gap-2 p-5 text-center"
            aria-live="polite"
          >
            <div className="flex items-center gap-1.5 rounded-full border border-current/30 bg-white/15 px-3 py-1 text-xs font-bold">
              <CheckCircle2 className="h-4 w-4" />
              {tr("scanned")}
            </div>
            {getPriorityScanLetter(currentPriorityBale.color) && (
              <LetterSection currentPriorityBale={currentPriorityBale} />
            )}
            <div className="max-w-full truncate font-mono text-lg font-bold">{currentPriorityBale.referenceNumber}</div>
            <p className="text-xs font-semibold">
              {tr("priorityNumber", { priority: currentPriorityBale.priority })} ·{" "}
              {tr("loadingNumber", { orderId: currentPriorityBale.orderId })}
            </p>
          </div>
        ) : (
          <div className="flex h-full min-h-[230px] flex-col items-center justify-center gap-3 p-6 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-2xl border border-brand-soft-border bg-brand-soft text-brand-soft-foreground">
              <ScanLine className="h-8 w-8" />
            </span>
            <h3 className="font-bold text-foreground">{tr("currentPriority")}</h3>
            <p className="max-w-xs text-sm text-muted-foreground">{tr("scanToBegin")}</p>
          </div>
        )}
      </section>
    </div>
  );
}

function LetterSection({
  currentPriorityBale,
}: {
  currentPriorityBale: Pick<SessionScan, "color" | "orderId" | "referenceNumber" | "priority">;
}) {
  const { t } = useModuleTranslation(factoryLoadingCatalog);
  return (
    <span
      className="font-black text-[clamp(4.5rem,9vw,7rem)] leading-none"
      style={{ color: getPriorityScanLetterInk(currentPriorityBale.color) }}
      data-testid="current-priority-letter"
      aria-label={t("factory-loading.letter", {
        getPriorityScanLetter: String(getPriorityScanLetter(currentPriorityBale.color)),
      })}
    >
      {getPriorityScanLetter(currentPriorityBale.color)}
    </span>
  );
}
