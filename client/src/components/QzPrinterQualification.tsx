import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { NO_LABEL_BRANDING } from "@/lib/labelPrintBranding";
import { evaluatePrinterQualification, QUALIFICATION_ORDER } from "@/lib/qzPrinterQualification";
import { voidAsync } from "@/lib/voidAsync";
import { qualificationTitle, sendTest } from "./qzQualification/qualificationActions";
import { IntroStep, ResultStep, TrialStep } from "./qzQualification/QualificationSteps";
import { useQualificationState, type QualificationProps } from "./qzQualification/useQualificationState";

export function QzPrinterQualification(props: QualificationProps) {
  const q = useQualificationState(props);
  const { sticker, session, samples, trial, error } = q;
  const comparison = evaluatePrinterQualification(samples);
  const inflight = trial && trial.acknowledgeMs === undefined && !error;
  return (
    <div className="space-y-2 rounded-md border p-3">
      <Label>
        {qualificationTitle(sticker)}
        {q.saved ? " — enabled" : ""}
      </Label>
      <p className="text-xs text-muted-foreground">
        {sticker
          ? "Only use with ZPL-compatible 12 dots/mm (300-DPI class) printers and 3 × 1.97 inch stock. Other printers keep using PDF."
          : "Vector barcode with the original 300-DPI artwork and text. Unsupported labels keep using standard PDF."}
      </p>
      {!session && !q.initializing && <IntroStep q={q} />}
      {q.initializing && <p className="text-sm">Preparing the comparison…</p>}
      {session && (
        <>
          <p className="text-sm">
            {samples.length} of {QUALIFICATION_ORDER.length} tests verified.{" "}
            {session.design === NO_LABEL_BRANDING ? "No logo configured." : "Using current company artwork."}
          </p>
          {samples.map((s) => (
            <p key={s.reference} className="text-xs">
              {s.variant === "standard" ? "Standard" : "Accelerated"}: {(s.outputMs / 1000).toFixed(2)}s physical /{" "}
              {(s.acknowledgeMs / 1000).toFixed(2)}s QZ accepted
            </p>
          ))}
          {!trial && !comparison && !error && (
            <Button size="sm" onClick={voidAsync(() => sendTest(q))}>
              Print {QUALIFICATION_ORDER[samples.length]} test
            </Button>
          )}
          {trial && !error && <TrialStep q={q} trial={trial} />}
          {comparison && <ResultStep q={q} comparison={comparison} />}
          {error && (
            <p role="alert" className="text-xs text-destructive">
              {error}
            </p>
          )}
          <Button size="sm" variant="outline" disabled={!!inflight} onClick={q.release}>
            Keep standard PDF / close test
          </Button>
        </>
      )}
    </div>
  );
}
