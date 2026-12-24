import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { evaluatePrinterQualification } from "@/lib/qzPrinterQualification";
import { voidAsync } from "@/lib/voidAsync";
import { enable, markOutput, record, start } from "./qualificationActions";
import type { Qualification, Trial } from "./useQualificationState";

export function IntroStep({ q }: { q: Qualification }) {
  const previous = q.saved && evaluatePrinterQualification(q.saved.samples);
  return (
    <>
      {previous && (
        <p className="text-sm">
          Last qualified: standard {(previous.standardMs / 1000).toFixed(2)}s → accelerated{" "}
          {(previous.acceleratedMs / 1000).toFixed(2)}s (operator-measured).
        </p>
      )}
      {q.sticker && (
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            disabled={q.busy}
            checked={q.compatible}
            onChange={(e) => q.setCompatible(e.target.checked)}
          />
          I confirmed this printer supports ZPL at 12 dots/mm with the correct stock.
        </label>
      )}
      <p className="text-xs text-muted-foreground">
        Warm up using the standard test above. Keep this PC and printer idle; compare four test labels and scan each
        one. No stock records are created.
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={
          q.busy || !q.credential || !q.printer || !q.other || q.printer === q.other || (q.sticker && !q.compatible)
        }
        onClick={voidAsync(() => start(q))}
      >
        {q.saved ? "Retest speed and quality" : "Compare print speed and quality"}
      </Button>
      {q.saved && (
        <Button size="sm" variant="outline" disabled={q.busy} onClick={q.disable}>
          Use standard PDF
        </Button>
      )}
    </>
  );
}

function VerifyStep({ q, trial }: { q: Qualification; trial: Trial }) {
  return (
    <>
      <Label htmlFor={q.format + "-qualification-scan"}>Scan the printed test barcode</Label>
      <Input
        id={q.format + "-qualification-scan"}
        autoComplete="off"
        value={q.scanned}
        onChange={(e) => q.setScanned(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.preventDefault();
        }}
      />
      <label className="flex items-start gap-2 text-xs">
        <input type="checkbox" checked={q.quality} onChange={(e) => q.setQuality(e.target.checked)} />
        Correct size and orientation; no clipping; logo, text, REF and priority letter S are clear
        {q.sticker ? " in monochrome." : " and priority color is correct."}
      </label>
      <Button size="sm" disabled={!q.quality || q.scanned.trim() !== trial.reference} onClick={() => record(q)}>
        Verify this test
      </Button>
    </>
  );
}

export function TrialStep({ q, trial }: { q: Qualification; trial: Trial }) {
  const verified = trial.acknowledgeMs !== undefined && trial.outputMs !== undefined;
  return (
    <>
      <p className="text-xs">
        Test {trial.reference}. Press the button as soon as the whole label has physically exited the printer, not when
        QZ accepts it.
      </p>
      <Button size="sm" disabled={!trial.submitted || trial.outputMs !== undefined} onClick={() => markOutput(q)}>
        {trial.outputMs === undefined ? "Label finished printing" : "Physical time recorded"}
      </Button>
      {trial.acknowledgeMs === undefined && <p className="text-xs text-muted-foreground">Waiting for QZ acceptance…</p>}
      {verified && <VerifyStep q={q} trial={trial} />}
    </>
  );
}

type Comparison = NonNullable<ReturnType<typeof evaluatePrinterQualification>>;
export function ResultStep({ q, comparison }: { q: Qualification; comparison: Comparison }) {
  return (
    <div className="space-y-2">
      <p className="text-sm">
        Average physical time: standard {(comparison.standardMs / 1000).toFixed(2)}s; accelerated{" "}
        {(comparison.acceleratedMs / 1000).toFixed(2)}s.
      </p>
      <p className="text-xs">
        {comparison.faster
          ? "Both accelerated trials were faster, and the gain exceeds the timing margin."
          : "No consistent speed gain. Keep standard PDF enabled."}
      </p>
      {comparison.faster && (
        <Button size="sm" disabled={!!q.error} onClick={() => enable(q)}>
          Enable faster printing
        </Button>
      )}
    </div>
  );
}
